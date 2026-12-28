#!/bin/bash
# Build the VM image as a normal user (no sudo). Downloads packages from the
# same sources as this laptop into vm/cache, writes vm/build/base.raw.
#   BUILD_DIR=vm/build-new  build somewhere else, leaving the image in use alone
#   JOBS=8                  compile jobs for the shell's Hyprland (default all)
set -euo pipefail

VM=$(dirname "$(readlink -f "$0")")
B=$(readlink -m "${BUILD_DIR:-$VM/build}")
R=$B/rootfs
NS=(unshare --map-auto --map-root-user --setuid 0 --setgid 0 --mount --pid --fork)

PKGS=(base linux-aarch64 mkinitcpio
  hyprland quickshell foot mesa mesa-utils
  pipewire pipewire-pulse wireplumber ttf-jetbrains-mono-nerd
  openssh sudo greetd grim nano adwaita-cursors
  ttf-liberation noto-fonts noto-fonts-emoji adwaita-icon-theme upower wtype jq
  firefox nautilus gnome-calculator gnome-text-editor gnome-clocks
  gnome-system-monitor loupe papers btop mpv mpv-mpris imv
  archlinuxarm-keyring omarchy-keyring
  # To build shell/plugin (window title bars) in the guest.
  base-devel librsvg
  # To build the shell's patched Hyprland (shell/patches), and gdb for crashes.
  cmake ninja meson glaze hyprland-protocols hyprwayland-scanner xorgproto cpio gdb
  # What the shell's Settings uses: Wi-Fi, brightness and the eyedropper.
  networkmanager brightnessctl hyprpicker
  # What the demo's apps use: video, camera, sound and PDF pages.
  qt6-multimedia qt6-multimedia-ffmpeg poppler
  # A test camera for the Camera app: modprobe v4l2loopback, feed it with ffmpeg.
  linux-aarch64-headers v4l2loopback-dkms
  # For shell/session: screenshots, clipboard, notifications from scripts, the
  # keyring and screen sharing.
  slurp wl-clipboard libnotify gnome-keyring libsecret xdg-desktop-portal-hyprland
  # To build the fallback lock screen (shell/session/fallback).
  wayland-protocols cairo libxkbcommon
  # For vm/twin.sh: a second, headless desktop for comparison screenshots.
  mutter wlr-protocols wtype)

if { [[ $B == "$VM/build" ]] && systemctl --user is-active -q shell-vm; } || pgrep -u "$UID" -f "$B/overlay" >/dev/null; then
  echo "The VM is running. Stop it first: systemctl --user stop shell-vm" >&2
  exit 1
fi

mkdir -p "$B" "$VM/cache"
chmod 700 "$B"   # the unpacked rootfs has setuid files owned by you
[[ -f $B/id_ed25519 ]] || ssh-keygen -q -t ed25519 -N '' -C shell-vm -f "$B/id_ed25519"

sed "s|^\[options\]|&\nCacheDir = $VM/cache/|" /etc/pacman.conf >"$B/pacman.conf"

[[ -d $R ]] && "${NS[@]}" rm -rf "$R"
mkdir -m 755 "$R"
cp -r "$VM/guest/before/." "$R/"

# -G: the guest gets its own keyring (setup.sh), not a copy of the host's.
pacstrap -N -G -c -C "$B/pacman.conf" "$R" "${PKGS[@]}"

cp -r "$VM/guest/after/." "$R/"
cp /etc/pacman.conf "$R/etc/pacman.conf"
cp "$B/id_ed25519.pub" "$R/root/authorized_keys"
cp "$VM/guest/setup.sh" "$R/root/setup.sh"
tz=$(readlink /etc/localtime); tz=${tz#*zoneinfo/}
arch-chroot -N -r "$R" /bin/bash /root/setup.sh "$tz"

# The shell's own Hyprland, installed beside the package's. The script fetches
# the sources itself and checks them against its checksums.
# PATCHED=0 leaves it out (rehearsing shell/LOGIN.md builds it in the guest).
if [[ ${PATCHED:-1} != 0 ]]; then
cp -r "$VM/../shell/patches" "$R/root/patches"
# The guest's resolv.conf points at its own resolver, which is not running
# here: the downloads borrow this laptop's, and the link goes back after.
rm -f "$R/etc/resolv.conf"
cat /etc/resolv.conf >"$R/etc/resolv.conf"
arch-chroot -N -r "$R" /bin/sh /root/patches/build-hyprland.sh /root/hyprland-build /opt/modern-hyprland "${JOBS:-$(nproc)}"
ln -sf ../run/systemd/resolve/stub-resolv.conf "$R/etc/resolv.conf"
"${NS[@]}" rm -rf "$R/root/patches" "$R/root/hyprland-build"
fi

# Pin the guest's SSH host key for vm/ssh.sh.
awk '{print "shell-vm", $1, $2}' "$R/etc/ssh/ssh_host_ed25519_key.pub" >"$B/known_hosts"
cp "$R/boot/Image" "$B/Image"
cp "$R/boot/initramfs-linux.img" "$B/initramfs"

rm -f "$B/base.raw" "$B/overlay.qcow2"
"${NS[@]}" mkfs.ext4 -q -F -L root -d "$R" "$B/base.raw" 16G
"${NS[@]}" rm -rf "$R"
echo "Built $B/base.raw. Start with $VM/run.sh"
