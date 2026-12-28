# Shared by vm/demo.sh, demo/prepare.sh and demo/update.sh. Source it.
#
# image/base.raw      the VM image, a copy of vm/build-new's
# image/built.qcow2   base + the shell's Hyprland and the demo's guest settings
# image/prepared.qcow2 built + the frozen shell and the arranged desktop
# image/state         the prepared machine's memory, so a start is a resume
# run/                the disk of the running demo (thrown away) and --keep's

DEMO=$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")
IMG=${DEMO_IMG:-$DEMO/image}
RUN=${DEMO_RUN:-$DEMO/run}
CPUS=${DEMO_CPUS:-8}
MEM=${DEMO_MEM:-6G}
# The window the desktop is prepared for, in the laptop's logical pixels; the
# guest renders it at the laptop's scale (guest/display-follow).
RES=${DEMO_RES:-1800x1125}

die() { echo "demo: $*" >&2; exit 1; }

# A port on 127.0.0.1 that nothing listens on.
free_port() {
  local p
  for p in $(seq "${1:-2260}" 2399); do
    ss -Hltn "sport = :$p" | grep -q . || { echo "$p"; return; }
  done
  die "no free port"
}

# qemu_args DISK PORT QMP SERIAL  -> the machine, in QEMU_ARGS. The saved state
# only loads into the same machine, so everything that starts one uses this.
qemu_args() {
  QEMU_ARGS=(-nodefaults
    -machine virt,accel=kvm,gic-version=host -cpu host -smp "$CPUS" -m "$MEM"
    -kernel "$IMG/Image" -initrd "$IMG/initramfs"
    -append "root=/dev/vda rw console=ttyAMA0 quiet loglevel=0 systemd.show_status=0 rd.udev.log_level=3 vt.global_cursor_default=0"
    -drive "if=none,id=root,file=$1,format=qcow2,discard=unmap"
    -device virtio-blk-pci,drive=root
    -netdev "user,id=net,hostfwd=tcp:127.0.0.1:$2-:22"
    -device virtio-net-pci,netdev=net
    -device "virtio-gpu-pci,xres=${RES%x*},yres=${RES#*x}"
    -device virtio-keyboard-pci -device virtio-tablet-pci -device virtio-rng-pci
    -serial "file:$4" -monitor none
    -qmp "unix:$3,server=on,wait=off")
}

# gssh PORT CMD...  -> a command in a guest.
gssh() {
  local port=$1
  shift
  ssh -F /dev/null -p "$port" -i "$IMG/id_ed25519" \
    -o IdentitiesOnly=yes -o IdentityAgent=none \
    -o UserKnownHostsFile="\"$IMG/known_hosts\"" -o HostKeyAlias=shell-vm \
    -o ConnectTimeout=3 -o LogLevel=ERROR \
    dev@127.0.0.1 "$@"
}

wait_ssh() { # PORT PID
  local i
  for i in $(seq 1 240); do
    gssh "$1" true 2>/dev/null && return
    [[ -d /proc/$2 ]] || die "the VM exited while starting"
    sleep 0.5
  done
  die "no SSH after two minutes"
}

# qmp SOCKET JSON...  -> each command in turn, printing each answer.
qmp() {
  python3 -I "$DEMO/qmp.py" "$@"
}
