#!/bin/bash
# The shell's patched Hyprland in a running guest. SSH_PORT picks the guest.
#
#   patched.sh build     build it there from shell/patches, staged (15 min or so)
#   patched.sh pack      copy the staged build to vm/cache
#   patched.sh install   unpack it into a guest and restart that desktop with it
#   patched.sh stock     restart the desktop with the package's Hyprland
#
# The package is left installed throughout. Both restarts close the guest's apps.
set -euo pipefail
VM=$(dirname "$(readlink -f "$0")")
PACK=$VM/cache/modern-hyprland.tar

# greetd logs in by itself once a boot; its run file says whether it has.
restart() { "$VM/ssh.sh" 'sudo rm -f /run/greetd.run && sudo systemctl restart greetd'; }

case ${1:-} in
build)
  "$VM/ssh.sh" 'DESTDIR=$HOME/hypr-stage sh /mnt/shell/patches/build-hyprland.sh "" "" 4'
  ;;
pack)
  mkdir -p "$VM/cache"
  "$VM/ssh.sh" 'tar -C $HOME/hypr-stage -cf - opt/modern-hyprland' >"$PACK.new"
  mv "$PACK.new" "$PACK"
  echo "$PACK"
  ;;
install)
  [ -f "$PACK" ] || { echo "No $PACK: run patched.sh build and pack first." >&2; exit 1; }
  "$VM/ssh.sh" 'sudo tar -C / --no-same-owner -xf -' <"$PACK"
  "$VM/ssh.sh" 'sudo tee /usr/local/bin/vm-session >/dev/null' <"$VM/guest/after/usr/local/bin/vm-session"
  # Apps with their own header leave their buttons to the shell's.
  for gtk in gtk-3.0 gtk-4.0; do
    "$VM/ssh.sh" "sudo install -Dm644 /dev/stdin /etc/$gtk/settings.ini" <"$VM/guest/after/etc/$gtk/settings.ini"
  done
  "$VM/ssh.sh" 'rm -f ~/.use-stock-hyprland'
  restart
  ;;
stock)
  "$VM/ssh.sh" 'touch ~/.use-stock-hyprland'
  restart
  ;;
*)
  sed -n '2,9p' "$0"
  exit 1
  ;;
esac
