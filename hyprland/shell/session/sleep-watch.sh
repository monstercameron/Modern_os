#!/bin/bash
# Lock before the computer sleeps, and when logind asks (loginctl lock-session).
# Holds a delay inhibitor so the lock screen is up before the machine goes.
dir=$(dirname "$(readlink -f "$0")")
exec 9>"${XDG_RUNTIME_DIR:?}/modern-sleep-${HYPRLAND_INSTANCE_SIGNATURE:?}.guard"
flock -n 9 || exit 0

exec 3< <(exec stdbuf -oL gdbus monitor --system --dest org.freedesktop.login1 9>&-)
monitor=$!
holder=
trap 'kill $monitor $holder 2>/dev/null' EXIT
trap 'exit 0' HUP INT TERM
# Gone with its desktop: logging out does not end a detached process by itself.
socket=$XDG_RUNTIME_DIR/hypr/$HYPRLAND_INSTANCE_SIGNATURE/.socket.sock
(while [ -S "$socket" ]; do sleep 5; done; kill $$) 9>&- 3<&- &

while :; do
    # The inhibitor lasts as long as its command, which waits on this pipe.
    coproc hold { exec systemd-inhibit --what=sleep --mode=delay --who=modern-shell --why="Lock the screen first" cat >/dev/null; } 9>&-
    holder=$hold_PID
    release=${hold[1]}

    while read -r line <&3 || exit 0; do
        case $line in
            *"PrepareForSleep (true"*) break ;;
            *"/session/"*"Session.Lock ()"*) "$dir/lock.sh" 9>&- ;;
        esac
    done
    # logind waits 5 seconds at most. If neither lock screen could cover the
    # screen it sleeps anyway, and says so again on waking.
    unlocked=
    "$dir/lock.sh" --wait 9>&- || unlocked=1
    eval "exec $release>&-"
    wait "$holder" 2>/dev/null

    while read -r line <&3 || exit 0; do
        case $line in
            *"PrepareForSleep (false"*) break ;;
        esac
    done
    if [ -n "$unlocked" ]; then
        hyprctl notify 3 30000 "rgb(f43f5e)" "  This computer slept WITHOUT being locked." >/dev/null 2>&1
        notify-send -u critical "Slept without being locked" "The lock screen could not start. See: journalctl -b -t modern-lock" 2>/dev/null &
    fi
    # The screen may have been blanked on the way down.
    hyprctl dispatch 'hl.dsp.dpms({ action = "enable" })' >/dev/null 2>&1
done
