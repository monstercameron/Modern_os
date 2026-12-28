# Modern OS

A tiling desktop environment that runs in a browser tab. Windows arrange themselves into a BSP layout, five workspaces sit behind `Ctrl+Shift+1..5`, and the start screen is a wall of live tiles that update while you look at them — all of it on a headless kernel with a pure reducer, a keymap service, and a per-app permission manifest.

**[Live demo](https://monstercameron.github.io/Modern_os/app/)** · **[Project page](https://monstercameron.github.io/Modern_os/)**

<table>
<tr>
<td width="33%"><a href="https://monstercameron.github.io/Modern_os/#gallery"><img src="docs/gallery/linux-tiled-desktop-thumb.webp" alt="Tiled desktop on Linux"></a><br><sub>Tiled desktop on Linux</sub></td>
<td width="33%"><a href="https://monstercameron.github.io/Modern_os/#gallery"><img src="docs/gallery/focus-view-thumb.webp" alt="Focus view"></a><br><sub>Focus view</sub></td>
<td width="33%"><a href="https://monstercameron.github.io/Modern_os/#gallery"><img src="docs/gallery/start-screen-thumb.webp" alt="Start screen and live tiles"></a><br><sub>Start screen and live tiles</sub></td>
</tr>
<tr>
<td width="33%"><a href="https://monstercameron.github.io/Modern_os/#gallery"><img src="docs/gallery/snapshot-tile-thumb.webp" alt="A desktop inside a tile"></a><br><sub>A desktop inside a tile</sub></td>
<td width="33%"><a href="https://monstercameron.github.io/Modern_os/#gallery"><img src="docs/gallery/drag-a-tiled-window-thumb.webp" alt="Drag to rearrange"></a><br><sub>Drag to rearrange</sub></td>
<td width="33%"><a href="https://monstercameron.github.io/Modern_os/#gallery"><img src="docs/gallery/firefox-terminal-files-thumb.webp" alt="Linux apps tile beside it"></a><br><sub>Linux apps tile beside it</sub></td>
</tr>
<tr>
<td width="33%"><a href="https://monstercameron.github.io/Modern_os/#gallery"><img src="docs/gallery/theme-light-thumb.webp" alt="Ten themes"></a><br><sub>Ten themes</sub></td>
<td width="33%"><a href="https://monstercameron.github.io/Modern_os/#gallery"><img src="docs/gallery/notifications-quick-settings-thumb.webp" alt="Notifications and quick settings"></a><br><sub>Notifications and quick settings</sub></td>
<td width="33%"><a href="https://monstercameron.github.io/Modern_os/#gallery"><img src="docs/gallery/web-start-screen-thumb.webp" alt="In a browser tab"></a><br><sub>In a browser tab</sub></td>
</tr>
</table>

**[See all the pictures](https://monstercameron.github.io/Modern_os/#gallery)**

## What this is

The apps are tenants; the system is the project. Most of the code is not in the 36 apps on the start screen — it is in the layer underneath them: a kernel that owns every window as pure state, a tiling engine that is a pure function from a workspace's window list to rectangles, a keymap with scopes and a reserved-chord audit, and a theme engine whose motion settings every animation has to ask for permission from.

It is a study in building the *shell* of an operating system with web primitives, not a mockup of one.

## Tiling by default, floating when you say so

Windows open into a dwindle layout: the first window owns the viewport, each new one splits the focused window along its longer axis. There are no title bars in tile mode — the layout owns the geometry, so a drag handle would be a lie, and the space goes to the app. `Ctrl+Shift+V` pops a window out into a floating one, and it grows a title bar on the way.

![Code, Mail, Weather and Tasks tiled in the web demo, none with title bars](docs/gallery/web-tiled-mid.webp)

A floating window stays where you drop it, including part way off the sides or the bottom; the taskbar is the ceiling. If one is too far off to take hold of, right-click it or its taskbar button and pick **Center on screen**, or press `Ctrl+Shift+Alt+C`.

The two ends of the taskbar always stay on screen. The window buttons share what is between: names while they fit, then app icons, then a list that scrolls by wheel, swipe or its arrows and keeps the focused window in view. On a phone the workspace buttons fold into the current one; press it to see the rest.

To take a window to another workspace, drag it by its grab handle onto a workspace button in the taskbar. Let go there to send it, or keep holding until that workspace comes up and place it yourself; a tiled window shows the usual drop preview. `Esc` puts it back where it was. Nothing snaps or docks while the pointer is over the taskbar.

Snapping and dragging by hand imply floating, because you cannot drag something the layout is positioning for you. The two-axis state machine that decides all of this — placement × display — lives in `src/kernel/windowState.js` and refuses transitions rather than inventing them.

![A calculator floating over tiled windows, on the Linux version](docs/gallery/floating-over-tiles-mid.webp)

A floating window starts in front. Move the pointer off it onto a tile, or click or keyboard-focus a tile, and the tiles come forward. It comes back when you ask for it: its taskbar entry (marked while it is behind), or `Ctrl+Shift+Alt+V` for all of them. Hovering never brings it back, and with focus-follows-mouse off hovering changes nothing.

## The keyboard is the interface

`$mod` is `Ctrl+Shift`, because Windows swallows `Super`+digit before a browser tab ever sees it. Bindings are data in one registry with a scope stack, and a dev-time audit warns when a chord resolves to something the browser or the OS takes first.

Hold `Ctrl+Shift` for a moment and the current bindings appear, read from the live keymap rather than a written-down copy, so the sheet cannot drift from what the desktop does.

![The hold-to-remember cheatsheet, three columns of bindings grouped into Workspaces, Windows and Desktop](docs/gallery/web-shortcuts-mid.webp)

| Chord | Does |
|---|---|
| `$mod+1..5` | Switch workspace |
| `$mod+Alt+1..5` | Move the window to a workspace |
| `$mod+←↑→↓` | Focus the window that way |
| `$mod+Alt+←↑→↓` | Move it — tiled swaps with its neighbour, floating snaps |
| `$mod+S` | Resize mode: bare arrows size, `Esc` leaves |
| `$mod+V` · `$mod+F` | Toggle tiling/floating · toggle maximize |
| `$mod+Alt+V` | Bring the floating windows back to the front |
| `$mod+Alt+F` | Focus view (also a taskbar button): the focused tile large, the others as small live views round it; click one to swap |
| `$mod+Alt+Enter` | In focus view: add the Tab-focused small tile to the middle, or send the focused middle tile back |
| `$mod+Alt+C` | Center the focused floating window on screen |
| `$mod+Alt+L` | Save this workspace as a layout (also a taskbar button) |
| `$mod+H` · `$mod+U` | Hide the focused window · unhide the last one |
| `$mod+Alt+U` | Pick from the hidden windows |
| `$mod+Y` · `$mod+Alt+Y` | Flip the focused split · rotate the whole layout |
| `$mod+Z` | Equalize the splits |
| `$mod+Alt+S` | Stack the focused window on the nearest one, or unstack it |
| `$mod+Alt+.` · `$mod+Alt+,` | Next · previous window in the stack |
| `F6` · `Shift+F6` | Move between the taskbar, the desktop and the hidden windows |
| `$mod+/` | List the shortcuts, and stay until closed |
| `$mod+\` | Where the next window lands: auto, beside, below |
| `$mod+Space` · `$mod+G` | Start screen · desktop agent |
| `Ctrl+click` · `Ctrl+Enter` | On the start screen (`Cmd` on a Mac): open it and keep the start screen up, to open the next |
| Press and hold a tile · `Shift+Enter` | On the start screen: choose where on the desktop it goes |
| `` $mod+` `` | The focused app's own agent |

With `$mod` set to `Alt`, the chords written `$mod+Alt` use `Shift` instead, so they stay distinct. Tiled splits can also be dragged by the gap between them, and double-clicking a gap equalizes.

Tab belongs to the focused window: it wraps inside it rather than walking out through the window behind and on into the taskbar. Moving between windows is what the chords above are for.

The middle of focus view splits like the tiling desktop. Drag a small tile onto the side of a middle tile to share its space, or onto its centre to replace it; a dashed box shows where it will land, and `Esc` cancels. Middle tiles are resized by the gap between them, and go back to the ring by dragging them out by the move button, with **Send to the ring**, or from the right-click menu (**Add to center** and **Send to ring**). At least one always stays. With several there, clicking a small tile trades it with the focused one. The arrangement belongs to the view: the tiling underneath is left as it was.

In focus view, a small tile can be dragged to the top, bottom, left or right of the screen, and its place along that side is where you let go. The middle takes whatever is left, so a side with nothing on it costs nothing. The same from its right-click menu (**Move to side**), or with the tile focused: an arrow sends it to that side, `Shift` with an arrow moves it along. A side keeps its place when its tile trades with the middle one, each workspace remembers its arrangement, and **Arrange sides automatically** hands it back. **Arrange along top and left** puts every small tile on those two sides at once. However they are arranged, the gap is the same everywhere and the tiles on a side share its whole length.

## Saved layouts

**Save layout** (taskbar button, right-click menus, or `$mod+Alt+L`) keeps the workspace on screen under a name: its windows and what they were showing, the splits, stacks, floating positions and focus view. Each one gets a tile with a small picture of it at the front of the start screen, and is stored in the browser.

Opening a tile never closes anything. It goes to a workspace already holding exactly those apps, else an empty one, adding one if need be. An app that may only be open once moves over. A layout is renamed, updated to the current arrangement or deleted from its tile's menu (`F2` and `Delete` work too); updating and deleting can be undone.

## Placing a tile

Press and hold a tile on the start screen and it lifts: the start screen steps aside and the desktop shows where a release would put it. A side of a window splits it, the middle stacks (in focus view it replaces, and the screen's edges take a tile into the ring), the middle of a snapshot tile takes it inside, and an empty desktop just takes it. An app that may only be open once moves there, and a saved layout's tile goes in as a snapshot. Letting go on the taskbar, or `Esc`, goes back to the start screen.

Moving before the hold completes still reorders the tiles. With a finger, the hold also opens the tile's menu; let go to use it, or drag on to place. **Place in layout** in that menu, and `Shift+Enter`, do the same with nothing held: click where it goes, or use the arrows for a side and `Space` for the middle, then `Enter`. Tile resize mode, which a long press used to enter, is in the tile's menu under **Resize**.

## Tiles are alive

Every tile carries its own state and animates when it changes. Nineteen simulated feeds drive them through one scheduler that lets at most two updates through per tick — a start screen where thirty tiles flip on the same frame is a slot machine, not a desktop.

The changes speak a small vocabulary: **flip** when an update replaces what was there, **slide** when it is the next item in a sequence, **roll** for a number that should count rather than cut, **peek** for something that should register without asking to be looked at, and an **attention ring** for the few that genuinely want you. The tile frame carries what is app-independent — a status light, a progress line, the ring — so a tile reports state whether or not anyone wrote it a face.

Feeds that represent messages push their counts into the kernel's badges and post to the notification bus, so a tile, its taskbar badge and the notification centre cannot disagree about how many unread emails there are.

## A notification panel, not a takeover

Notifications group by app, so twelve of them read as three sources rather than a wall. Each one dismisses on its own, unread is an accent edge that survives a dense list, and the times are real and tick while the panel is open. It is a column beside your work rather than a sheet over it.

![The notification panel, notifications grouped by app above quick settings](docs/gallery/notifications-quick-settings-mid.webp)

## A tile is a format, not a decoration

The tile configurator treats a tile as a layout problem with a budget. Pick a span and it reports the exact geometry; the span buys a number of widget slots, and each widget spends them. A 1×1 tile has no slots and says so.

![The tile configurator showing a tile preview, the size grid and the widget library](docs/gallery/tile-configurator-mid.webp)

## Under the shell

| Layer | Where | What it does |
|---|---|---|
| Kernel | `src/kernel/` | Observable store, pure reducer, typed actions, memoised selectors — the single source of truth |
| Window machine | `src/kernel/windowState.js` | Placement (tiled/floating) × display (normal/minimized/fullscreen), as a total transition table |
| Tiling engine | `src/kernel/layout/bsp.js` | A binary tree per workspace; `tree => Map<windowId, rect>`, pure |
| Keymap | `src/services/keymap.js` | Chord parsing, scope stack, reserved-chord audit, hold detection |
| Theme + motion | `src/services/theme.js` | Colour, shape, depth and motion tokens; `reduced` drops decorative movement, `none` stops it |
| Tile feeds | `src/features/tiles/` | Simulated sources, the animation vocabulary, one scheduler |
| Event bus | `src/utils/eventBus.js` | Namespaced pub/sub between apps and the shell |
| App manifests | `src/config/manifests.js` | Per-app permissions, features and instance limits |
| Focus | `src/utils/focus.js` | One definition of what Tab can reach, shared by the WM and every overlay |

The rule the layering enforces: **UI dispatches actions and reads selectors; it never mutates window state directly.** That is what let the tiling engine drop in as a pure function without a single component learning it existed.

## Agents

Every app has a console on `~` that answers from that app's live state, and the desktop has one of its own on `$mod+G` — an app like any other, so the tiling engine places it beside the work it is talking about instead of over it. The console has tabs, each with its own transcript, draft and Up/Down history; once the tab strip has focus, the arrows, Home, End and Delete work it.

![Task Manager, Activity Monitor, Disk Utility and Database tiled, each showing live values](docs/gallery/apps-system-mid.webp)

## Getting started

```bash
npm install && npm run dev
```

The dev server runs on port 5173. There is no backend.

| Script | Does |
|---|---|
| `npm run dev` | Vite dev server with HMR |
| `npm run build` | Production bundle into `dist/` |
| `npm run lint` | ESLint over the project |
| `npm run build:pages` | Rebuild the demo published at `docs/app/` |
| `npm run serve:pages` | Serve `docs/` locally on port 5174 |

## Project layout

```
src/
  kernel/       store, reducer, actions, selectors, windowState, layout/bsp
  services/     keymap, theme, persistence
  features/     launcher, tiles (feeds + motion kit), shortcuts, agent, apps, workspaces
  components/   Tile, Win, Taskbar, NotificationCenter, ContextMenu
  config/       apps.js (the tile grid), manifests.js (permissions)
  hooks/        useDesktopKeymap, useMotion, useGridNavigation, useWindowManager
  utils/        eventBus, geometry, focus, spatialNav
docs/           this project's GitHub Pages site, its picture gallery and the published demo
hyprland/       the same desktop as a real Hyprland and Quickshell shell (work in progress)
```

Deeper notes live in [`docs/`](docs/). The feature roadmap is in [`wants.md`](wants.md).

## Status

**Working** — BSP tiling with floating opt-out, five workspaces, the keymap and its cheatsheet, live tiles with nineteen feeds, the notification panel, per-app and desktop agents, the theme and motion engine, Task Manager over the real window list, and the tile configurator. All 36 apps render real content.

**Known gaps** — the taskbar and start screen do not yet read the theme tokens, so switching to a light theme changes app interiors and the notification panel but leaves the shell dark.

## Built with

React 19 · Vite 7 · Tailwind CSS 4 · Framer Motion · lucide-react
