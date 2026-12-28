#!/bin/bash
# Take the live shell/ into the demo, only if it loads without errors.
#
#   update.sh [SHELL]     default: ../shell
#
# The candidate is copied aside, booted and arranged (prepare.sh). If anything
# fails, the demo stays exactly as it was. The copy it replaces is kept in
# demo/shell.prev: `prepare.sh shell.prev` goes back to it. Changed Hyprland
# patches are built into a new base disk first (several minutes).
set -euo pipefail
. "$(dirname "$(readlink -f "$0")")/lib.sh"
from=$(readlink -f "${1:-$DEMO/../shell}")
[[ -f $from/shell.qml ]] || die "no shell at $from"

new=$DEMO/shell.new
rm -rf "$new"
cp -a "$from" "$new"

if diff -rq "$new/patches" "$DEMO/shell/patches" >/dev/null 2>&1; then
  "$DEMO/prepare.sh" "$new" "$IMG"
else
  echo "Hyprland patches changed: building them first (several minutes)..."
  built=$IMG/built.new.qcow2
  cp --reflink=auto "$IMG/built.qcow2" "$built"
  port=$(free_port 2280)
  sock=${XDG_RUNTIME_DIR:-/tmp}/shell-demo-build.qmp
  qemu_args "$built" "$port" "$sock" "$RUN/serial-build.log"
  qemu-system-aarch64 -name shell-demo-build "${QEMU_ARGS[@]}" -display none &
  pid=$!
  trap 'kill "$pid" 2>/dev/null || true' EXIT
  wait_ssh "$port" "$pid"
  tar -C "$new/patches" -cf - . | gssh "$port" 'rm -rf ~/patches && mkdir ~/patches && tar -C ~/patches -xf -'
  # Built as the user, staged, then copied into place by root.
  gssh "$port" 'rm -rf ~/stage && DESTDIR=$HOME/stage sh ~/patches/build-hyprland.sh ~/hyprland-build /opt/modern-hyprland $(nproc) >~/hyprland-build.log 2>&1 || { tail -n 30 ~/hyprland-build.log >&2; exit 1; }
    sudo rm -rf /opt/modern-hyprland && sudo cp -a ~/stage/opt/modern-hyprland /opt/ && sudo chown -R root:root /opt/modern-hyprland
    rm -rf ~/stage ~/hyprland-build ~/patches; sync; sudo poweroff'
  wait "$pid" || true
  trap - EXIT

  rm -rf "$IMG/next"
  DEMO_BUILT=$built "$DEMO/prepare.sh" "$new" "$IMG/next"
  mv "$built" "$IMG/built.qcow2"
  qemu-img rebase -u -b "$IMG/built.qcow2" -F qcow2 "$IMG/next/prepared.qcow2"
  mv "$IMG/next/prepared.qcow2" "$IMG/next/state" "$IMG/"
  rmdir "$IMG/next"
fi

rm -rf "$DEMO/shell.prev"
mv "$DEMO/shell" "$DEMO/shell.prev"
mv "$new" "$DEMO/shell"
echo "The demo now runs the shell as of $(date '+%F %T')."
[[ ! -f $RUN/keep.qcow2 ]] || echo "A --keep desktop still has the old one: delete demo/run/keep.qcow2 for the new."
