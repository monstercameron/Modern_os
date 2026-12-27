import { describe, it, expect } from 'vitest';
import { reducer, initialState } from './reducer.js';
import * as actions from './actions.js';
import * as select from './selectors.js';
import { SN } from '../utils/constants.js';

/**
 * Reducer tests.
 *
 * These exist because the reducer is now a pure function: it reads the viewport
 * and the window gap from state and takes window ids from actions, so the same
 * (state, action) pair gives the same answer here as it does in a browser. None
 * of this was testable while it measured the DOM itself.
 */

const APP = (id, title = id) => ({ id, title, icon: {}, color: 'bg-slate-700' });

/** A desktop with a known screen, so every rectangle in here is predictable. */
const boot = () => reducer(initialState, actions.setEnv({
  viewport: { w: 1600, h: 1000 }, gap: 8,
}));

const open = (state, id) => reducer(state, actions.openWindow(APP(id)));

const openMany = (state, ids) => ids.reduce((s, id) => open(s, id), state);

const tiledOn = (state, ws) =>
  state.windows.filter((w) => w.ws === ws && !w.floating && !w.m);

const overlaps = (a, b) => !(
  a.x + a.w <= b.x + 1 || b.x + b.w <= a.x + 1 ||
  a.y + a.h <= b.y + 1 || b.y + b.h <= a.y + 1
);

const anyOverlap = (windows) => {
  for (let i = 0; i < windows.length; i += 1) {
    for (let j = i + 1; j < windows.length; j += 1) {
      if (overlaps(windows[i].b, windows[j].b)) return true;
    }
  }
  return false;
};

describe('purity', () => {
  it('gives the same result for the same input', () => {
    const s = boot();
    const action = actions.openWindow(APP('terminal'));
    expect(reducer(s, action)).toEqual(reducer(s, action));
  });

  it('lays out against the viewport in state, not the real screen', () => {
    const wide = openMany(boot(), ['a', 'b']);
    const narrow = openMany(
      reducer(initialState, actions.setEnv({ viewport: { w: 800, h: 600 }, gap: 8 })),
      ['a', 'b'],
    );
    const widest = Math.max(...wide.windows.map((w) => w.b.w));
    const narrowest = Math.max(...narrow.windows.map((w) => w.b.w));
    expect(widest).toBeGreaterThan(narrowest);
  });

  it('takes the window id from the action', () => {
    const a = actions.openWindow(APP('terminal'));
    expect(a.id).toBeTruthy();
    expect(reducer(boot(), a).windows[0].id).toBe(a.id);
  });
});

describe('opening windows', () => {
  it('the first window fills the tiling area', () => {
    const s = open(boot(), 'terminal');
    const { b } = s.windows[0];
    expect(b.w).toBeGreaterThan(1500);
    expect(b.x).toBeGreaterThanOrEqual(0);
  });

  it('a new window splits the focused pane, not the last one', () => {
    // Three windows, then focus the first and open a fourth. The fourth must
    // land beside the window that was focused.
    let s = openMany(boot(), ['a', 'b', 'c']);
    const first = s.windows[0];
    s = reducer(s, actions.focusWindow(first.id));
    const before = { ...s.windows.find((w) => w.id === first.id).b };

    s = open(s, 'd');
    const after = s.windows.find((w) => w.id === first.id).b;
    const fourth = s.windows[3].b;

    // The focused window gave up some of its own area to the newcomer...
    expect(after.w * after.h).toBeLessThan(before.w * before.h);
    // ...and the newcomer is inside where the focused window used to be.
    expect(overlaps(fourth, before)).toBe(true);
  });

  it('never overlaps tiled windows', () => {
    const s = openMany(boot(), ['a', 'b', 'c', 'd', 'e', 'f']);
    expect(anyOverlap(tiledOn(s, 1))).toBe(false);
  });
});

describe('single-instance apps', () => {
  // 'settings' is single instance in the manifest.
  it('opening one on another workspace goes to it', () => {
    let s = open(boot(), 'settings');
    const win = s.windows[0];
    s = reducer(s, actions.moveWindowToWorkspace(win.id, 3));
    s = reducer(s, actions.switchWorkspace(1));
    expect(s.workspaces.current).toBe(1);

    s = reducer(s, actions.openWindow(APP('settings')));
    expect(s.workspaces.current).toBe(3);
    expect(s.activeId).toBe(win.id);
    expect(s.windows).toHaveLength(1);
  });

  it('reopening a minimized one retiles it immediately', () => {
    let s = openMany(boot(), ['settings', 'a']);
    const settings = s.windows.find((w) => w.appId === 'settings');
    s = reducer(s, actions.minimizeWindow(settings.id));

    const other = s.windows.find((w) => w.appId === 'a');
    // With one window hidden the other owns the whole area.
    expect(s.windows.find((w) => w.id === other.id).b.w).toBeGreaterThan(1500);

    s = reducer(s, actions.openWindow(APP('settings')));
    const back = s.windows.find((w) => w.id === settings.id);
    expect(back.m).toBe(false);
    expect(back.b.w).toBeLessThan(1500);
    expect(anyOverlap(tiledOn(s, 1))).toBe(false);
  });
});

describe('workspaces', () => {
  it('shrinking the count moves windows and rebuilds their layout', () => {
    let s = boot();
    s = open(s, 'a');
    s = reducer(s, actions.switchWorkspace(5));
    s = open(s, 'b');
    s = open(s, 'c');
    expect(Object.keys(s.layouts).map(Number).sort()).toContain(5);

    s = reducer(s, actions.setWorkspaceCount(2));

    expect(s.workspaces.count).toBe(2);
    expect(s.windows.every((w) => w.ws <= 2)).toBe(true);
    // No tree left for a workspace that no longer exists.
    expect(Object.keys(s.layouts).map(Number).every((ws) => ws <= 2)).toBe(true);
    // The moved windows have real, non-overlapping rectangles right away.
    const moved = tiledOn(s, 2);
    expect(moved.length).toBe(2);
    expect(anyOverlap(moved)).toBe(false);
    for (const w of moved) {
      expect(w.b.w).toBeGreaterThan(0);
      expect(w.b.h).toBeGreaterThan(0);
    }
  });

  it('clamps a switch to a workspace that does not exist', () => {
    const s = reducer(boot(), actions.switchWorkspace(99));
    expect(s.workspaces.current).toBe(5);
  });
});

describe('the start screen follows the workspace', () => {
  const to = (s, n) => reducer(s, actions.switchWorkspace(n));

  it('opens on an empty workspace and closes on an occupied one', () => {
    let s = open(boot(), 'a');
    const id = s.activeId;
    s = to(s, 2);
    expect(s.launcherOpen).toBe(true);
    expect(s.activeId).toBeNull();
    s = to(s, 1);
    expect(s.launcherOpen).toBe(false);
    expect(s.activeId).toBe(id);
  });

  it('treats a workspace of only minimized windows as empty', () => {
    let s = open(boot(), 'a');
    s = reducer(s, actions.minimizeWindow(s.activeId));
    s = to(to(s, 2), 1);
    expect(s.launcherOpen).toBe(true);
  });

  it('choosing the current workspace closes it, unless there is nothing behind', () => {
    let s = reducer(open(boot(), 'a'), actions.openLauncher());
    expect(to(s, 1).launcherOpen).toBe(false);
    s = to(boot(), 1);
    expect(s.launcherOpen).toBe(true);
  });

  it('opens when the last window is moved away, and not when followed', () => {
    const s = open(boot(), 'a');
    const move = (follow) => reducer(s, actions.moveWindowToWorkspace(s.activeId, 2, { follow }));
    expect(move(false).launcherOpen).toBe(true);
    expect(move(true).launcherOpen).toBe(false);
  });

  it('closes when a hidden window is restored from under it', () => {
    let s = open(boot(), 'a');
    const id = s.activeId;
    s = reducer(reducer(s, actions.minimizeWindow(id)), actions.openLauncher());
    expect(reducer(s, actions.restoreWindow(id)).launcherOpen).toBe(false);
  });

  it('keeps window stacking below the overlays however often focus moves', () => {
    let s = openMany(boot(), ['a', 'b', 'c']);
    for (let i = 0; i < 1000; i += 1) {
      s = reducer(s, actions.focusWindow(s.windows[i % 3].id));
    }
    expect(Math.max(...s.windows.map((w) => w.z))).toBe(1002);
  });
});

describe('the layout owns tiled geometry', () => {
  it('refuses a direct bounds write on a tiled window', () => {
    const s = open(boot(), 'a');
    const win = s.windows[0];
    const next = reducer(s, actions.setWindowBounds(win.id, { x: 5, y: 5, w: 100, h: 100 }));
    expect(next).toBe(s);
  });

  it('allows one on a floating window', () => {
    let s = open(boot(), 'a');
    const win = s.windows[0];
    s = reducer(s, actions.toggleFloating(win.id));
    s = reducer(s, actions.setWindowBounds(win.id, { x: 5, y: 5, w: 100, h: 100 }));
    expect(s.windows[0].b).toEqual({ x: 5, y: 5, w: 100, h: 100 });
  });

  it('lets a snap through, because snapping floats the window first', () => {
    let s = open(boot(), 'a');
    const win = s.windows[0];
    s = reducer(s, actions.setWindowBounds(win.id, { x: 0, y: 40, w: 800, h: 960 }, { snapped: true }));
    expect(s.windows[0].floating).toBe(true);
    expect(s.windows[0].b.w).toBe(800);
  });
});

describe('the state machine is the only authority', () => {
  it('maximize and restore round-trip through it', () => {
    let s = open(boot(), 'a');
    const id = s.windows[0].id;
    s = reducer(s, actions.toggleMaximizeWindow(id));
    expect(s.windows[0].sn).toBe(SN.FULL);
    s = reducer(s, actions.toggleMaximizeWindow(id));
    expect(s.windows[0].sn).toBe(SN.NONE);
  });

  it('refuses to maximize a window that already is, leaving state untouched', () => {
    let s = open(boot(), 'a');
    const id = s.windows[0].id;
    s = reducer(s, actions.maximizeWindow(id));
    const maxed = s;
    s = reducer(s, actions.maximizeWindow(id));
    expect(s).toBe(maxed);
  });

  it('a fullscreen window leaves the tiling tree and comes back', () => {
    let s = openMany(boot(), ['a', 'b']);
    const id = s.windows[0].id;
    const shared = s.windows[1].b.w;

    s = reducer(s, actions.maximizeWindow(id));
    // The other window now has the area to itself.
    expect(s.windows[1].b.w).toBeGreaterThan(shared);

    s = reducer(s, actions.unmaximizeWindow(id));
    expect(s.windows[1].b.w).toBe(shared);
    expect(anyOverlap(tiledOn(s, 1))).toBe(false);
  });

  it('minimize hides a window and restore brings it back into the layout', () => {
    let s = openMany(boot(), ['a', 'b']);
    const id = s.windows[0].id;
    s = reducer(s, actions.minimizeWindow(id));
    expect(s.windows[0].m).toBe(true);
    expect(tiledOn(s, 1)).toHaveLength(1);

    s = reducer(s, actions.restoreWindow(id));
    expect(s.windows[0].m).toBe(false);
    expect(tiledOn(s, 1)).toHaveLength(2);
    expect(anyOverlap(tiledOn(s, 1))).toBe(false);
  });
});

describe('drag and snap paths', () => {
  /*
   * These exist because making the reducer pure changed the signatures of
   * qb() and ghostFromPoint() to take the viewport, and two call sites inside
   * the reducer were left passing the old argument list. Nothing failed at
   * build time — they are plain function calls — so dragging a window and
   * snapping one to a quadrant both threw at the first use. Exercising every
   * branch that computes geometry is the cheap way to never repeat that.
   */
  it('moves a window to a point without throwing', () => {
    let s = open(boot(), 'a');
    const id = s.windows[0].id;
    s = reducer(s, actions.moveWindowTo(id, 300, 200));
    const w = s.windows[0];
    expect(w.floating).toBe(true);
    expect(Number.isFinite(w.b.x)).toBe(true);
    expect(Number.isFinite(w.b.y)).toBe(true);
  });

  it('leaves a moved window hanging off the screen, where it was put', () => {
    let s = open(boot(), 'a');
    const { id } = s.windows[0];
    s = run(s, actions.toggleFloating(id));
    const { w, h } = s.windows[0].b;
    s = reducer(s, actions.moveWindowTo(id, 1550, 900));
    expect(s.windows[0].b).toEqual({ x: 1550 - w / 2, y: 880, w, h });
    s = reducer(s, actions.moveWindowTo(id, 10, 900));
    expect(s.windows[0].b).toEqual({ x: 10 - w / 2, y: 880, w, h });
  });

  it('never lets a moved window leave altogether, or go under the taskbar', () => {
    let s = open(boot(), 'a');
    const { id } = s.windows[0];
    s = reducer(s, actions.moveWindowTo(id, 99999, 99999));
    expect(s.windows[0].b).toMatchObject({ x: 1600 - 32, y: 1000 - 32 });
    s = reducer(s, actions.moveWindowTo(id, -99999, -99999));
    expect(s.windows[0].b.x + s.windows[0].b.w).toBe(32);
    expect(s.windows[0].b.y).toBe(40);
  });

  it('snaps to each quadrant with real geometry', () => {
    for (const quad of [0, 1, 2, 3]) {
      let s = open(boot(), 'a');
      s = reducer(s, actions.snapWindowQuad(s.windows[0].id, quad));
      const { b } = s.windows[0];
      expect(Number.isFinite(b.w), `quad ${quad} width`).toBe(true);
      expect(b.w, `quad ${quad} width`).toBeGreaterThan(0);
      expect(b.h, `quad ${quad} height`).toBeGreaterThan(0);
      expect(b.x + b.w, `quad ${quad} right`).toBeLessThanOrEqual(1601);
    }
  });

  it('snaps to each half with real geometry', () => {
    for (const half of [SN.LEFT, SN.RIGHT, SN.TOP, SN.BOTTOM]) {
      let s = open(boot(), 'a');
      s = reducer(s, actions.snapWindow(s.windows[0].id, half));
      const w = s.windows[0];
      expect(w.floating, `${half} floats`).toBe(true);
      expect(w.sn, `${half} snap state`).toBe(half);
      expect(w.b.w, `${half} width`).toBeGreaterThan(0);
      expect(w.b.h, `${half} height`).toBeGreaterThan(0);
    }
  });

  it('every action type the shell dispatches survives a round trip', () => {
    // A crude but effective sweep: run each action against a live desktop and
    // assert the reducer neither throws nor produces a broken window.
    let s = openMany(boot(), ['a', 'b']);
    const id = s.windows[0].id;
    const sequence = [
      actions.focusWindow(id),
      actions.snapWindow(id, SN.LEFT),
      actions.moveWindowTo(id, 100, 100),
      actions.setWindowBounds(id, { x: 10, y: 50, w: 400, h: 300 }),
      actions.snapWindowQuad(id, 2),
      actions.toggleFloating(id),
      actions.resizeTile(id, 'right'),
      actions.moveWindowDirection(id, 'right'),
      actions.focusDirection('left'),
      actions.toggleMaximizeWindow(id),
      actions.toggleMaximizeWindow(id),
      actions.minimizeWindow(id),
      actions.restoreWindow(id),
      actions.moveWindowToWorkspace(id, 2),
      actions.switchWorkspace(1),
      actions.retileAll(),
      actions.setEnv({ viewport: { w: 1024, h: 768 }, gap: 12 }),
    ];
    for (const action of sequence) {
      s = reducer(s, action);
      for (const w of s.windows) {
        expect(Number.isFinite(w.b.x), `${action.type} x`).toBe(true);
        expect(Number.isFinite(w.b.y), `${action.type} y`).toBe(true);
        expect(w.b.w, `${action.type} width`).toBeGreaterThanOrEqual(0);
        expect(w.b.h, `${action.type} height`).toBeGreaterThanOrEqual(0);
      }
    }
    expect(s.windows).toHaveLength(2);
  });
});

describe('focus', () => {
  it('never leaves a hidden window focused', () => {
    let s = openMany(boot(), ['a', 'b']);
    s = reducer(s, actions.minimizeWindow(s.activeId));
    const active = s.windows.find((w) => w.id === s.activeId);
    expect(active.m).toBe(false);
  });

  it('closing the last window clears focus', () => {
    let s = open(boot(), 'a');
    s = reducer(s, actions.closeWindow(s.windows[0].id));
    expect(s.activeId).toBeNull();
  });
});

/* ---------- window-manager rules ---------- */

const run = (state, ...list) => list.reduce((s, a) => reducer(s, a), state);
const byApp = (s, appId) => s.windows.find((w) => w.appId === appId);
const resize = (s, w, h) => run(s, actions.setEnv({ viewport: { w, h }, gap: 8 }));
const child = (s, parentId, id = 'about') => run(s, {
  type: 'window/openChild', app: APP(id), parentId, title: id, id,
});

describe('stacking layers', () => {
  /** Tiles c and d, with a and b floated over them. */
  const twoFloaters = () => {
    let s = openMany(boot(), ['a', 'b', 'c', 'd']);
    s = run(s, actions.toggleFloating(s.windows[0].id), actions.toggleFloating(s.windows[1].id));
    return { s, id: Object.fromEntries(s.windows.map((w) => [w.appId, w.id])) };
  };
  const dropped = (s) => s.windows.filter((w) => w.behindTiles).map((w) => w.appId).sort();
  const front = (s) => [...s.windows].sort((x, y) => y.z - x.z)[0].appId;
  const above = (s, high, low) => expect(byApp(s, high).z).toBeGreaterThan(byApp(s, low).z);

  it('starts a floated window in front, without dropping the others', () => {
    const { s } = twoFloaters();
    expect(dropped(s)).toEqual([]);
    expect(front(s)).toBe('b');
    above(s, 'a', 'd');
  });

  it('drops the floating windows behind the tiles when a tile is focused', () => {
    let { s, id } = twoFloaters();
    s = run(s, actions.focusWindow(id.c));
    expect(dropped(s)).toEqual(['a', 'b']);
    above(s, 'd', 'b');
    above(s, 'c', 'b');
    // Their order among themselves is kept for when they come back.
    above(s, 'b', 'a');
  });

  it('leaves the order of the layers alone when only the focus moves', () => {
    let { s, id } = twoFloaters();
    s = run(s, actions.focusWindow(id.c, { keepLayers: true }));
    expect(s.activeId).toBe(id.c);
    expect(dropped(s)).toEqual([]);
    above(s, 'a', 'c');
  });

  it('does not let a passing pointer focus or raise a dropped window', () => {
    let { s, id } = twoFloaters();
    s = run(s, actions.focusWindow(id.c));
    expect(run(s, actions.focusWindow(id.a, { keepLayers: true }))).toBe(s);
  });

  it('brings back only the floating window that is asked for', () => {
    let { s, id } = twoFloaters();
    s = run(s, actions.focusWindow(id.c), actions.focusWindow(id.a));
    expect(dropped(s)).toEqual(['b']);
    expect(front(s)).toBe('a');
    // Moving between floating windows changes nothing between the layers.
    above(s, 'd', 'b');
  });

  it('brings them all back, keeping their order and taking the keyboard', () => {
    let { s, id } = twoFloaters();
    s = run(s, actions.focusWindow(id.c), actions.raiseFloating());
    expect(dropped(s)).toEqual([]);
    above(s, 'b', 'a');
    above(s, 'a', 'd');
    expect(s.activeId).toBe(id.b);
    expect(run(s, actions.raiseFloating())).toBe(s);
  });

  it('keeps an already floating focused window on top when the rest come back', () => {
    let { s, id } = twoFloaters();
    s = run(s, actions.focusWindow(id.c), actions.focusWindow(id.a), actions.raiseFloating());
    expect(s.activeId).toBe(id.a);
    expect(front(s)).toBe('a');
  });

  it('drops floating windows for a newly opened tile', () => {
    let { s } = twoFloaters();
    s = open(s, 'e');
    expect(dropped(s)).toEqual(['a', 'b']);
  });

  it('passes over dropped windows when the focus moves by direction', () => {
    let { s, id } = twoFloaters();
    s = run(s, actions.focusWindow(id.c));
    for (const direction of ['left', 'right', 'up', 'down', 'left', 'up']) {
      s = run(s, actions.focusDirection(direction));
      expect([id.c, id.d]).toContain(s.activeId);
    }
  });

  it('forgets a window was behind once there are no tiles to be behind', () => {
    let { s, id } = twoFloaters();
    s = run(s, actions.focusWindow(id.c), actions.minimizeWindow(id.c), actions.closeWindow(id.d));
    expect(dropped(s)).toEqual([]);
  });

  it('brings a hidden or re-sent floating window back in front', () => {
    let { s, id } = twoFloaters();
    s = run(s, actions.focusWindow(id.c), actions.minimizeWindow(id.a));
    expect(dropped(s)).toEqual(['b']);
    s = run(s, actions.restoreWindow(id.a));
    expect(front(s)).toBe('a');

    s = run(s, actions.moveWindowToWorkspace(id.b, 2, { follow: false }));
    expect(dropped(s)).toEqual([]);
  });

  it('keeps fullscreen windows above the floating ones it covered before', () => {
    let { s, id } = twoFloaters();
    s = run(s, actions.maximizeWindow(id.c));
    above(s, 'c', 'a');
    above(s, 'c', 'b');
    // A passing pointer does not lift it over a floating window raised since.
    s = run(s, actions.focusWindow(id.a), actions.focusWindow(id.c, { keepLayers: true }));
    above(s, 'a', 'c');
    s = run(s, actions.raiseFloating());
    above(s, 'b', 'c');
  });

  it('leaves fullscreen rather than hiding the focused tile beneath it', () => {
    let s = openMany(boot(), ['a', 'b']);
    const [a, b] = s.windows;
    s = run(s, actions.maximizeWindow(a.id));
    expect(s.activeId).toBe(a.id);
    s = run(s, actions.focusWindow(b.id));
    expect(byApp(s, 'a').sn).toBe(SN.NONE);
    expect(anyOverlap(tiledOn(s, 1))).toBe(false);
  });

  it('does the same for a newly opened window', () => {
    let s = run(open(boot(), 'a'), actions.openLauncher());
    s = run(s, actions.maximizeWindow(s.windows[0].id));
    s = open(s, 'b');
    expect(byApp(s, 'a').sn).toBe(SN.NONE);
    expect(anyOverlap(tiledOn(s, 1))).toBe(false);
  });

  it('lets a floating window sit on top of a fullscreen one', () => {
    let s = openMany(boot(), ['a', 'b']);
    const [a, b] = s.windows;
    s = run(s, actions.toggleFloating(b.id), actions.maximizeWindow(a.id), actions.focusWindow(b.id));
    expect(byApp(s, 'a').sn).toBe(SN.FULL);
    expect(byApp(s, 'b').z).toBeGreaterThan(byApp(s, 'a').z);
  });
});

describe('slots, hiding and following', () => {
  it('gives a window its own slot back after unmaximizing', () => {
    let s = openMany(boot(), ['a', 'b', 'c', 'd']);
    const before = s.windows.map((w) => w.b);
    const { id } = s.windows[1];
    s = run(s, actions.toggleMaximizeWindow(id), actions.toggleMaximizeWindow(id));
    expect(s.windows.map((w) => w.b)).toEqual(before);
  });

  it('opens the launcher when the last visible window is minimized or closed', () => {
    let s = openMany(boot(), ['a', 'b']);
    const [a, b] = s.windows;
    s = run(s, actions.minimizeWindow(a.id));
    expect(s.launcherOpen).toBe(false);
    expect(run(s, actions.minimizeWindow(b.id)).launcherOpen).toBe(true);
    expect(run(s, actions.closeWindow(b.id)).launcherOpen).toBe(true);
  });

  it('follows a restored window to its workspace', () => {
    let s = open(boot(), 'a');
    const { id } = s.windows[0];
    s = run(s, actions.moveWindowToWorkspace(id, 3), actions.switchWorkspace(1), actions.restoreWindow(id));
    expect(s.workspaces.current).toBe(3);
    expect(s.activeId).toBe(id);
    expect(s.launcherOpen).toBe(false);
  });

  it('unhides in the reverse of the order windows were hidden', () => {
    let s = openMany(boot(), ['a', 'b', 'c']);
    const [a, , c] = s.windows;
    s = run(s, actions.minimizeWindow(c.id), actions.minimizeWindow(a.id));
    expect(select.hiddenWindows(s).map((w) => w.id)).toEqual([c.id, a.id]);
    expect(select.hiddenWindows(s)).toBe(select.hiddenWindows(s));
    s = run(s, actions.restoreLastWindow());
    expect(s.activeId).toBe(a.id);
    s = run(s, actions.restoreLastWindow());
    expect(s.activeId).toBe(c.id);
    expect(s.minimizedOrder).toEqual([]);
  });

  it('takes child windows along with their parent', () => {
    let s = openMany(boot(), ['a', 'b']);
    const { id } = s.windows[0];
    s = child(s, id);
    s = run(s, actions.moveWindowToWorkspace(id, 2, { follow: false }));
    expect(byApp(s, 'about').ws).toBe(2);
    s = run(s, actions.switchWorkspace(2), actions.minimizeWindow(id));
    expect(byApp(s, 'about').m).toBe(true);
    expect(s.launcherOpen).toBe(true);
    expect(select.hiddenWindows(s).map((w) => w.appId)).toEqual(['a']);
    s = run(s, actions.restoreLastWindow());
    expect(byApp(s, 'about').m).toBe(false);
    expect(byApp(s, 'about').z).toBeGreaterThan(byApp(s, 'a').z);
    expect(run(s, actions.closeWindow(id)).windows.map((w) => w.appId)).toEqual(['b']);
  });

  it('keeps the slot when moved to the workspace it is already on', () => {
    const s = openMany(boot(), ['a', 'b']);
    expect(run(s, actions.moveWindowToWorkspace(s.windows[0].id, 1))).toBe(s);
  });
});

describe('viewport changes', () => {
  it('recomputes fullscreen and snapped bounds', () => {
    let s = openMany(boot(), ['a', 'b', 'c']);
    const [a, b, c] = s.windows;
    s = run(s, actions.snapWindow(a.id, SN.RIGHT), actions.snapWindowQuad(b.id, 3), actions.maximizeWindow(c.id));
    s = resize(s, 1000, 700);
    expect(byApp(s, 'c').b).toEqual({ x: 0, y: 40, w: 1000, h: 660 });
    expect(byApp(s, 'a').b).toEqual({ x: 500, y: 40, w: 500, h: 660 });
    expect(byApp(s, 'b').b).toEqual({ x: 506, y: 376, w: 494, h: 324 });
  });

  const floated = (bounds) => {
    const s = open(boot(), 'a');
    const { id } = s.windows[0];
    return run(s, actions.toggleFloating(id), actions.setWindowBounds(id, bounds));
  };

  it('keeps a window that was wholly on screen on it, shrinking it if it must', () => {
    const s = resize(floated({ x: 600, y: 260, w: 900, h: 700 }), 800, 600);
    expect(s.windows[0].b).toEqual({ x: 0, y: 40, w: 800, h: 560 });
  });

  it('leaves a window hung off an edge where it is', () => {
    const bounds = { x: -300, y: 700, w: 760, h: 500 };
    let s = floated(bounds);
    s = resize(s, 1500, 950);
    expect(s.windows[0].b).toEqual(bounds);
    s = resize(s, 1600, 1000);
    expect(s.windows[0].b).toEqual(bounds);
  });

  it('brings a hung window only near enough to be had when the screen leaves it behind', () => {
    const s = resize(floated({ x: 1400, y: 900, w: 900, h: 700 }), 800, 600);
    expect(s.windows[0].b).toEqual({ x: 768, y: 568, w: 900, h: 700 });
  });

  it('keeps a window hung off an edge there through a workspace switch and focus', () => {
    const bounds = { x: 1400, y: 900, w: 760, h: 500 };
    let s = floated(bounds);
    const { id } = s.windows[0];
    s = run(open(s, 'b'), actions.switchWorkspace(2), actions.switchWorkspace(1), actions.focusWindow(id));
    expect(byApp(s, 'a').b).toEqual(bounds);
  });

  it('puts a hung window back there after maximizing it', () => {
    const bounds = { x: 1400, y: 900, w: 760, h: 500 };
    let s = floated(bounds);
    const { id } = s.windows[0];
    s = run(s, actions.maximizeWindow(id), actions.unmaximizeWindow(id));
    expect(s.windows[0].b).toEqual(bounds);
  });

  it('does not pull a hung window in when it is resized from the keyboard', () => {
    let s = floated({ x: 1400, y: 900, w: 760, h: 500 });
    const { id } = s.windows[0];
    s = run(s, actions.resizeFloating(id, 'right'), actions.resizeFloating(id, 'down'));
    expect(s.windows[0].b).toEqual({ x: 1400, y: 900, w: 800, h: 540 });
  });

  it('forgets a half snap once the window is resized by hand', () => {
    let s = open(boot(), 'a');
    const { id } = s.windows[0];
    const bounds = { x: 10, y: 50, w: 400, h: 300 };
    s = run(s, actions.snapWindow(id, SN.LEFT), actions.setWindowBounds(id, bounds));
    expect(s.windows[0].sn).toBe(SN.NONE);
    expect(resize(s, 1200, 800).windows[0].b).toEqual(bounds);
  });
});

describe('center on screen', () => {
  const floated = (bounds) => {
    const s = open(boot(), 'a');
    const { id } = s.windows[0];
    return [run(s, actions.toggleFloating(id), actions.setWindowBounds(id, bounds)), id];
  };

  it('brings a window wholly on screen at its own size, in front and focused', () => {
    let [s, id] = floated({ x: -700, y: 960, w: 760, h: 500 });
    s = run(open(s, 'b'), actions.toggleLauncher(), actions.centerWindow(id));
    expect(byApp(s, 'a').b).toEqual({ x: 420, y: 270, w: 760, h: 500 });
    expect(s.activeId).toBe(id);
    expect(byApp(s, 'a').z).toBeGreaterThan(byApp(s, 'b').z);
    expect(byApp(s, 'a').behindTiles).toBeUndefined();
    expect(s.launcherOpen).toBe(false);
  });

  it('shrinks only a window larger than the screen', () => {
    let [s, id] = floated({ x: 500, y: 500, w: 2000, h: 700 });
    s = run(s, actions.centerWindow(id));
    expect(s.windows[0].b).toEqual({ x: 0, y: 170, w: 1600, h: 700 });
  });

  it('unhides a hidden window, and goes to its workspace', () => {
    let [s, id] = floated({ x: 1400, y: 900, w: 760, h: 500 });
    s = run(s, actions.minimizeWindow(id), actions.switchWorkspace(2), actions.centerWindow(id));
    expect(s.windows[0].m).toBe(false);
    expect(s.workspaces.current).toBe(1);
    expect(s.windows[0].b).toEqual({ x: 420, y: 270, w: 760, h: 500 });
  });

  it('ignores tiled and maximized windows', () => {
    const tiled = open(boot(), 'a');
    expect(run(tiled, actions.centerWindow(tiled.windows[0].id))).toBe(tiled);
    const [s, id] = floated({ x: 0, y: 40, w: 760, h: 500 });
    const full = run(s, actions.maximizeWindow(id));
    expect(run(full, actions.centerWindow(id))).toBe(full);
  });
});

describe('layout commands', () => {
  const tree = (s) => s.layouts[1];

  it('flips the split that owns a window, and rotates them all', () => {
    let s = openMany(boot(), ['a', 'b', 'c']);
    const dirs = [tree(s).dir, tree(s).b.dir];
    s = run(s, actions.toggleSplit(s.windows[2].id));
    expect([tree(s).dir, tree(s).b.dir]).toEqual([dirs[0], dirs[1] === 'v' ? 'h' : 'v']);
    const flipped = run(s, actions.rotateLayout());
    expect(tree(flipped).dir).not.toBe(tree(s).dir);
    expect(tree(flipped).b.dir).not.toBe(tree(s).b.dir);
    expect(anyOverlap(tiledOn(flipped, 1))).toBe(false);
  });

  it('honours the split preference once', () => {
    let s = run(open(boot(), 'a'), actions.setSplitPreference('h'));
    expect(select.splitPreference(s)).toBe('h');
    s = open(s, 'b');
    expect(tree(s).dir).toBe('h');
    expect(s.splitPreference).toBeNull();
  });

  it('resizes floating windows only, within limits', () => {
    let s = open(boot(), 'a');
    const { id } = s.windows[0];
    expect(run(s, actions.resizeFloating(id, 'right'))).toBe(s);
    s = run(s, actions.toggleFloating(id));
    const { w } = s.windows[0].b;
    s = run(s, actions.resizeFloating(id, 'right'));
    expect(s.windows[0].b.w).toBe(w + 40);
    for (let i = 0; i < 60; i += 1) s = run(s, actions.resizeFloating(id, 'left'), actions.resizeFloating(id, 'down'));
    expect(s.windows[0].b.w).toBe(200);
    expect(s.windows[0].b).toMatchObject({ y: 40, h: 960 });
  });

  it('exposes dividers that can be moved, and equalizes them', () => {
    let s = openMany(boot(), ['a', 'b', 'c']);
    const splits = select.tileSplits(s);
    expect(splits.map((x) => x.path)).toEqual(['', 'b']);
    expect(select.tileSplits(s)).toBe(splits);
    expect(splits[0].handle).toMatchObject({ w: 8, h: splits[0].area.h });

    s = run(s, actions.setSplitRatio(1, '', 0.99));
    expect(select.tileSplits(s)[0].ratio).toBe(0.85);
    expect(run(s, actions.setSplitRatio(1, 'aaa', 0.5))).toBe(s);

    s = run(s, actions.equalizeLayout());
    expect(tree(s).ratio).toBe(0.5);

    s = run(s, actions.maximizeWindow(s.activeId));
    expect(select.tileSplits(s)).toEqual([]);
  });
});
