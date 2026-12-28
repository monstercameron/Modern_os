#!/bin/sh
# The screen-share portal's picker: asks which screen or window to share and
# prints the answer the way xdg-desktop-portal-hyprland reads it.
dir=$(dirname "$(readlink -f "$0")")
answer=$(mktemp "${XDG_RUNTIME_DIR:?}/modern-pick.XXXXXX")
MODERN_PICK_ANSWER=$answer quickshell -p "$dir/picker" >/dev/null 2>&1
cat "$answer"
rm -f "$answer"
