#!/bin/bash
# Throw away everything changed inside the VM. shell/ on the host is kept.
set -euo pipefail
VM=$(dirname "$(readlink -f "$0")")
B=$VM/build
if systemctl --user is-active -q shell-vm || pgrep -u "$UID" -f "$B/overlay.qcow2" >/dev/null; then
  echo "The VM is running. Stop it first: systemctl --user stop shell-vm" >&2
  exit 1
fi
rm -f "$B/overlay.qcow2"
qemu-img create -q -f qcow2 -b base.raw -F raw "$B/overlay.qcow2"
echo "VM reset to the built image."
