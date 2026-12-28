#!/bin/bash
# The Modern OS demo, in a window.
#   demo.sh             start from the prepared desktop (changes are thrown away)
#   demo.sh --keep      a desktop of its own that keeps what you change
#   demo.sh --stop      stop it
#   demo.sh --headless  no window (for checking); combines with --keep
# The window closing or --stop ends the machine at once, like a power button.
# demo/README.md says the rest.
set -euo pipefail
VM=$(dirname "$(readlink -f "$0")")
. "$VM/../demo/lib.sh"
UNIT=${DEMO_UNIT:-shell-demo}
SOCK=${XDG_RUNTIME_DIR:-/tmp}/$UNIT.qmp

keep= headless= inside= stop=
for arg; do
  case $arg in
    --keep) keep=1 ;;
    --headless) headless=1 ;;
    --stop) stop=1 ;;
    --unit) inside=1 ;; # how it calls itself, inside the unit
    *) sed -n '2,8p' "$0" >&2; exit 2 ;;
  esac
done

if [[ $stop ]]; then
  if systemctl --user is-active -q $UNIT; then
    # A kept desktop is shut down properly.
    if [[ -f $RUN/kept && -f $RUN/port ]] && gssh "$(<"$RUN/port")" 'sudo poweroff' 2>/dev/null; then
      for _ in $(seq 1 40); do systemctl --user is-active -q $UNIT || break; sleep 0.5; done
    fi
    systemctl --user stop $UNIT 2>/dev/null || true
    echo "Demo stopped."
  else
    echo "The demo is not running."
  fi
  exit 0
fi

if [[ ! $inside ]]; then
  if systemctl --user is-active -q $UNIT; then
    echo "The demo is already running. Stop it with: $0 --stop"
    exit 0
  fi
  [[ -f $IMG/prepared.qcow2 && -f $IMG/state ]] || { echo "Preparing the demo (about a minute)..."; "$DEMO/prepare.sh"; }
  [[ $headless || ${WAYLAND_DISPLAY:-} ]] || die "no Wayland display to open a window on"
  # The laptop's scale, so that the guest can render at the screen's own pixels.
  scale=$(hyprctl monitors -j 2>/dev/null | python3 -I -c 'import json,sys
m = json.load(sys.stdin)
print(next((x for x in m if x["focused"]), m[0])["scale"])' 2>/dev/null) || scale=1
  systemctl --user reset-failed $UNIT 2>/dev/null || true
  rm -f "$RUN/ready"
  systemd-run --user --quiet --unit=$UNIT --collect \
    --setenv=WAYLAND_DISPLAY="${WAYLAND_DISPLAY:-}" --setenv=DEMO_SCALE="${DEMO_SCALE:-$scale}" \
    --setenv=DEMO_CPUS="$CPUS" --setenv=DEMO_MEM="$MEM" --setenv=DEMO_RES="$RES" \
    --setenv=DEMO_UNIT=$UNIT --setenv=DEMO_IMG="$IMG" --setenv=DEMO_RUN="$RUN" \
    "$VM/demo.sh" --unit ${keep:+--keep} ${headless:+--headless}
  # Wait until the desktop answers, so that a failure is said here.
  for _ in $(seq 1 120); do
    [[ -f $RUN/ready ]] && { echo "Demo running. Ctrl+Alt+G gives Super to its window; stop with: $0 --stop"; exit 0; }
    systemctl --user is-active -q $UNIT || die "it did not start: journalctl --user -u $UNIT"
    sleep 0.25
  done
  die "still starting after 30 s: journalctl --user -u $UNIT"
fi

# ---- inside the unit -----------------------------------------------------

mkdir -p "$RUN"
rm -f "$RUN/ready" "$RUN/port" "$RUN/kept" "$SOCK"
port=$(free_port)
echo "$port" >"$RUN/port"

if [[ $keep ]]; then
  disk=$RUN/keep.qcow2
  [[ -f $disk ]] || cp "$IMG/prepared.qcow2" "$disk"
  : >"$RUN/kept"
  resume=
else
  disk=$RUN/run.qcow2
  rm -f "$disk"
  qemu-img create -q -f qcow2 -b "$IMG/prepared.qcow2" -F qcow2 "$disk"
  resume=1
fi

if [[ $headless ]]; then
  display=none
else
  # Wayland, not X11: only there does the grab reach the laptop's shortcuts.
  export GDK_BACKEND=wayland
  unset GDK_SCALE
  display=gtk,gl=off,show-menubar=on,zoom-to-fit=on
fi

# What the guest needs telling once it is up.
welcome() {
  local pid=$1 resumed=$2
  if [[ $resumed ]]; then
    for _ in $(seq 1 200); do
      [[ -d /proc/$pid ]] || return
      if [[ -S $SOCK ]] && status=$(qmp "$SOCK" query-status 2>/dev/null) && [[ $status != *inmigrate* ]]; then
        qmp "$SOCK" cont >/dev/null && break
      fi
      sleep 0.1
    done
  fi
  wait_ssh "$port" "$pid"
  gssh "$port" "sudo date -s @$(date +%s.%N) >/dev/null; echo ${DEMO_SCALE:-1} >/var/lib/demo/scale"
  : >"$RUN/ready"
}

start() { # resume
  local extra=()
  [[ $1 ]] && extra=(-incoming "file:$IMG/state")
  rm -f "$SOCK"
  qemu_args "$disk" "$port" "$SOCK" "$RUN/serial.log"
  qemu-system-aarch64 -name "Modern OS demo" "${QEMU_ARGS[@]}" -display "$display" "${extra[@]}" &
  qemu=$!
  welcome "$qemu" "$1" &
  local code=0
  wait "$qemu" || code=$?
  return $code
}

began=$SECONDS
if ! start "$resume"; then
  # A saved machine stops loading after a QEMU or kernel update: boot instead.
  if [[ $resume && ! -f $RUN/ready ]] && ((SECONDS - began < 20)); then
    echo "Could not resume the saved machine; booting. demo/update.sh makes a new one." >&2
    rm -f "$disk"
    qemu-img create -q -f qcow2 -b "$IMG/prepared.qcow2" -F qcow2 "$disk"
    start ""
  fi
fi
