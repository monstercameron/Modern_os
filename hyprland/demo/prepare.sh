#!/bin/bash
# Make the prepared demo from a copy of the shell: the arranged desktop on its
# own disk (image/prepared.qcow2) and the running machine saved beside it
# (image/state), so that a start resumes instead of booting.
#
#   prepare.sh [SHELL_COPY] [OUT_DIR]     default: demo/shell into demo/image
#
# Fails, leaving OUT_DIR as it was, if the shell does not load without errors.
set -euo pipefail
. "$(dirname "$(readlink -f "$0")")/lib.sh"
shell=$(readlink -f "${1:-$DEMO/shell}")
out=$(readlink -f "${2:-$IMG}")
built=${DEMO_BUILT:-$IMG/built.qcow2}
[[ -f $built ]] || die "no $built"
mkdir -p "$out" "$RUN"

work=$RUN/prepare
rm -rf "$work"
mkdir -p "$work"
cp -a "$shell" "$work/shell"
python3 -I "$DEMO/extra/apply.py" "$work/shell"
python3 -I "$DEMO/seed/seed.py" "$work/seed"

disk=$out/prepared.new.qcow2
rm -f "$disk" "$out/state.new"
qemu-img create -q -f qcow2 -b "$built" -F qcow2 "$disk"

port=$(free_port 2280)
sock=${XDG_RUNTIME_DIR:-/tmp}/shell-demo-prep.qmp
qemu_args "$disk" "$port" "$sock" "$RUN/serial-prep.log"
qemu-system-aarch64 -name shell-demo-prep "${QEMU_ARGS[@]}" -display none &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
wait_ssh "$port" "$pid"

g() { gssh "$port" "$@"; }
ge() { g "vm-env $*"; }
restart() { g 'sudo rm -f /run/greetd.run && sudo systemctl restart greetd'; }
shell_up() {
  local i
  for i in $(seq 1 120); do
    ge 'quickshell ipc --any-display -p /mnt/shell show' >/dev/null 2>&1 </dev/null && return
    sleep 1
  done
  g 'journalctl -b -t vm-session -t modern-shell -n 60 --no-pager' >&2
  die "the shell did not start"
}

tar -C "$work/shell" -cf - . | g 'sudo mkdir -p /mnt/shell && sudo tar -C /mnt/shell --no-same-owner -xf -'
restart
shell_up
sleep 4
kept=$(g 'ls -d ~/.local/state/quickshell/by-shell/*/ 2>/dev/null | head -n1')
[[ $kept ]] || kept=$(ge 'sh -c "quickshell list --any-display -p /mnt/shell >/dev/null; ls -d ~/.local/state/quickshell/by-shell/*/ | head -n1"')
[[ $kept ]] || die "no state folder"

g 'sudo systemctl stop greetd; rm -rf ~/.local/state/modern-shell; mkdir -p ~/.local/state/modern-shell'
g "cat > ${kept}prefs.json" <"$work/seed/prefs.json"
g "rm -f ${kept}demo-welcome.json ${kept}example.json ${kept}theme.json"
g 'cat > ~/.local/state/modern-shell/layouts.json' <"$work/seed/layouts.json"
g 'cat > ~/.local/state/modern-shell/session.json' <"$work/seed/session.json"
# The start screen shows the shell's own apps, as the web demo does, and two real
# ones: the guest's other programs are left installed and out of its sight.
g 'mkdir -p ~/.local/share/applications
   for f in /usr/share/applications/*.desktop; do
     n=${f##*/}; case $n in firefox.desktop|foot.desktop) continue ;; esac
     printf "[Desktop Entry]\nType=Application\nName=hidden\nHidden=true\n" >~/.local/share/applications/$n
   done'
g 'sync'
restart
shell_up

tar -C "$DEMO/seed" -cf - arrange.sh | g 'tar -C /tmp -xf -'
ge 'sh /tmp/arrange.sh' </dev/null

# Nothing may have gone wrong while it all loaded.
g 'journalctl -b -t vm-session -t modern-shell -o cat --no-pager' >"$work/session.log"
g 'vm-env hyprctl configerrors' </dev/null >"$work/config.log"
grep -E 'Failed to load configuration|TypeError|ReferenceError|SyntaxError|is not a type|Cannot assign|Unable to assign|Error.*\.qml:[0-9]' \
  "$work/session.log" >"$work/errors.log" || true
grep -v '^\s*$\|no errors' "$work/config.log" >>"$work/errors.log" || true
if [[ -s $work/errors.log ]]; then
  cat "$work/errors.log" >&2
  die "the shell loaded with errors (above)"
fi

# Free memory is zeroed, so that the saved machine holds only what is in use.
g 'sync; echo 3 | sudo tee /proc/sys/vm/drop_caches >/dev/null
   sudo mkdir -p /run/zero && sudo mount -t tmpfs -o size=100% none /run/zero
   free=$(awk "/MemAvailable/ { print int(\$2 / 1024) - 500 }" /proc/meminfo)
   sudo dd if=/dev/zero of=/run/zero/z bs=1M count=$free status=none; sudo umount /run/zero; sync'
sleep 2
qmp "$sock" stop '{"execute":"migrate-set-parameters","arguments":{"max-bandwidth":8000000000}}' \
  "{\"execute\":\"migrate\",\"arguments\":{\"uri\":\"file:$out/state.new\"}}" >/dev/null
for _ in $(seq 1 120); do
  status=$(qmp "$sock" query-migrate)
  [[ $status == *'"completed"'* ]] && break
  [[ $status == *'"failed"'* ]] && die "saving the machine failed: $status"
  sleep 0.5
done
[[ $status == *'"completed"'* ]] || die "saving the machine timed out"
qmp "$sock" quit >/dev/null || true
wait "$pid" || true
trap - EXIT

mv "$disk" "$out/prepared.qcow2"
mv "$out/state.new" "$out/state"
echo "Prepared $out ($(du -h "$out/state" | cut -f1) of saved memory)."
