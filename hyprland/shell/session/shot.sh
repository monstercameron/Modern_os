#!/bin/sh
# Screenshot: shot.sh area|window|screen. Saved to Pictures/Screenshots and
# copied. In "area", a drag picks a region and a click picks a window.
pictures=$(xdg-user-dir PICTURES 2>/dev/null)
[ -n "$pictures" ] && [ "$pictures" != "$HOME" ] || pictures=$HOME/Pictures
dir=$pictures/Screenshots
mkdir -p "$dir"
file=$dir/Screenshot_$(date +%Y-%m-%d_%H-%M-%S).png
[ -e "$file" ] && file=${file%.png}_$$.png

screen=$(hyprctl -j monitors | jq -r '.[] | select(.focused) | .name')
case ${1:-area} in
    screen) grim -o "$screen" "$file" ;;
    window)
        area=$(hyprctl -j activewindow | jq -r 'select(.address) | "\(.at[0]),\(.at[1]) \(.size[0])x\(.size[1])"')
        [ -n "$area" ] || exit 1
        grim -g "$area" "$file"
        ;;
    area)
        look=${XDG_STATE_HOME:-$HOME/.local/state}/modern-shell/look.json
        accent=$(jq -r .accent "$look" 2>/dev/null)
        [ -n "$accent" ] && [ "$accent" != null ] || accent='#60a5fa'
        shown=$(hyprctl -j monitors | jq -c '[.[].activeWorkspace.id]')
        area=$(hyprctl -j clients |
            jq -r --argjson shown "$shown" '.[] | select(.mapped and (.hidden | not) and (.workspace.id as $w | $shown | index($w))) | "\(.at[0]),\(.at[1]) \(.size[0])x\(.size[1])"' |
            slurp -d -w 2 -c "$accent" -b '#00000066' -s '#00000000' -B '#00000000') || exit 0
        grim -g "$area" "$file"
        ;;
    *) exit 2 ;;
esac || { notify-send -a Screenshot "Screenshot failed"; exit 1; }

wl-copy -t image/png <"$file"
notify-send -a Screenshot -i "$file" "Screenshot saved" "$(basename "$file") · copied to the clipboard"
