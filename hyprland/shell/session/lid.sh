#!/bin/sh
# Closing the lid locks, unless an external screen is in use (clamshell).
dir=$(dirname "$(readlink -f "$0")")
external=$(hyprctl -j monitors | jq '[.[] | select(.name | test("^(eDP|LVDS|DSI)") | not)] | length')
[ "${external:-0}" -gt 0 ] || exec "$dir/lock.sh"
