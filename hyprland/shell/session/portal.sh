#!/bin/sh
# Point the Hyprland screen-share portal at our picker, for this login only:
# a drop-in under the runtime folder, gone when the session ends. Nothing in
# ~/.config changes, so another desktop keeps its own picker.
#   portal.sh        set up
#   portal.sh off    undo (the session launcher does this on the way out)
dir=$(dirname "$(readlink -f "$0")")
conf=${XDG_RUNTIME_DIR:?}/modern-xdg
drop=$XDG_RUNTIME_DIR/systemd/user/xdg-desktop-portal-hyprland.service.d

if [ "$1" = off ]; then
    rm -rf "$conf" "$drop"
    systemctl --user daemon-reload
    systemctl --user try-restart xdg-desktop-portal-hyprland.service
    exit 0
fi

want="screencopy {
    custom_picker_binary = $dir/picker.sh
}"
[ -f "$conf/hypr/xdph.conf" ] && [ "$(cat "$conf/hypr/xdph.conf")" = "$want" ] && exit 0
mkdir -p "$conf/hypr" "$drop"
printf '%s\n' "$want" >"$conf/hypr/xdph.conf"
printf '[Service]\nEnvironment="XDG_CONFIG_HOME=%s"\n' "$conf" >"$drop/modern.conf"
systemctl --user daemon-reload
systemctl --user try-restart xdg-desktop-portal-hyprland.service
