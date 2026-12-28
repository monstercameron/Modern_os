#!/bin/bash
# Start the VM.
#   run.sh              window on this desktop (Ctrl+Alt+G grabs/releases keys)
#   run.sh --service    same, as the user unit "shell-vm", detached
#   run.sh --headless   no window; use vm/ssh.sh
# Settings: GPU=virgl|soft  CPUS=8  MEM=8G  SSH_PORT=2222  RES=WIDTHxHEIGHT
#           VM_NAME=shell-vm (another name uses its own overlay-NAME.qcow2)
set -euo pipefail

VM=$(dirname "$(readlink -f "$0")")
B=$(readlink -m "${BUILD_DIR:-$VM/build}")
SHELL_DIR=$(readlink -f "$VM/../shell")
VM_NAME=${VM_NAME:-shell-vm}
QMP=${XDG_RUNTIME_DIR:-/tmp}/$VM_NAME.qmp
if [[ $VM_NAME == shell-vm ]]; then OVERLAY=overlay.qcow2 SERIAL=serial.log; else OVERLAY=overlay-$VM_NAME.qcow2 SERIAL=serial-$VM_NAME.log; fi
GPU=${GPU:-virgl} CPUS=${CPUS:-8} MEM=${MEM:-8G} SSH_PORT=${SSH_PORT:-2222} RES=${RES:-}

headless= service=
for arg; do
  case $arg in
    --headless) headless=1 ;;
    --service) service=1 ;;
    *) sed -n '2,8p' "$0" >&2; exit 2 ;;
  esac
done

[[ -f $B/base.raw ]] || { echo "No image. Run $VM/build.sh first." >&2; exit 1; }

if [[ $service ]]; then
  exec systemd-run --user --unit="$VM_NAME" --collect --setenv=VM_NAME="$VM_NAME" \
    --setenv=GPU="$GPU" --setenv=CPUS="$CPUS" --setenv=MEM="$MEM" --setenv=SSH_PORT="$SSH_PORT" --setenv=RES="$RES" \
    --setenv=WAYLAND_DISPLAY="${WAYLAND_DISPLAY:-}" --setenv=BUILD_DIR="$B" \
    "$VM/run.sh" ${headless:+--headless}
fi

[[ -f $B/$OVERLAY ]] || qemu-img create -q -f qcow2 -b base.raw -F raw "$B/$OVERLAY"

case $GPU in
  virgl) gpu=virtio-gpu-gl-pci gl=on;  offscreen=egl-headless ;;
  soft)  gpu=virtio-gpu-pci    gl=off; offscreen=none ;;
  *) echo "GPU must be virgl or soft" >&2; exit 2 ;;
esac
if [[ $headless ]]; then display=$offscreen; else display=gtk,gl=$gl; fi
# The screen's own size, which Hyprland then picks and keeps through reloads.
[[ $RES ]] && gpu+=,xres=${RES%x*},yres=${RES#*x}

exec qemu-system-aarch64 -name "$VM_NAME" -nodefaults \
  -machine virt,accel=kvm,gic-version=host -cpu host -smp "$CPUS" -m "$MEM" \
  -kernel "$B/Image" -initrd "$B/initramfs" \
  -append "root=/dev/vda rw console=ttyAMA0 loglevel=4" \
  -drive if=none,id=root,file="$B/$OVERLAY",format=qcow2,discard=unmap \
  -device virtio-blk-pci,drive=root \
  -netdev user,id=net,hostfwd=tcp:127.0.0.1:"$SSH_PORT"-:22 \
  -device virtio-net-pci,netdev=net \
  -virtfs local,path="$SHELL_DIR",mount_tag=shell,security_model=none,readonly=on \
  -device "$gpu" -display "$display" \
  -device virtio-keyboard-pci -device virtio-tablet-pci -device virtio-rng-pci \
  -audiodev none,id=snd -device virtio-sound-pci,audiodev=snd \
  -serial file:"$B/$SERIAL" -monitor none \
  -qmp unix:"$QMP",server=on,wait=off
