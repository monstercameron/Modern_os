#!/bin/sh
# The shell, started again whenever it dies. Windows belong to Hyprland and are
# left where they are; the shell reads them back when it returns. Run by
# hyprland.lua. `quickshell kill` ends it for good.
#
# Quickshell restarts itself after a crash of its own. This is for the rest:
# killed outright, out of memory, or a crash too early for that.
config=$1
# One of these to a shell: a second waits for the first to leave, then gives up.
# Without this a reload could leave two shells, since `quickshell kill` reports
# failure for a shell that has restarted itself after a crash.
exec 9>"${XDG_RUNTIME_DIR:-/tmp}/modern-shell-$(printf %s "$config" | cksum | cut -d' ' -f1).lock"
flock -w 5 9 || exit 0
quick=0
# Hyprland gives what it starts nowhere to write, and that output is the only
# place a disconnect is explained: keep it (journalctl -t modern-shell).
# systemd-cat becomes the command, so the exit status is still the shell's.
log=
systemd-cat -t modern-shell true 2>/dev/null && log="systemd-cat -t modern-shell"
# Drawn on the processor (a VM window, say)? Then what moves endlessly on screen
# is held to a few frames a second (services/Pace.qml).
for p in $(pgrep -x Hyprland); do
    grep -qs llvmpipe /proc/"$p"/task/*/comm && export MODERN_SOFTWARE=1
done
while :; do
    began=$(date +%s)
    # (not holding the lock itself: apps it starts would keep it after us)
    $log quickshell -p "$config" 9>&-
    status=$?
    # Asked to stop, or the desktop itself is going.
    [ "$status" -eq 0 ] && exit 0
    hyprctl version >/dev/null 2>&1 || exit 0
    if [ $(($(date +%s) - began)) -lt 10 ]; then
        quick=$((quick + 1))
    else
        quick=0
    fi
    if [ "$quick" -ge 5 ]; then
        hyprctl notify 3 60000 0 "Modern OS: the shell keeps stopping (exit $status) and was left off. Windows and keys still work." >/dev/null
        exit 1
    fi
    sleep 1
done
