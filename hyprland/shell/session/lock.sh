#!/bin/bash
# Lock the session, and keep it locked until the password is given.
#   lock.sh          lock
#   lock.sh --wait   lock, and return once the screen is covered (1: it is not)
# The lock screen is a process of its own, so the shell crashing or reloading
# does not touch it. While the flag file is there the session counts as locked:
# if the lock screen dies it is started again (Hyprland keeps the screen covered
# meanwhile, see allow_session_lock_restore in session.lua).
#
# Two lock screens: the usual one (lock/, Quickshell) and a plain fallback
# (fallback/, C) for when the usual one does not confirm the screen is covered.
dir=$(dirname "$(readlink -f "$0")")
flag=${XDG_RUNTIME_DIR:?}/modern-lock-${HYPRLAND_INSTANCE_SIGNATURE:?}

if [ "$1" != "--child" ]; then
    # A failure left from an earlier try says nothing about this one.
    rm -f "$flag.failed"
    touch "$flag"
    setsid -f "$0" --child >/dev/null 2>&1
    if [ "$1" = "--wait" ]; then
        n=0
        while [ ! -e "$flag.secure" ] && [ ! -e "$flag.failed" ] && [ $n -lt 160 ]; do
            sleep 0.05
            n=$((n + 1))
        done
        [ -e "$flag.secure" ] || exit 1
    fi
    exit 0
fi

# One keeper at a time.
exec 9>"$flag.guard"
flock -n 9 || exit 0

say() {
    echo "$*" | systemd-cat -t modern-lock -p warning
}

# Installed beside the shell, or built at login (see build-fallback.sh).
fallback=$dir/fallback/modern-lock
[ -x "$fallback" ] || fallback=${XDG_CACHE_HOME:-$HOME/.cache}/modern-shell/modern-lock

# Run a lock screen and stay with it until it ends. It has $1 twentieths of a
# second to cover the screen, or it is stopped. Returns 1 if it never did.
attempt() {
    local limit=$1 n=0 covered=
    shift
    rm -f "$flag.secure" "$flag.usefallback"
    "$@" 9>&- &
    local pid=$!
    while kill -0 $pid 2>/dev/null; do
        if [ -z "$covered" ]; then
            if [ -e "$flag.secure" ]; then
                covered=1
                rm -f "$flag.failed"
            elif [ $n -ge $limit ]; then
                say "lock screen did not cover the screen in time: ${*##*/}"
                kill -9 $pid
                break
            fi
            n=$((n + 1))
            sleep 0.05
        else
            # It cannot check passwords: hand over to the other one.
            if [ -e "$flag.usefallback" ]; then
                kill -9 $pid
                break
            fi
            sleep 0.3
        fi
    done
    wait $pid 2>/dev/null
    # Unlocked before we looked counts as covered.
    [ -n "$covered" ] || [ ! -e "$flag" ]
}

# The desktop itself has gone: nothing left to cover.
desktop_gone() {
    [ ! -S "$XDG_RUNTIME_DIR/hypr/$HYPRLAND_INSTANCE_SIGNATURE/.socket.sock" ]
}

warn() {
    say "THE SCREEN COULD NOT BE LOCKED"
    hyprctl notify 3 20000 "rgb(f43f5e)" "  The screen could NOT be locked. Do not leave this computer unattended." >/dev/null 2>&1
    notify-send -u critical "The screen could not be locked" \
        "Both lock screens failed to start. Log out before leaving this computer. See: journalctl -b -t modern-lock" 2>/dev/null &
}

crashes=0 failures=0 ever=
while [ -e "$flag" ]; do
    # The usual lock screen, unless it cannot work or keeps dying.
    if [ -r "$dir/lock/pam/lock" ] && [ ! -e "$flag.usefallback" ] && [ $crashes -lt 3 ]; then
        if attempt 40 env MODERN_LOCK_FLAG="$flag" quickshell -p "$dir/lock"; then
            ever=1
            [ -e "$flag" ] || break
            desktop_gone && break
            [ -e "$flag.usefallback" ] || crashes=$((crashes + 1))
            sleep 0.3
            [ -e "$flag.usefallback" ] || continue
        fi
    fi
    [ -e "$flag" ] || break
    desktop_gone && break
    say "starting the fallback lock screen"
    if [ -x "$fallback" ] && attempt 40 "$fallback" "$flag" "$dir/fallback/pam"; then
        ever=1
        crashes=0
        sleep 0.3
        continue
    fi
    [ -e "$flag" ] || break
    desktop_gone && break

    # Neither could. Say so, and keep trying for a while; a session that has
    # been covered once is never given up on, as it may still be covered.
    crashes=0
    failures=$((failures + 1))
    touch "$flag.failed"
    [ $((failures % 10)) = 1 ] && warn
    if [ -z "$ever" ] && [ $failures -ge 10 ]; then
        rm -f "$flag"
        break
    fi
    sleep 3
done
rm -f "$flag.secure" "$flag.usefallback"
