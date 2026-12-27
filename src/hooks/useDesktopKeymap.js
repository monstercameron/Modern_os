import { useEffect } from 'react';
import keymap, { SCOPES } from '../services/keymap.js';
import { store, dispatch, actions, select } from '../kernel/index.js';
import { read, write } from '../services/persistence.js';
import { APPS } from '../config/apps.js';
import { SN } from '../utils/constants.js';
import eventBus from '../utils/eventBus.js';
import { APP_CONSOLE_OPEN } from '../features/agent/desktopAgent.js';
import { hintStackDirection } from '../features/wm/stackMotion.js';
import { cycleRegion, watchShellFocus } from '../utils/shellFocus.js';
import { askSave } from '../features/layouts/layoutCommands.js';

/**
 * The desktop's key bindings.
 *
 * All of them live here as data so a shortcuts UI can render and rebind them
 * later without touching component code. "$mod" is the window-manager modifier,
 * which defaults to Ctrl+Shift: a browser tab never receives Super+digit,
 * because Windows binds it to taskbar activation first.
 */
export function useDesktopKeymap() {
  useEffect(() => {
    // Restore the user's chosen modifier before anything binds against it.
    const savedMod = read('keymapMod', null);
    // Ctrl+Shift is the default; see the collision notes below.
    if (savedMod) keymap.setMod(savedMod);

    const detach = keymap.attach(window);
    const unwatch = watchShellFocus();
    const bindings = [];

    const focusedId = () => store.getState().activeId;

    /*
     * Window chords do nothing under the start screen: the windows are hidden
     * behind it, and closing or moving something you cannot see is a surprise.
     * Workspace switching, unhide, the launcher and app chords are not wrapped.
     */
    const onWindows = (handler) => () => {
      if (!store.getState().launcherOpen) handler();
    };
    const onFocused = (handler) => onWindows(() => {
      const id = focusedId();
      if (id) handler(id);
    });

    /*
     * $mod is Ctrl+Shift. Two consequences shape the bindings below:
     *
     *   1. "$mod+shift+N" would collapse into "$mod+N", so moving a window to
     *      a workspace uses "$alt" as the third modifier instead (Alt, or Shift
     *      when $mod already contains Alt).
     *   2. Ctrl+Shift is crowded with browser shortcuts. Everything here is
     *      checked against RESERVED_CHORDS in the keymap service, which warns
     *      in dev if a binding would never fire. Deliberately avoided:
     *      N T W Q P O B D M A E (browser/window), I J C (devtools),
     *      R and Delete (reload, clear data), and Tab (tab cycling).
     */

    // ---- workspaces: Ctrl+Shift+1..5, Ctrl+Shift+Alt+1..5 to move ----
    for (let n = 1; n <= 9; n += 1) {
      bindings.push([
        `$mod+${n}`,
        () => dispatch(actions.switchWorkspace(n)),
        { description: `Switch to workspace ${n}`, owner: 'desktop' },
      ]);
      bindings.push([
        `$mod+$alt+${n}`,
        onFocused((id) => dispatch(actions.moveWindowToWorkspace(id, n))),
        { description: `Move window to workspace ${n}`, owner: 'desktop', repeat: false },
      ]);
    }

    // ---- snapshots ----
    bindings.push(
      ['$mod+enter', onFocused((id) => dispatch(actions.enterSnapshot(id))),
        { description: 'Open the focused snapshot', owner: 'desktop', repeat: false }],
      // Under the start screen too: an empty snapshot opens onto it.
      ['$mod+backspace', () => dispatch(actions.leaveSnapshot()),
        { description: 'Up a layer, out of a snapshot', owner: 'desktop', repeat: false }],
    );

    // ---- windows ----
    bindings.push(
      // Ctrl+Shift+Q is the browser's on some platforms, so close uses X.
      ['$mod+x', onFocused((id) => dispatch(actions.closeWindow(id))),
        { description: 'Close focused window', owner: 'desktop', repeat: false }],
      /*
       * Hide and unhide are a lettered pair.
       *
       * Minimize was on $mod+Down, which read as "close" to anyone who tried
       * it: the other three arrows snap the window, so Down looked like it
       * should snap to the bottom, and instead the window disappeared with no
       * visible trace. The arrows are a consistent set again and hiding has a
       * mnemonic of its own, next to the key that brings it back.
       */
      ['$mod+h', onFocused((id) => dispatch(actions.minimizeWindow(id))),
        { description: 'Hide focused window', owner: 'desktop', repeat: false }],
      ['$mod+u', () => dispatch(actions.restoreLastWindow()),
        { description: 'Unhide the last hidden window', owner: 'desktop', repeat: false }],
      // The picker itself belongs to the UI, which subscribes to this topic.
      ['$mod+$alt+u', () => eventBus.publish('wm.hiddenPicker.toggle'),
        { description: 'Pick a hidden window to unhide', owner: 'desktop', repeat: false }],
      ['$mod+f', onFocused((id) => dispatch(actions.toggleMaximizeWindow(id))),
        { description: 'Toggle maximize', owner: 'desktop', repeat: false }],
      ['$mod+v', onFocused((id) => dispatch(actions.toggleFloating(id))),
        { description: 'Toggle tiling / floating', owner: 'desktop', repeat: false }],
      // For a window hung too far off the screen to take hold of.
      ['$mod+$alt+c', onFocused((id) => dispatch(actions.centerWindow(id))),
        { description: 'Center the floating window on screen', owner: 'desktop', repeat: false }],
      // Floating windows drop behind the tiles once the pointer leaves one for a
      // tile (features/wm/pointerLayers.js); this is how they all come back.
      ['$mod+$alt+v', onWindows(() => dispatch(actions.raiseFloating())),
        { description: 'Bring floating windows to the front', owner: 'desktop', repeat: false }],
      ['$mod+$alt+f', onWindows(() => dispatch(actions.toggleFocusView())),
        { description: 'Focus view: one window large, the rest around it', owner: 'desktop', repeat: false }],
      ['$mod+$alt+enter', onWindows(() => {
        const state = store.getState();
        if (!select.focusViewOn(state)) return;
        // On a small tile, which Tab reaches, it comes in; otherwise the one in use leaves.
        const small = document.activeElement?.closest?.('[data-focus-thumb], [data-focus-action]')
          ?.closest('[data-window-id]')?.getAttribute('data-window-id');
        dispatch(small ? actions.placeInFocus(small) : actions.sendToFocusRing(state.activeId));
      }), { description: 'Focus view: add the small tile to the center, or send one back', owner: 'desktop', repeat: false }],
    );

    // Also under the start screen: saving disturbs nothing.
    bindings.push(['$mod+$alt+l', () => askSave(),
      { description: 'Save this workspace as a layout', owner: 'desktop', repeat: false }]);

    // ---- layout ----
    const NEXT_PREFERENCE = { auto: 'v', v: 'h', h: null };
    bindings.push(
      ['$mod+y', onFocused((id) => dispatch(actions.toggleSplit(id))),
        { description: 'Toggle split direction of the focused window', owner: 'desktop', repeat: false }],
      ['$mod+$alt+y', onWindows(() => dispatch(actions.rotateLayout())),
        { description: 'Rotate the tiling layout', owner: 'desktop', repeat: false }],
      ['$mod+z', onWindows(() => dispatch(actions.equalizeLayout())),
        { description: 'Equalize tiling split sizes', owner: 'desktop', repeat: false }],
      ['$mod+backslash', onWindows(() => {
        const current = store.getState().splitPreference || 'auto';
        dispatch(actions.setSplitPreference(NEXT_PREFERENCE[current]));
      }), { description: 'Next window split: auto, beside or below', owner: 'desktop', repeat: false }],
    );

    /*
     * Stacks are otherwise made by dragging one window onto another, and worked
     * from a pill that waits for a pointer. These are the same from the keyboard.
     */
    const inStack = (id) => select.stacks(store.getState()).some((slot) => slot.stack.includes(id));
    const nearestTile = (id) => {
      const { windows, workspaces } = store.getState();
      const me = windows.find((w) => w.id === id);
      if (!me) return null;
      // Nearest as drawn, which in focus view is not where the layout has it.
      const drawn = select.focusPlaces(store.getState());
      const at = (w) => drawn?.get(w.id)?.slot ?? w.b;
      const away = (w) => Math.hypot(
        at(w).x + at(w).w / 2 - at(me).x - at(me).w / 2,
        at(w).y + at(w).h / 2 - at(me).y - at(me).h / 2,
      );
      return windows
        .filter((w) => w.id !== id && w.ws === workspaces.current && !w.m && !w.floating)
        .sort((a, b) => away(a) - away(b))[0];
    };
    bindings.push(
      ['$mod+$alt+s', onFocused((id) => {
        if (inStack(id)) { dispatch(actions.unstackWindow(id)); return; }
        const target = nearestTile(id);
        if (target) dispatch(actions.stackWindows(id, target.id));
      }), { description: 'Stack with the nearest window, or unstack', owner: 'desktop', repeat: false }],
      ['$mod+$alt+period', onFocused((id) => dispatch(actions.cycleStack(id, 1))),
        { description: 'Next window in the stack', owner: 'desktop' }],
      ['$mod+$alt+comma', onFocused((id) => dispatch(actions.cycleStack(id, -1))),
        { description: 'Previous window in the stack', owner: 'desktop' }],
    );

    /*
     * The arrows move focus.
     *
     * This is the most-pressed key in a tiling desktop, and it had been given
     * to snapping and then to resizing -- neither of which is what an arrow
     * means when you are looking at a grid of windows. The neighbour is
     * chosen geometrically, so it works the same for tiled and floating
     * windows.
     *
     * Adding $alt moves the window instead of the focus, which is the meaning
     * it already carries: $mod+$alt+N moves a window to workspace N. A tiled
     * window trades places with its neighbour; a floating one snaps, since a
     * window outside the layout has no neighbour to trade with.
     */
    const DIRECTIONS = [['left', SN.LEFT], ['right', SN.RIGHT], ['up', SN.TOP], ['down', SN.BOTTOM]];

    for (const [direction, snapType] of DIRECTIONS) {
      bindings.push([
        `$mod+${direction}`,
        onWindows(() => dispatch(actions.focusDirection(direction))),
        { description: `Focus the window ${direction}`, owner: 'desktop' },
      ]);
      bindings.push([
        `$mod+$alt+${direction}`,
        onFocused((id) => {
          const win = store.getState().windows.find((w) => w.id === id);
          if (!win) return;
          if (win.floating) dispatch(actions.snapWindow(win.id, snapType));
          else dispatch(actions.moveWindowDirection(win.id, direction));
        }),
        { description: `Move the window ${direction}`, owner: 'desktop', repeat: false },
      ]);
    }

    /*
     * Resize is a mode, the way it is in i3.
     *
     * There is no free chord left for it -- $mod is Ctrl+Shift, so the Shift
     * row does not exist and Alt is spoken for -- and resizing is a thing you
     * do in bursts anyway. $mod+R latches, bare arrows size the focused
     * window, Escape or Enter leaves. The RESIZE scope shadows the desktop
     * and owns the keyboard while it is up, so the arrows work even when the
     * caret is sitting in an app's text field.
     */
    const setResizeMode = (on) => {
      dispatch(actions.setResizeMode(on));
      if (on) keymap.pushScope(SCOPES.RESIZE);
      else keymap.popScope(SCOPES.RESIZE);
    };

    // Not $mod+R: Ctrl+Shift+R is the browser's hard reload, and it was also
    // sitting under a stray settings-reset listener. S for size.
    bindings.push(['$mod+s', () => {
      const state = store.getState();
      const { resizeMode, launcherOpen } = state;
      // The focus view sizes a lone middle tile itself; a shared middle has dividers.
      const fixed = select.focusViewOn(state) && !select.focusCentreShared(state)
        && !state.windows.find((w) => w.id === state.activeId)?.floating;
      // Leaving is always allowed; entering needs a window you can see.
      if (resizeMode || (!launcherOpen && !fixed)) setResizeMode(!resizeMode);
    }, { description: 'Resize mode: arrows size, Esc leaves', owner: 'desktop', repeat: false }]);

    for (const [direction] of DIRECTIONS) {
      const sizeIt = onFocused((id) => {
        const win = store.getState().windows.find((w) => w.id === id);
        if (!win) return;
        if (win.floating) dispatch(actions.resizeFloating(win.id, direction));
        else dispatch(actions.resizeTile(win.id, direction));
      });
      bindings.push([direction, sizeIt, { scope: SCOPES.RESIZE, description: `Size ${direction}`, owner: 'resize' }]);
      bindings.push([`$mod+${direction}`, sizeIt, { scope: SCOPES.RESIZE, description: `Size ${direction}`, owner: 'resize' }]);
    }
    // Snapping is all the arrows otherwise do to a floating window, so resize
    // mode is also where one is moved a step at a time.
    const NUDGE = 32;
    for (const [direction] of DIRECTIONS) {
      bindings.push([`$alt+${direction}`, onFocused((id) => {
        const win = store.getState().windows.find((w) => w.id === id);
        if (!win) return;
        if (!win.floating) return void dispatch(actions.moveWindowDirection(win.id, direction));
        const dx = direction === 'left' ? -NUDGE : direction === 'right' ? NUDGE : 0;
        const dy = direction === 'up' ? -NUDGE : direction === 'down' ? NUDGE : 0;
        // moveWindowTo aims the middle of the title bar at the point given.
        dispatch(actions.moveWindowTo(win.id, win.b.x + win.b.w / 2 + dx, win.b.y + 20 + dy));
      }), { scope: SCOPES.RESIZE, description: `Move ${direction}`, owner: 'resize' }]);
    }
    bindings.push(
      ['escape', () => setResizeMode(false), { scope: SCOPES.RESIZE, description: 'Leave resize mode', owner: 'resize' }],
      ['enter', () => setResizeMode(false), { scope: SCOPES.RESIZE, description: 'Leave resize mode', owner: 'resize' }],
    );

    /*
     * Tab stays inside a window, so something has to lead out of it. F6 is the
     * usual key for stepping between the panes of an application.
     */
    bindings.push(
      ['f6', () => cycleRegion(1),
        { description: 'Go to the taskbar, then the desktop', owner: 'desktop', repeat: false }],
      ['shift+f6', () => cycleRegion(-1),
        { description: 'The same, backwards', owner: 'desktop', repeat: false }],
      // Holding $mod shows the sheet, but only while held and with no way to
      // scroll or read it. This opens it as a dialog.
      ['$mod+slash', () => eventBus.publish('wm.shortcuts.toggle'),
        { description: 'Show keyboard shortcuts', owner: 'desktop', repeat: false }],
    );

    // ---- cycle focus (Ctrl+Shift+Tab belongs to the browser) ----
    const cycle = (step) => onWindows(() => {
      const state = store.getState();
      const onScreen = state.windows.filter((w) => w.ws === state.workspaces.current && !w.m);
      if (onScreen.length < 2) return;
      const index = onScreen.findIndex((w) => w.id === state.activeId);
      const next = onScreen[(index + step + onScreen.length) % onScreen.length];
      hintStackDirection(step);
      dispatch(actions.focusWindow(next.id));
    });
    bindings.push(
      ['$mod+period', cycle(1), { description: 'Focus next window', owner: 'desktop' }],
      ['$mod+comma', cycle(-1), { description: 'Focus previous window', owner: 'desktop' }],
    );

    // ---- agents ----
    bindings.push(
      // The focused app's own console. `~` on its own does the same when the
      // caret is not in a field; this chord works even while typing.
      ['$mod+`', onFocused((id) => {
        const win = store.getState().windows.find((w) => w.id === id);
        if (win) eventBus.publish(APP_CONSOLE_OPEN, { appId: win.appId });
      }), { description: "Open the focused app's agent", owner: 'desktop', repeat: false }],

      /*
       * The desktop agent is an app, not an overlay, so it opens the same way
       * everything else does and the tiling engine places it. Opening it twice
       * focuses the window that already exists — its manifest is single
       * instance — rather than stacking copies.
       */
      ['$mod+g', () => {
        const agent = APPS.find((a) => a.id === 'agent');
        if (agent) dispatch(actions.openWindow(agent, {}));
      }, { description: 'Open the desktop agent', owner: 'desktop', repeat: false }],
    );

    // ---- launcher ----
    bindings.push(
      ['$mod+space', () => dispatch(actions.toggleLauncher()),
        { description: 'Toggle the start screen', owner: 'desktop', repeat: false }],
      ['escape', () => dispatch(actions.closeLauncher()),
        { scope: SCOPES.LAUNCHER, description: 'Close the start screen', owner: 'launcher' }],
    );

    // ---- task manager ----
    /*
     * Not Ctrl+Shift+Escape, and not $mod+Escape either -- with $mod set to
     * Ctrl+Shift those are the same chord, and it is Windows' own Task Manager
     * shortcut, which the OS takes before the page is told anything. Moving
     * the binding from one spelling to the other changed nothing; a synthetic
     * keydown in a test still fired it, which is exactly why the first fix
     * looked like it worked. It needs a different chord, not a different name
     * for the same one. Ctrl+Shift+L is unclaimed by the browsers and by the
     * rest of this keymap.
     */
    bindings.push([
      '$mod+l',
      () => {
        const taskmgr = APPS.find((a) => a.id === 'taskmgr');
        if (taskmgr) dispatch(actions.openWindow(taskmgr, {}));
      },
      { description: 'Open Task Manager', owner: 'desktop', repeat: false },
    ]);

    const unbind = keymap.bindAll(bindings);

    /*
     * Tapping the modifier on its own toggles the launcher, the way a Super tap
     * opens one on a tiling desktop. This only applies to single-key modifiers
     * (Alt, Super) — with the Ctrl+Shift default there is no unambiguous "tap",
     * and a bare Ctrl press is far too common to hang the start screen off, so
     * the keymap does not report one. $mod+Space is the binding that always
     * works.
     */
    const offTap = keymap.onModTap(() => dispatch(actions.toggleLauncher()));

    return () => {
      // The keymap outlives this hook; do not leave it latched in resize mode.
      if (store.getState().resizeMode) setResizeMode(false);
      unbind(); offTap(); unwatch(); detach();
    };
  }, []);
}

/** Persist a modifier change. */
export function setDesktopMod(mod) {
  keymap.setMod(mod);
  write('keymapMod', mod);
}
