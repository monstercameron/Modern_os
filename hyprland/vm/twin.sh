#!/bin/bash
# A second desktop inside the guest, headless and 2304x1440, for comparison
# shots. It has its own runtime folder, session bus and shell state, so the
# desktop in the VM window is left alone.
#
#   twin.sh start | stop | reload | plugin
#   twin.sh live          use the VM's own desktop instead (run.sh GPU=soft RES=2304x1440)
#   twin.sh vt [BIN]      a Hyprland build (the patched one by default) on console 3
#   twin.sh ctl ARGS      hyprctl against the twin
#   twin.sh run CMD       run a program in the twin
#   twin.sh shot FILE     save a screenshot
#   twin.sh input STEPS   pointer and keys: m:X,Y click rclick dbl down up wheel:N
#                         rdown rup k:KEY super:KEY ctrl:KEY shift:KEY t:TEXT s:SECONDS
VM=$(cd "$(dirname "$0")" && pwd)

guest() { "$VM/ssh.sh" "$(printf '%q ' bash mt/twin "$@")" </dev/null; }

case $1 in
start|live|vt)
  "$VM/ssh.sh" 'mkdir -p mt/state mt/run && chmod 700 mt/run && cat > mt/twin' < "$VM/twin-guest.sh"
  "$VM/ssh.sh" 'cat > mt/pointer.c' < "$VM/pointer.c"
  guest "$@" ;;
shot) guest shot > "$2" ;;
*) guest "$@" ;;
esac
