# Modern OS shell

The `Modern_os` prototype as a real desktop: Hyprland for the windows, keys and
motion, Quickshell for the bar, start screen and overlays.

## Run

- **In the VM** (`../vm`): it starts with the VM, and saving a file here reloads
  it.
- **As a session:** `start-hyprland -- -c /path/to/this/folder/hyprland.lua`.
  Not tried outside the VM yet.

Needs Hyprland 0.57 (Lua config), Quickshell 0.3, `foot`, Liberation Sans and
JetBrains Mono Nerd Font. `wpctl`, `brightnessctl`, `nmcli`, `hyprpicker` and
UPower are used when present.

## Where things are

`PARITY.md` lists every element of the prototype and how far it matches.

| File | What |
|---|---|
| `theme.json` | Colours, fonts, spacing, radii, motion. Both halves read it. Keep `[ ] :` out of its strings. |
| `hyprland.lua` | Tiling, window looks and animations, stacks, dragging, the focus view's Hyprland half, every key |
| `plugin/` | Hyprland plugin: title bar, hover controls and snap picker, stack pill, divider line, drag hooks |
| `shell.qml` | Quickshell entry point |
| `bar/` | Desktops, open windows, window controls, tray, volume, network, battery, clock |
| `start/` | Start screen, tiles, live tiles, All apps |
| `overlays/` | Focus view tiles, drag previews, theme popover, notification panel and toasts, hidden windows, key list, hints, layout and snapshot dialogs, snapshot tiles, Settings, About, the agent overlay and app consoles |
| `services/` | Shared state: theme, settings (`Prefs`), Hyprland, apps, frames, focus view, saved layouts, snapshots (`Rooms`), the saved session, placing from the start screen (`Placer`), agent and consoles, notifications, system stats |
| `focus/` | The focus view's geometry: the prototype's own kernel files, bundled |

`focus/kernel.mjs` is generated. After editing `focus/entry.js` or
`focus/polyfill.js` (or the prototype's kernel), run `../tools/build-focus.sh`.

Super+/ lists the keys, read live from Hyprland. A new key shows up there when
its description is `Section|What it does`.

Saved in `${XDG_STATE_HOME:-~/.local/state}/modern-shell/`: pins, tile sizes and
zoom, the theme, settings, saved layouts and the session. What the focus view
has placed lasts as long as the Hyprland session, in `$XDG_RUNTIME_DIR`.

**The session** (`services/Session.qml`): the windows on each desktop, their
tiling, focus views and snapshot tiles are reopened when the desktop starts with
nothing on it. Settings, Data & Storage, "Clear Saved Session" forgets it.

**Without a GPU** (a VM window), `keep-running.sh` sees Hyprland drawing with
llvmpipe and sets `MODERN_SOFTWARE`; `services/Pace.qml` and the live pictures
then move a few times a second instead of every frame.

**Placing from the start screen** drags an unseen window of the shell's own
(`modern-placing`, kept on a special workspace) so that tiles move aside; the
app that opens takes its place.

Super+` opens the focused window's console, Super+G the agent, holding Super the
shortcut sheet, Super+F6 moves the keyboard to the bar and the desktop, and
Super+Alt+R resets every setting.

From a script: `hyprctl eval "modern.hide()"` (see the `modern.*` functions in
`hyprland.lua`), or `quickshell ipc -p <this folder> call shell start` (also
`keys`, `hidden`; each toggles).

## When something is missing or dies

The session starts either way and says what is wrong in a notification:

- **The plugin did not build or load:** no window frames; stacks show
  Hyprland's own tabs. Log: `journalctl -b -t vm-plugin` in the VM.
- **The patched Hyprland is missing:** the stock one runs, with the differences
  in `PARITY.md`.
- **The shell dies** (crash, kill, out of memory, a lost connection):
  `keep-running.sh` starts it again and the windows stay where they are. The
  shell's own apps (Notes, Clock and so on) are windows of the shell, so they
  close with it. After five quick deaths in a row it stops trying and says so.
  `quickshell kill` ends it for good. Its output: `journalctl -t modern-shell`.

## The plugin

Window title bars need compiled code: `plugin/` is our own, not `hyprbars`,
whose buttons cannot look like the prototype's. `hyprland.lua` loads
`~/.cache/modern-shell/modern.so` when it is there and starts without it when it
is not.

- **In the VM:** built by the session script before Hyprland starts
  (`vm/guest/after/usr/local/bin/vm-session`; compilers are in `vm/build.sh`).
  A change to `plugin/` takes effect on the next session.
- **On the laptop, later (not done):** with `base-devel` and `librsvg`
  installed, `make -C shell/plugin`, then start the session. Repeat after every
  Hyprland update; an old build refuses to load.

Do not unload or replace the plugin in a running session.

## The patched Hyprland

`patches/hyprland/` holds our changes to Hyprland 0.57.2 (on top of the
package's own): live small windows in the focus view and in snapshot pictures,
floating windows that drop behind tiles and are resized only from inside their
frame, console drawers that are part of their window, even tiling halves,
square corners where an app meets its frame, and focus that follows the pointer
as the prototype's does. Without them the shell still runs, with the
differences `PARITY.md` lists under "stock Hyprland".

Three of them are fixes for crashes, which stock Hyprland still has: it can fall
over on the way out while something is being captured
(`screenshare-exit.patch`) or while windows are stacked (`stack-exit.patch`),
and it disconnects a program that asks to capture a
window or screen that has just gone (`gone-capture-source.patch`). The shell
asks that when a window closes inside a snapshot tile being drawn; on stock
Hyprland it is then started again.

On the laptop, later (not done): `patches/build-hyprland.sh` builds it into
`/opt/modern-hyprland`, leaving the package as it is (it asks for sudo only to
install there). Start the session with `/opt/modern-hyprland/bin/Hyprland`,
build the plugin with
`PKG_CONFIG_PATH=/opt/modern-hyprland/share/pkgconfig`, and point
`MODERN_PLUGIN` at it, as `vm/guest/after/usr/local/bin/vm-session` does. GTK
apps with their own header need `gtk-decoration-layout=:` in their settings, so
that only the shell's window buttons show.

## The session (`session/`)

What a daily desktop needs besides the windows. `LOGIN.md` says how to install
it as a second login on the laptop.

| Part | Where | Key |
|---|---|---|
| Lock screen, its own process kept running by `lock.sh` | `lock/`, PAM in `lock/pam/` | `Super+Ctrl+L`, menus, idle, before sleep, lid |
| Fallback lock screen (plain C), for when that one cannot cover the screen | `fallback/`, built by `build-fallback.sh` | |
| Dim, lock, screen off (Settings, System) | `Idle.qml` | |
| Password prompts (polkit) | `PolkitDialog.qml` | |
| Volume, microphone, brightness overlay; media keys | `Osd.qml`, `SessionParts.qml` | the hardware keys |
| Lock, sleep, log out, restart, shut down | `PowerMenu.qml` | `Super+Escape`, power button, menus |
| Screenshots | `shot.sh` | `Print` (area or window), `Shift+Print`, `Alt+Print`, `Super+Shift+S` |
| Screen-share picker | `picker/`, `portal.sh` | |

The demo has no wallpaper, so there is none.

## Not built yet

The prototype's own apps are
in `apps/`; what is left of them, and the rest, is in `PARITY.md`.

Snapshots are numbered workspaces from 101 up, so anything that lists
workspaces on the desktop will see them.
