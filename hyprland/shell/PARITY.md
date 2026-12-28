# Parity with the Modern_os prototype

The prototype is the spec. A row says **matches** only after a side-by-side
look at 2304x1440 (`../shots-shell/compare/`).

Status: `matches` · `built` (works, not compared) · `differs` · `missing` ·
`blocked` (the platform cannot).

Ctrl+Shift in the demo is Super here.

## In a VM window, without a GPU (28 Dec)

- Drawn in software, so the two endless movers are held back
  (`services/Pace.qml`, set by `keep-running.sh`): status lights breathe in
  steps of 160 ms, live pictures of windows are taken every 400 ms. With a GPU
  both move as the prototype's do; that path was not run here.
- At 2304x1440 transitions start within 35 ms and then draw a frame every 13 to
  27 ms (worst 64 ms, leaving a snapshot); an app's window is up 140 to 330 ms
  after Enter (`../soak/frames-final.txt`, `../tools/frames.py`). Fewer pixels
  draw faster.
- At rest: the start screen takes about 3 of 8 cores (its tiles keep turning;
  it was 6), a snapshot tile about 1 (was 5), a desktop of terminals next to
  none. The shell starts only `df` and `nmcli`, once a minute each.
- The snapshot tile opened 64 times out of 64 by button, picture, keyboard and
  menu with all eight cores busy (`../tools/open50.py`).
- Sizes checked: 1100x700 to 2304x1440, resized with things on screen.

Left for later, outside the demo:

- Battery: the start screen's cost above; memory (shell 670 to 1050 MB,
  Hyprland 300, much of it software-drawing buffers); not measured on a GPU.
- Crashes on leaving the session: two causes are patched
  (`screenshare-exit`, `stack-exit`); `stack-exit` was not reproduced after the
  patch and is not in the packed build (`vm/cache`) yet.
- Installing on the laptop: see `README.md` and `LOGIN.md`.
- Each new window halves the focused tile, as in the prototype, so from about
  ten on a small screen the newest are slivers.

## Patched Hyprland

Live scaled small windows, floating windows behind the tiles, the even split and
several rows below need it (`patches/hyprland/`). `vm/build.sh` installs it by
default at `/opt/modern-hyprland` and leaves the package's Hyprland as the way
back; `SSH_PORT=<port> vm/patched.sh install` or `stock` switches a running
guest. A full rebuild into a separate image was proven on 28 Dec (`vm/README.md`).

## Theme

Compared in `demo-34/35` against `wip-theme`, `wip-theme-nord`,
`wip-theme-light-desk`, `wip-empty`.

| Item | Status |
|---|---|
| Dark default tokens and derived shades | matches |
| 10 presets (Dark, Light, Midnight Blue, Purple Haze, Forest Green, Sunset Orange, Nord, Warm Paper, Obsidian, High Contrast) | matches (Dark, Nord, Light looked at) |
| Accent swatches, "Theme" accent | matches |
| Custom colour | matches: side by side with the demo's native picker in Chromium (shots-shell/compare/row53-picker-chromium-left-shell-right.png): size, anchor under the swatch, well, hue strip, icons and fields; a click on the strip changes the accent. The eyedropper picks a pixel off the screen (tried: a red swatch gave #e11d48, the picker stayed open) |
| Corners: Sharp, Subtle, Rounded | matches (Purple Haze and Obsidian against the demo, pixel corners sampled): radius is the frame's outer corner, and the client's corners are square where it meets the title bar and console strip (`patches/hyprland/square-inside-frames.patch`) |
| Borders, gaps, shadow per preset, also on real windows | matches (Purple Haze, High Contrast, Obsidian compared): borders over 1px are 2px thicker on the window in use, as the demo's `--theme-border-width-focus` |
| Theme popover under the palette button | matches |
| Empty desktop hint | matches |
| Motion speed; full, reduced, none; the five effect switches | matches (level and each switch set from Settings and read back; Start with its effect off appears in one frame; All apps, the launch toast, tick and click mark now obey the same conditions as the prototype’s) |

## Taskbar

| Item | Status |
|---|---|
| 40px bar, chrome colour, bottom line | matches |
| Start button (accent while open, tooltip) | matches |
| Desktop cells: current, used (dot), empty (dashed), wheel, tooltip | matches (wheel stepped both ways, stops at the ends) |
| Desktop cell as drop target: fill over 450ms, switch and carry; drop sends | matches |
| Focus view button, three states | matches (on, off and unavailable compared) |
| Save layout button | matches (opens the dialog; compared with `demo-36`) |
| Hidden-windows chip (bottom left) | matches (`demo-113`, `shell-113`; its list opened and a window restored) |
| Window pills: active halo, hidden dashed italic, icons when narrow, scroll arrows and fades | matches (`demo-80`, `demo-81`, `demo-82` at 1200 wide: names, then icons that scroll with arrows and fading ends, the hidden one dashed and italic) |
| Stacked / behind-tiles mark on a pill | matches (`demo-77`, `shell-77`); the prototype marks no stack on a pill, so neither do we now |
| Pill press: hide the active one, else bring up | matches (hid and brought back) |
| Hover preview: title bar with minimise, maximise, close; body | matches |
| Pill context menu | matches |
| Taskbar context menu (close all, tile, cascade, save layout, settings) | matches (`demo-160-taskbar-menu`; every action clicked; the focus ring shows only with nothing open, as in the demo). Lock and Power… are this desktop's own additions |
| No window controls in the middle of the bar (the prototype has none) | matches |
| Agent button, palette button with accent dot | matches |
| Tray group: Wi-Fi, Bluetooth, do not disturb, volume, battery, clock as one button | matches |
| Wi-Fi, volume, battery hover popovers | matches (`demo-83-*`; volume with a dummy sound card in the guest; battery with a stand-in kernel battery built in the guest, 67% and the time left, same wording as the demo). Not seen on a real battery |
| Arrow, Home and End move along the bar | matches (Super+F6 takes the keyboard to the bar, then the desktop, then the hidden chip; arrows, Home, End, Tab, Return, Menu) |

## Window frame

Drawn by the plugin in `plugin/`. Apps that draw their own header keep it: they
get the hover cluster but no title bar of ours.

| Item | Status |
|---|---|
| Border: accent when active, muted on hover, soft accent halo on focus | matches: accent, 2px 18% halo, muted hover (#b3b3b9, the demo's computed value) and plain border sampled from guest pixels. Hover shows muted only with "Focus follows mouse" off, as in the demo; that setting now also stops the pointer moving focus between a tile and a floating window |
| Tiled: no title bar; hover cluster top centre (move, minimise, close) | matches |
| Floating: 40px title bar, app icon square, title; merged where the app has its own header | matches: the shell's own apps, cluster to the pixel (`demo-06-float-hover`, `shell-06-float-merged`). GTK apps too: their header is the title bar, their window buttons are turned off, the cluster sits at its top centre, drag and double-click by it (exercised). An app the shell cannot turn the buttons off for (other toolkits) keeps them |
| Floating cluster: tile/grab, minimise, maximise/restore, close | matches (every button clicked, floating and tiled) |
| Cluster reveal fade and rise; button hover, press, tooltips | matches |
| Grab handle moves floating windows (6px threshold, Esc cancels) | matches (exercised: follows from the press point, Esc puts it back) |
| Double-click title bar maximises | matches (exercised: maximises and restores) |
| Snap picker on maximise hover (wait mark, 3x3 grid) | matches |
| Drag snap zones: halves, quarters, preview outline | matches |
| Resize handles, accent on hover | matches: 4px strips and 12px corners inside the frame, stacked in the demo's order, same tint and cursors (tint sampled on an edge and a corner; edges dragged). Nothing resizes a floating window from outside its frame (`windows-resize-inside.patch`; stock Hyprland still does, within 15px) |
| Title bar context menu (snap, centre, move, resize, save, about, close), on tiled and floating bars | matches (against `demo-60`) |
| Floating windows may hang off screen; "Center on screen" | matches (exercised: dragged off the edge, then centred from its menu) |
| Floating drops behind tiles; raise all | matches on the patched Hyprland (`patches/hyprland/floating-below-tiles.patch`; `demo-77`, `shell-77`): a click on a tile, the taskbar or a focus key drops them, a click in a gap or on the pill brings one up, Super+Alt+V all. In focus view they go under the small windows too, and a press on a small window over one takes the small window (exercised). Stock Hyprland ignores the tag |
| Loading face on the new window, flip and grow out of its tile | matches (`demo-117`, guest frames at 3x: face down on the tile, under the swinging tiles, name reads backwards once turned over, as in the demo; face held 420ms then a 60ms fade where the demo cuts) |
| Geometry spring on move, maximise, retile | matches (maximise and restore sampled frame by frame in both: same progress at each moment and the same 0.8% overshoot; Hyprland's spring at stiffness 400, damping 30, mass 0.8, at any speed setting as there; a carried tile's neighbours ease 160ms) |

## Tiling

Compared in `demo-16/38/39` against `wip-stack-hover`, `wip-tiledrag-side`,
`wip-tiledrag-stack`, `wip-hidden`, `wip-resize-split`.

| Item | Status |
|---|---|
| Focus follows the pointer | matches on the patched Hyprland (`pointer-reenters.patch`; 15 steps run in both, `tools/demo-scripts/35-focus-follow.mjs`): entering a window focuses it, also back from the taskbar or a gap; keys move focus without the pointer taking it back; leaving a floating window for a tile by more than 8px drops the floating ones behind (`36-float-leave.mjs`, same steps in the guest). Focus view, shared middle and stacks exercised. One difference: when a window slides under a still pointer the demo focuses it at once (so an app opened from Start by click can lose focus to the window under the pointer); ours does it at the pointer's next movement |
| Dwindle split, 8px gaps | matches on the patched Hyprland (`dwindle-even-halves.patch`: a nested split is 566/566 as in the prototype, measured); stock lands 2px off |
| Divider between tiles: 2px accent line, drag, double-click equalises | matches (`demo-114`, `shell-114`: hover, drag and double-click; the line follows the drag and the split cursor holds through it) |
| Grab drag on a tiled window: lift, live preview, dashed slot, "Stack here", pointer chip, Esc | matches (the preview is the real layout) |
| Carry to another desktop by holding over its cell | matches (`demo-115`, `shell-115`: held over the cell, over the new desktop, dropped) |
| Stack pill: dots, next, unstack; grows on hover; tooltips | matches |
| Stack pill: wheel over more than eight dots, keyboard focus on it | matches (wheel scrolls the dots; Super+F6 onto the desktop puts arrows and Tab on the window's controls and pill, Return presses, Esc leaves) |
| Stack transitions (cycle, drop in, pill in and out) | matches (the prototype's timings, sampled frame by frame at 3x: the dropped window settles from 103% while the one covered falls back to 94% and dims, the dots trade places, the pill travels in). Contents going out and coming in move as a picture of the window; a dropped window settling needs the patched Hyprland |
| Float, minimise, send or drag takes a window out of its stack | matches (all four exercised on a stack in the guest) |
| "Next window: beside / below" hint, Super+\\ | matches (`demo-113`, `shell-113`; text 1px higher) |
| Resize mode bar | matches the source design |
| Hidden windows picker and "N hidden" chip | matches the source design |

## Focus view

The geometry, drop zones and labels run from the prototype's own kernel files
(`focus/entry.js`, bundled to `focus/kernel.mjs`). Compared in `demo-14`
against `cmp-focus-view`. `Super+Alt+F` or the bar button.

| Item | Status |
|---|---|
| Large centre, small windows round it in the same boxes, name strips, bar button pressed | matches |
| Inside a small window | patched Hyprland: the window itself, live, scaled into its slot by the compositor. The shell's own apps draw the demo's summary face at that size (`apps/faces/SummaryFace.qml`; Clock looked at, updating). Other people's apps have no summary to draw and show as they are |
| Very tall or wide small windows | matches on the patched Hyprland: the window is laid out at the slot's own shape, nothing is shrunk (exercised). Stock shows a shrunk picture |
| Click a small window to swap it in; hover edge; glide from where it was | matches on the patched Hyprland (`demo-80` for the hover edge; glide sampled frame by frame at 3× slow motion against the demo: 367ms, same curve, the middle of the box moving evenly while laid size and scale move apart, so it swells on the way as the demo does) |
| Drag to the centre or a side, several in the centre, drop labels, Esc | matches (`demo-81` replace, `demo-82` side, `demo-85` share; Esc puts everything back) |
| Divider between windows sharing the centre, drag and double-click | matches (dragged and double-clicked; accent line) |
| "Add to center", "Move to side" menu, "Send to ring" button and menu item | matches (menu compared with `demo-83`, shared middle with `demo-84`; every item tried) |
| A stack as one small window, with its count | matches the demo's stylesheet (`.fv-count`), exercised; no demo picture, as Claude Code's safety check blocked the command that would have taken one. The small window had come out empty when the stack's front window was not its first (fixed) |
| Move and resize keys, Super+arrows into the small windows | matches (real chords: Super+arrows, Super+Alt+arrows swap in a shared middle, Super+S then arrows resize it, Esc leaves) |
| Tab reaches the small windows | matches the prototype on the patched Hyprland (exercised): from the focused window's controls (Super+F6) Tab goes on to the small windows, Shift+Tab back, Return swaps, arrows move one to a side, Esc leaves |
| Drag never leaves the desktop, as in the prototype | matches (dragged onto a desktop button: the window stayed) |
| New, closed, hidden, maximised, floated windows while viewed | matches (exercised; a floated window keeps the focus while another takes the middle) |
| Remembered per desktop, across desktop switches and a shell restart | matches (exercised) |
| Leaving puts the tiling back as it was | matches (same places and sizes after) |
| Second monitor | matches where the demo says anything (it has one screen): exercised with a second output in the VM. A bar on each screen; Start, popovers and new windows open on the screen in use, and only its Start button lights; a saved layout opened onto the other screen takes that screen's sizes (fixed); unplugging brings the windows back. A focus view keeps its names, summary faces and buttons while the pointer is on the other screen, and they work from there (exercised with a scale 2 screen beside a scale 1) |
| A desktop with more windows than it has room for | differs: a tile under 80px tall gives up its title bar, where the demo would clip it. Without this the window was left a negative height (seen on a small second screen) |

## Start screen

Compared in `demo-01/27/28/30/32/33` against `wip-start`, `wip-hover`,
`wip-tile-menu`, `wip-help`, `wip-allapps`, `wip-jump`, `wip-end`,
`wip-tile-drag`.

| Item | Status |
|---|---|
| Header: All apps, filter with count, zoom control, help button and panel | matches |
| Row and column layout (all rows that fit, columns widen, CSS grid flow) | matches |
| Tile order and sizes | matches (same rules, applied to the installed apps) |
| Zoom 50–200% by control, keys, Ctrl+wheel and pinch at the pointer | matches (`demo-100/101/108/109`: 60, 80, 120, 200%; control, Ctrl+=, Ctrl+-, Ctrl+0 and Ctrl+wheel exercised; pinch out and in with a virtual touchpad in the guest, clamped at 50 and 200%. Not tried on a real touchpad) |
| Tile face: gradient, hairlines, tilt, glare | matches |
| Tile press | matches (`demo-102`: ring, toolbar, tilt, tile in hand, hint; dropped on the desktop it places the app). The hint sits 2px higher than in the demo |
| Default, live and icon-only faces by tile size | matches (60% icon-only, 100%, 200%; the plain face is top-aligned as in the demo) |
| Status dot, progress bar, corner ⋯, launch arrow | matches |
| Count badge on tiles and All apps rows | matches (test messages inside the guest) |
| Live faces: media, clock, system, files | matches (`demo-108/109/110`: clock, files, system, mosaic, pictures and the music face at rest, hovered, playing) |
| Widgets chosen for a tile in Tile Configurator (clock, progress, media, checklist, battery and the rest) | matches: every widget type is in Configure Tile (click, drag, size, persist exercised) |
| Tile controls on live faces | matches (`demo-110`: strip on hover, play; a clicked control leaves its tile focused with the strip held, as in the demo) |
| Window mark and window control bar on tiles | matches (every button clicked: picker, Focus, Float, Tile, Minimize, Restore, Maximize, Restore size, Close; Focus and Restore on a hidden window go to its own desktop, as the demo's do) |
| Tile context menu with submenus | matches: "Configure Tile" and "Clear Notifications" added (clicked: the badge goes and the app's notifications are marked read, as the demo keeps the two in step) |
| Resize Mode on a tile | matches (`demo-106`; every app tile goes into the mode, size clicked, Esc leaves) |
| Start screen background menu (refresh, new folder, save layout, add snapshot, settings) | matches (`demo-103`, `shell-103`, including the focus ring) |
| Drag to reorder, ghost and insertion bar, auto-pan | matches |
| Ctrl+click and Ctrl+Enter keep Start up; toast; tick mark | matches (`demo-107`: toast and tick; the window opened behind is the one focused when Start closes) |
| Press and hold: ring, tile in hand, dashed slot, "Stack here", caption (`demo-50`, `shell-76`) | matches: windows make room as it is carried (an unseen stand-in window is dragged, and the app takes its place) |
| "Place in layout…" and Shift+Enter: pick bar, click or arrows, Enter, Esc (`demo-52`, `demo-74`, `shell-74`) | matches |
| Placing in the focus view, or onto a snapshot tile to go inside it (`demo-73..75`, `shell-73..75`) | matches (pointer and keyboard; a screen edge, a share of the middle, inside a tile) |
| Turnstile in and out; launched tile last | matches (`demo-116`, guest frames at 3x: hinge, wave, launched tile leaves last, backdrop clears while tiles swing; the exit fade had been starting before the tiles turned) |
| All apps: list, letter headers, jump grid, keys, view transition | matches (transition built) |
| Arrow key selection, PageUp/Down, type to filter, Esc order | matches |
| Super+Down/Up for All apps, Super+Left/Right to pan | matches (pressed as real chords, pan tried at 200%) |
| Cursor accent mark over the start screen | matches |
| Saved layout tiles with a picture of the layout, first on the board | matches |

## Layouts and nesting

Compared in `demo-40/42/44/45/48/75` against `cmp-save-dialog`, `cmp-layout-tiles`,
`wip-snapshot-picker`, `wip-snapshot-tile`, `wip-snapshot-rename`,
`wip-snapshot-inside`, `wip-snapshot-menu`. `Super+Alt+L` also saves.

| Item | Status |
|---|---|
| Save layout dialog | matches |
| Notice after saving, renaming, updating, deleting, with Undo | matches (`demo-41`, `demo-118`: same size, spacing and wording; save, update, delete and Undo exercised) |
| Layout tile: picture and name; menu | matches (menu in the prototype's order, with "Embed in another layout" and its greyed reasons) |
| Open: same apps already there are arranged, else launched on an empty desktop | matches (exercised both ways from the tile: the open windows arranged, and closed apps launched again on the empty desktop; tiles, floating, stack, hidden) |
| Rename, update a saved layout; F2 and Delete on the tile | matches (F2, rename, Delete, Undo and the tile menu's update exercised; the board closes up as the demo's does, `demo-118`) |
| Focus view saved with a layout and restored | matches (saved and reopened from the tile: the saved window is in the middle again; it used to take whichever app opened last) |
| Add snapshot picker (saved layouts, empty, refusal reasons) | matches: all three refusals seen (inside itself, holds what it would go inside, six deep), in the demo's words and order |
| Snapshot tile: header, Open button, picture, hover frame | matches |
| Inside the picture | matches (`demo-78`, `shell-78`): the windows live, each with its console strip; the shell's own apps show their summary face under 0.6 size; a nested snapshot is blocks of colour. Other people's apps have no summary face, so show as they are however small. A focus view inside it is drawn with its small windows in their slots, which needs `windows-capture-whole.patch` (a capture was cut off at the screen's height). Live needs `patches/hyprland/window-capture-awake.patch` (a suspended app stops drawing) and the shell's one-pixel heartbeat (`components/CapturePulse.qml`); on stock Hyprland apps that obey "suspended" stand still |
| Tile menu (open, rename, float or tile, close) | matches |
| Rename snapshot dialog | matches |
| Go in; Up button, `Super+Backspace`; trail in the bar | matches (`Super+Backspace` pressed as a chord inside a snapshot) |
| Move into a snapshot, move up a layer | matches (both exercised; "Move up a layer" and "Move into" are on the taskbar menu too, which also gained the demo's "Save layout…") |
| Zoom transition in and out | matches (`row207-zoom-*`: compared with `demo-119` going in and out. Both desktops are pictures zoomed together; the zoom starts two frames after the picture is ready: in the VM, 50–115ms after the click, nearly all of it reading the screen back in software (not tried on a GPU). Whole trip about 175ms in, 330ms out. Other apps' title bars in the moving picture have their line and name but no buttons) |
| Snapshots inside snapshots | matches: two deep, trail, Up twice, the inner one drawn as blocks (exercised) |
| A snapshot tile saved inside a layout | matches (exercised: one layout embedded in another and opened, the tile came back holding its four windows) |
| Snapshot tiles across a shell restart | matches (exercised: re-made, then put back on their desktop) |
| The sample "Workload B" layout | left out: demo content |

## Notifications and quick settings

Compared in `demo-36/37` against `wip-panel`, `wip-toast`, `wip-badges`
(test messages sent with `notify-send` inside the guest only).

| Item | Status |
|---|---|
| Right panel: grouped list, unread, mark read, clear, collapse | matches (`demo-36`, `shell-36-panel`; mark all read, a group's Clear, collapse and Clear all exercised). A sender named like one of the shell's apps gets its icon |
| Toast (6s, held on hover) | matches: the same notification side by side with the demo's (`toast-demo-left-shell-right.png`): card and lines to the pixel; the small close cross is drawn a shade fainter by Qt |
| Count badge on tiles and All apps rows; unread line on Mail and Messages tiles | matches (test messages inside the guest) |
| Media controls in the panel | matches (`demo-111`: title, artist, album, seek, previous, play, next, mute, level). The shell's Music, Video and Podcasts share it, and so does any other player (tried with a stand-in inside the guest) |
| Wi-Fi, Bluetooth, dark mode, do not disturb toggles | matches (Wi-Fi and Bluetooth greyed in the guest, which has neither) |
| Volume and brightness sliders, battery row | matches (`demo-111`; volume set from the slider and read back, battery shown with a stand-in UPower inside the guest). Brightness set from this slider and from Settings and read back from the device, on a stand-in backlight driver inside the guest; with no backlight the row is greyed |
| "Pause demo notifications" row | matches (`demo-36`, `shell-36-panel`). It starts on, because the made-up feed is off unless asked for; switching it off starts the feed, on again clears it (exercised) |

## Agent

Compared in `demo-53..59` against the twin desktop. As in the prototype, no
model is connected: a small matcher over the real windows, desktops, theme and
keys answers, and the overlay says so.

| Item | Status |
|---|---|
| Overlay from the bar button or `Super+G`: Codex / Claude Code, not-connected notice, context windows, suggestions, transcript, prompt | matches |
| Agent app (a tiled window with its own conversation, Clear) | matches (`shell-56` beside `demo-55/56`; suggestions, asking, "open settings", Clear and Tab exercised; the transcript now sits at the same height) |
| "ask/tell <app> ..." passes the question to that window's console | matches (beside `demo-123`: same answer, the console opens dimmed under the panel and the panel keeps the keyboard) |
| Agent as a Start tile and in All apps | matches (both) |
| Resting console strip under each window | matches: also a Tab stop after the app's own controls and, on other people's windows, after the window buttons (Super+F6); Return opens it (exercised on a terminal, Agent and Settings). Clicking it opens the console |
| Console drawer: tabs, intro, `/help`, prompt recall, Esc | matches (Tab stops in the demo's order: grip, chosen tab, new tab, dock, close, transcript, suggestions, prompt; arrows, Home, End and Delete on the tabs) |
| Dock beside, resize by the grip, per-app size remembered | matches: drag to both ends, double-click reset, the grip's tooltip and keys (arrows 16px, Shift or Page 64px, Home, End, Return), measured against the demo's to the pixel, bottom and side |
| Drawer beside an app with its own header | matches for the shell's own apps on the patched Hyprland (`demo-59`, `shell-79-side-drawer`): the header spans the window and the drawer lies under it. Other people's apps with a header of their own (GTK, browsers) get it beside the whole window: their header's height is not ours to know, and their picture cannot be cut under it. Stock Hyprland: beside the whole window |
| Drawer on real windows | matches on the patched Hyprland (`windows-own-layers.patch`), exercised: drawn as part of its window, so it follows a drag, is covered by whatever covers the window, takes no press meant for the window over it, leaves the resize edges working, and scales with a small focus-view window (a shell app's summary face covers it). The first press elsewhere while the console has the keyboard now lands, as in the demo. A snapshot's picture shows the resting strip, not an open drawer (a window capture has the app's surface only). Stock Hyprland: a layer that hides while covered, during a drag and on small windows |

## Settings

The shell's own Settings window (`overlays/SettingsWindow.qml`), compared in
`demo-62..72` against `shell-62`, `shell-65..72`. It works on the shell's own
settings and the computer's sound, network, Bluetooth and backlight.

| Item | Status |
|---|---|
| Window, page list, Personalization (all of it) | matches |
| System, Display, Privacy | matches (the guest has no Wi-Fi, Bluetooth or backlight, so those controls are greyed there) |
| Apps: tile size list and Open, for the installed apps | matches |
| Network | matches: same rows, switch and Connect/Connected buttons (`demo-67`); tried in the VM against three simulated access points: open and locked networks, a wrong and a right password, Wi-Fi off and on, and the bar icon and popover (`demo-83`). A new locked network asks for its password under its row, which the demo's example networks never need |
| Sound: volume, output, notifications, do not disturb | matches (`demo-112`, `shell-112`; volume and do not disturb exercised, the output list shows the guest's dummy card) |
| Sound: "Demo notifications" | matches (switched on: toast and badges; off again) |
| Data: export, import, reset all with its dialog, current settings | matches the page and the dialog (export and import tried: a good file, one with a space in its name, and one that is not an export). The dialog sits in the middle of the window, not of the screen |
| Data: "Saved session" and its two-step "Clear Saved Session" | matches (`demo-71`, `shell-71`; pressed: every window closed and the session was forgotten) |
| Data: "Example data" | matches (reset clicked through; Tasks went back to its originals) |
| Super+Alt+R resets everything | matches (pressed in the VM) |
| Opened from the desktop and taskbar menus, quick settings, its Start tile and All apps | matches (all five exercised; a new window starts on Personalization and an open one is brought forward, as in the demo) |

## Apps

The prototype's own apps, in `apps/`. Each is its own window (tiles, floats,
stacks, shows in the bar, All apps and Start). "Look" was compared side by side
in `shots-shell/compare/app-<id>.png`, and all 36 again on the rebuilt image,
full screen (`shots-shell/final/app-<id>.png` beside `demo-<id>.png`); that pass
fixed line heights in small captions, the browser's and Maps' bars, stat cards,
the Drawing slider, About's key chips and dividers, the Agent welcome, Task
Manager's "Running" until focus moves, and "Mail"/"Podcasts" in the console
strip. What still differs there is only real data against sample data, Super
against Ctrl+Shift in key names, and 1 px rounding. "Behaviour" is what was actually
exercised in the VM; "built" means ported but not tried by hand, keyboard included.

| App | States and interactions | Data | Look | Behaviour |
|---|---|---|---|---|
| Terminal | prompt, commands, Up/Down history, Ctrl+C | real | matches | matches |
| Browser | start page, local pages, address bar, back, forward, reload, bookmarks | sample | matches | matches |
| Settings | the shell's own window (see Settings) | real | see above | see above |
| Text | write and preview, bold, italic, bullet | sample | matches | matches |
| Voice | record, level meter, clip list, play, delete | real mic, sample clips | matches | matches; record, stop, play, delete tried with a virtual microphone (no real one) |
| Music | play, next, like, shuffle, repeat one, volume | real files if any, else sample | matches | matches |
| Video | play, seek, captions, up next | real files if any, else sample | matches | matches |
| Files | folders, filter, new file or folder, open, rename, details, move to trash (asked first) | real | matches | matches; new, rename, move to trash (and cancel) exercised on real files |
| Messages | threads, type and send, quick replies | sample, nothing sent | matches | matches |
| Email | folders, search, read, compose, reply, delete, discard | sample, nothing sent | matches | matches |
| Calendar | month, day, new event, delete | sample | matches | matches; the time picker is drawn to match Chrome's own popup, which is the browser's, not the prototype's |
| Notes | list, search, write and preview, delete | sample | matches | matches |
| Tasks | filters, tags, add, complete, progress | sample | matches | matches |
| Calculator | keys, history, clear, keyboard | real | matches | matches; Tab goes through the window buttons and then the console hint strip, as in the prototype |
| PDF | pages, previous and next | real files if any, else sample | matches | matches |
| Photos | grid, filters, viewer, step, favourite, back | real files if any, else sample | matches | matches |
| Camera | viewfinder, shoot, timer, filters, shots | real camera if present, else simulated | matches | matches on a v4l2loopback test camera (shutter, timer, filter); real camera not tried |
| Recorder | record, level meter, clip list, play, delete | real mic, sample clips | matches | matches; record, stop, play, delete tried with a virtual microphone (no real one) |
| Podcast | library, now playing, speed | sample | matches | matches |
| Activity Monitor | CPU and memory graphs, window list, pause | real | matches | matches |
| Task Manager | totals, sort, focus, minimise, close (asked first), Super+Shift+Escape | real windows; our apps share the shell's process, so their rows say "shared" and the totals count it once | matches | sort, minimise, close (asked first), console match; Focus keeps the chosen window while the pointer moves over Task Manager; leaving and coming back focuses Task Manager again, as in the prototype |
| Disk Utility | volumes, breakdown, verify (read-only) | real | matches | matches |
| Weather | now, next hours, days, C and F | sample | matches | matches |
| Maps | places, search, route, traffic | sample | matches | matches |
| Chat | channels, messages, send | sample, nothing sent | matches | matches |
| Video Call | join, mic, camera, leave | sample, nothing sent | matches | matches |
| Contacts | search, all and starred, star, call, video, mail | sample | matches | matches |
| Code | file list, open, line numbers, Up/Down | built-in sample files; opens real files read-only | matches | matches |
| Database | SQL box, run, rows | local sample tables | matches | matches |
| Drawing | colours, sizes, draw, undo, clear | real | matches | matches |
| Slides | slides, notes, presenter note, keys | sample | matches | matches |
| Clock | world clocks, stopwatch with laps | real time | matches | matches |
| News | categories, open, save | sample | matches | matches |
| Tile Config | 15 widgets, sizes, colour, icon, badge, progress and list inputs, placed widgets, actions, reset, undo | saved locally | matches | matches: size, drag and click to place, colour, icon, title, badge, preview buttons, span, remove, reset, undo, progress slider, list items. list box lines, pop-up lists, check and cross icons. Scrolled to the end at full width, both columns are within 1 px of the demo (title field, badge row, field borders and translucent borders over coloured fills matched; `demo-97-` / `shell-97-tileconfig-end.png`) |
| Agent | the shell's own window (see Agent) | real | see above | see above |
| About | counts and keys | real | matches | matches |

| Across the apps | Status |
|---|---|
| Closing the console | matches: the keyboard goes back to the console's window, not to whatever the pointer rests on |
| App console: suggestions, intro, /help, /about, the app's own answers | 34 apps, 205 commands and intros compared with the prototype's answers. Differs only where ours reads real data (files, CPU and memory, disks, theme list, times, window ids, real clips, which "delete all" keeps), in two sentences that say "in the browser", and "close <app>" asks first |
| Live tile faces and their quick actions | matches; every quick button clicked beside the prototype's. Re-run Command runs in the real shell, so its output differs |
| Small summary face in the focus view (`apps/faces/SummaryFace.qml`) | faces and every face button work on the patched Hyprland (`patches/`) |
| Settings export and import | matches (export written, a changed copy imported and applied) |
| Demo notifications: badges, mark read, "Clear Notifications", actions | matches |
| Half and quarter tiles, floating windows, light and Nord | looks compared (`shots-shell/looks/`); the floating Agent window shows its header icon |
| Notifications panel: "Pause demo notifications" | matches (see Notifications and quick settings) |

Edits made from the apps side in files of the window manager and console work
(28 Dec), for their owner:

- `hyprland.lua`: `input.mouse_refocus = false` (focus only on entering a
  window, as the prototype does); `modern.chrome_keys` takes a second argument,
  `back`.
- `plugin/main.cpp`: Tab past either end of the window buttons goes back into
  one of our own apps; `chrome_keys(true, true)` starts at the last button.
- `services/Consoles.qml`: `/help` and `/about` use an app's own console title.
- `components/Select.qml`: new `inset` property (default unchanged).

Reviewed 28 Dec: focus-on-entry needed a Hyprland patch to match (see "Focus
follows the pointer"). Tab past the window buttons into our own apps works (the
Agent and Settings windows now hand over as the app frame does, through
`components/ChromeStop.qml`).

Fixed since: a floating window that had dropped behind the tiles stays there
after a session restart (the session keeps it; a saved layout opens it in front,
as the prototype's does).

Reproduction, focus view not repainting small windows (stock Hyprland only;
`vm/patched.sh stock`): open Music, then Calculator; press Super+Alt+F. Music's
small window keeps a partial or squashed picture of its face instead of
painting it at the slot's size. With `vm/patched.sh install` it paints correctly.

A trap met here: Qt's engine skips the call in `a?.b?.[name]?.()` without an
error. Test the function and call it on its own line.

## Everything else

| Item | Status |
|---|---|
| Context menus: look, entry spring, submenus, keys | matches (`row354-*`: the tile menu and its submenu beside the prototype’s by keyboard and pointer; Right, Left, Esc, Tab and the 300ms aim grace exercised; same spring numbers. The parent of an open submenu is now dimmed, and ▦ ✓ ▸ are the prototype’s sizes) |
| Press feedback on every control (WinJS shrink) | matches (`row355-*`: a held workspace button is the same colour to the pixel and a held menu row the same size; sliders and text fields left out, as in the prototype) |
| Tooltips (350ms, 11px) | matches (`row356-*`; shows at once on Tab and goes on press, as the prototype’s does; panel header buttons are now Tab stops) |
| Shortcut sheet (hold Super, Super+/) | matches (against `demo-19`; a held Super key tried in the VM; desktops read 1–9, the real keys) |
| About dialog | matches (against `demo-61`; the app's own name, icon, description and package version) |
| Session restore: the windows and their layout come back after a restart | matches, except what each app was showing, which is the app's own to keep (tried by restarting the desktop session: two desktops, a focus view, a snapshot and its inside came back, and the desktop left was the one shown) |

## Cannot match

| Item | Why |
|---|---|
| Header text and buttons inside apps | real apps draw their own |
