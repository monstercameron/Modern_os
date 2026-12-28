#!/bin/sh
# Build the fallback lock screen, unless it is installed beside the shell or
# already built. It must exist before it is needed.
dir=$(dirname "$(readlink -f "$0")")
[ -x "$dir/fallback/modern-lock" ] && exit 0
out=${XDG_CACHE_HOME:-$HOME/.cache}/modern-shell
make -s -C "$dir/fallback" OUT="$out" 2>&1 | systemd-cat -t modern-lock
[ -x "$out/modern-lock" ] && exit 0
notify-send -u critical "Fallback lock screen not built" "See: journalctl -b -t modern-lock" 2>/dev/null
exit 1
