#!/bin/sh
# Run in the guest once the session has been restored: what a saved session
# cannot say (the focus view, what has the focus, a fresh notification feed).
set -eu

address() { hyprctl clients -j | jq -r --arg t "$1" 'first(.[] | select(.title == $t) | .address) // empty'; }
go() { hyprctl dispatch "$1" >/dev/null; }

# Desktop 1: 7 windows and the snapshot's 3; desktop 2: 6.
for _ in $(seq 1 60); do
    [ "$(hyprctl clients -j | jq 'length')" -ge 16 ] && break
    sleep 0.5
done
sleep 4

go 'hl.dsp.focus({ workspace = 2 })'
sleep 2
go "hl.dsp.focus({ window = \"address:$(address Code)\" })"
sleep 1
go 'hl.dsp.global("modern:focus")'
sleep 3
go 'hl.dsp.focus({ workspace = 1 })'
sleep 2
go "hl.dsp.focus({ window = \"address:$(address Notes)\" })"
sleep 1
# The floating window in front, and the pointer on the bar, where it brings up
# no window's buttons.
hyprctl eval "modern.activate('$(address Calculator)')" >/dev/null
sleep 1
go 'hl.dsp.cursor.move({ x = 1000, y = 20 })'
quickshell ipc --any-display -p /mnt/shell call demo fresh
sleep 3
