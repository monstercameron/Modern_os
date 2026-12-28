#!/bin/bash
# Runs once inside the new rootfs (from build.sh). $1 is the timezone.
set -euo pipefail

sed -i 's/^#en_US.UTF-8/en_US.UTF-8/' /etc/locale.gen
locale-gen
echo LANG=en_US.UTF-8 >/etc/locale.conf
ln -sf "/usr/share/zoneinfo/$1" /etc/localtime
echo shell-vm >/etc/hostname

pacman-key --init
pacman-key --populate
# The package hook does not run under an unprivileged pacstrap.
mkinitcpio -P

systemd-sysusers
useradd -m -G wheel -s /bin/bash dev
echo 'dev:dev' | chpasswd
install -d -m 700 -o dev -g dev /home/dev/.ssh
install -m 600 -o dev -g dev /root/authorized_keys /home/dev/.ssh/authorized_keys
chmod 440 /etc/sudoers.d/dev
chmod 755 /usr/local/bin/vm-*
# GTK apps in the guest follow the shell's dark look.
dconf update
mkdir -p /mnt/shell
ssh-keygen -A

systemctl enable systemd-networkd systemd-resolved sshd greetd
systemctl set-default graphical.target
systemctl --global enable pipewire.socket pipewire-pulse.socket wireplumber.service
systemctl mask systemd-firstboot.service systemd-networkd-wait-online.service
ln -sf ../run/systemd/resolve/stub-resolv.conf /etc/resolv.conf
rm /root/authorized_keys /root/setup.sh
