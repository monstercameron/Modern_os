#!/bin/bash
# Guest side of twin.sh. Mutter is only there to give the second Hyprland a
# display to draw into: Hyprland cannot start with no screen at all.
T=$HOME/mt
SHARE=/mnt/shell
unset DISPLAY

# `live` compares the VM's own desktop instead: without hardware rendering
# (GPU=soft) no Hyprland starts inside mutter.
where() {
  if [ -f "$T/live" ]; then
    export XDG_RUNTIME_DIR=/run/user/$(id -u)
    unset XDG_STATE_HOME
  else
    export XDG_RUNTIME_DIR=$T/run XDG_STATE_HOME=$T/state
  fi
}
where

attach() {
  export HYPRLAND_INSTANCE_SIGNATURE=$(ls -t "$XDG_RUNTIME_DIR/hypr" 2>/dev/null | head -1)
  export WAYLAND_DISPLAY=$(hyprctl instances -j | jq -r --arg i "$HYPRLAND_INSTANCE_SIGNATURE" '.[] | select(.instance == $i) | .wl_socket')
}

stop() {
  pkill -f "$T/pointer $T/ptr"
  pkill -f "wtype -s 3600000"
  [ -f "$T/pid" ] && kill -- -"$(cat "$T/pid")" 2>/dev/null
  rm -f "$T/pid"
  if systemctl is-active -q modern-vt; then
    sudo systemctl stop modern-vt
    sudo chvt 1
  fi
  sleep 1
}

pointer() {
  [ "$T/pointer" -nt "$T/pointer.c" ] && return
  local xml=/usr/share/wlr-protocols/unstable/wlr-virtual-pointer-unstable-v1.xml
  wayland-scanner client-header "$xml" "$T/virtual-pointer.h"
  wayland-scanner private-code "$xml" "$T/virtual-pointer.c"
  cc -O2 -I"$T" "$T/pointer.c" "$T/virtual-pointer.c" -o "$T/pointer" -lwayland-client
}

# The mouse and keyboard stay plugged in for as long as the twin runs.
hands() {
  pointer
  if ! pgrep -f "$T/pointer $T/ptr" >/dev/null; then
    rm -f "$T/ptr"
    mkfifo "$T/ptr"
    setsid nohup "$T/pointer" "$T/ptr" </dev/null >>"$T/log" 2>&1 &
    sleep 1
  fi
  if ! pgrep -f "wtype -s 3600000" >/dev/null; then
    setsid nohup wtype -s 3600000 -k Shift_L </dev/null >>"$T/log" 2>&1 &
    sleep 1
  fi
}

cmd=$1
shift
case $cmd in
start)
  stop
  rm -f "$T/live"
  where
  rm -rf "$T/run/hypr" "$T"/run/wayland-*
  cat > "$T/test.lua" <<EOF
dofile("$SHARE/hyprland.lua")
hl.monitor({ output = "WAYLAND-1", mode = "2304x1440@60", position = "0x0", scale = 1 })
EOF
  make -s -C "$SHARE/plugin" >"$T/build.log" 2>&1
  setsid nohup dbus-run-session -- mutter --headless --wayland --no-x11 --virtual-monitor 2304x1440 \
    -- Hyprland -c "$T/test.lua" </dev/null >"$T/log" 2>&1 &
  echo $! > "$T/pid"
  sleep 6
  attach
  hands
  hyprctl monitors | head -2
  hyprctl configerrors
  ;;
stop) stop ;;
vt)
  # A given Hyprland (the patched one by default) in a session of its own on the
  # third console, at 2304x1440, to try a build before the desktop uses it.
  # Without hardware rendering nothing can be nested inside another compositor.
  # The VM's desktop waits on the first console; `stop` goes back to it.
  stop
  rm -f "$T/live"
  where
  rm -rf "$T/run/hypr" "$T"/run/wayland-*
  bin=${1:-/opt/modern-hyprland/bin/Hyprland}
  case $bin in
  /opt/modern-hyprland/*) export PKG_CONFIG_PATH=/opt/modern-hyprland/share/pkgconfig; flavour=patched ;;
  *) flavour=stock ;;
  esac
  make -C "$SHARE/plugin" OUT="$T/plugin-$flavour" >"$T/build.log" 2>&1
  printf '%s\n' "dofile(\"$SHARE/hyprland.lua\")" \
    'hl.monitor({ output = "Virtual-1", mode = "2304x1440@60", position = "0x0", scale = 1 })' >"$T/test.lua"
  sudo systemd-run --quiet --unit=modern-vt --collect -p PAMName=login -p User="$(id -un)" \
    -p TTYPath=/dev/tty3 -p StandardInput=tty -p StandardOutput=journal -p StandardError=journal \
    env XDG_RUNTIME_DIR="$T/run" XDG_STATE_HOME="$T/state" MODERN_PLUGIN="$T/plugin-$flavour/modern.so" \
    XDG_CURRENT_DESKTOP=Hyprland XCURSOR_THEME=Adwaita XCURSOR_SIZE=24 \
    dbus-run-session -- start-hyprland --path "$bin" -- -c "$T/test.lua"
  sudo chvt 3
  sleep 7
  attach
  hands
  hyprctl monitors | head -2
  hyprctl configerrors
  ;;
live)
  stop
  mkdir -p "$T"
  touch "$T/live"
  where
  attach
  hands
  hyprctl monitors | head -2
  hyprctl configerrors
  ;;
reload)
  attach
  # The VM's own desktop reloads itself when a file in the shell is saved.
  if [ -f "$T/live" ]; then
    sleep 4
    hyprctl configerrors
    exit
  fi
  hyprctl reload >/dev/null
  quickshell kill -p "$SHARE" >/dev/null 2>&1
  sleep 0.3
  hyprctl dispatch "hl.dsp.exec_cmd(\"quickshell -p $SHARE\")" >/dev/null
  sleep 1.5
  hyprctl configerrors
  ;;
plugin)
  attach
  so=${XDG_CACHE_HOME:-$HOME/.cache}/modern-shell/modern.so
  hyprctl plugin unload "$so"
  hyprctl plugin load "$so"
  hyprctl reload >/dev/null
  hyprctl configerrors
  ;;
ctl) attach; hyprctl "$@" ;;
run) attach; "$@" ;;
shot) attach; grim - ;;
input)
  attach
  hands
  for step in "$@"; do
    case $step in
    k:*) wtype -k "${step#k:}" ;;
    super:*) wtype -M logo -k "${step#super:}" -m logo ;;
    ctrl:*) wtype -M ctrl -k "${step#ctrl:}" -m ctrl ;;
    shift:*) wtype -M shift -k "${step#shift:}" -m shift ;;
    t:*) wtype "${step#t:}" ;;
    s:*) sleep "${step#s:}" ;;
    *)
      echo "$step" >"$T/ptr"
      sleep 0.08
      ;;
    esac
  done
  ;;
esac
