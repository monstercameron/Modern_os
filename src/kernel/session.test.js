import { describe, it, expect } from 'vitest';
import { reducer, initialState } from './reducer.js';
import * as actions from './actions.js';
import * as bsp from './layout/bsp.js';
import {
  snapshotDesktop, restoreDesktop, snapshotWorkspace, readWorkspace, mergeWorkspace,
} from './session.js';
import { APPS } from '../config/apps.js';
import { SN, TB } from '../utils/constants.js';

const LARGE = { w: 1920, h: 1080 };
const SMALL = { w: 800, h: 600 };

const run = (state, ...list) => list.reduce(reducer, state);
const app = (id) => APPS.find((a) => a.id === id);
const win = (state, appId) => state.windows.find((w) => w.appId === appId);
const id = (state, appId) => win(state, appId).id;

const open = (state, ...appIds) => appIds.reduce(
  (s, appId) => reducer(s, actions.openWindow(app(appId))), state,
);

/** Everything the window manager can do to a window, over two workspaces and a third. */
function busyDesktop() {
  let s = run(initialState, actions.setEnv({ viewport: LARGE, gap: 8 }));
  // Workspace 1: tiles with a moved divider, a stack, floaters, hidden and maximized.
  s = open(s, 'terminal', 'browser', 'notes', 'music', 'calculator', 'code', 'files');
  s = run(s, actions.setSplitRatio(1, '', 0.3));
  s = run(s, actions.stackWindows(id(s, 'music'), id(s, 'notes')));
  s = run(s, actions.toggleFloating(id(s, 'calculator')));
  s = run(s, actions.setWindowBounds(id(s, 'calculator'), { x: 1400, y: 700, w: 420, h: 330 }));
  s = run(s, actions.toggleFloating(id(s, 'code')));
  s = run(s, actions.snapWindow(id(s, 'code'), SN.RIGHT));
  s = run(s, actions.minimizeWindow(id(s, 'files')));
  s = run(s, actions.stackWindows(id(s, 'browser'), id(s, 'terminal')));
  s = run(s, actions.minimizeWindow(id(s, 'browser')));
  // A tile in front, so the floaters are behind.
  s = run(s, actions.focusWindow(id(s, 'terminal')));
  // Workspace 2: a focus view with a shared middle and chosen sides.
  s = run(s, actions.switchWorkspace(2));
  s = open(s, 'email', 'calendar', 'weather', 'clock', 'news');
  s = run(s, actions.setFocusView(true));
  s = run(s, actions.placeInFocus(id(s, 'email'), id(s, 'news'), 'left'));
  s = run(s, actions.putOnSide(id(s, 'weather'), 'top'));
  s = run(s, actions.putOnSide(id(s, 'clock'), 'left'));
  // Workspace 3: a maximized window and a focus view that was left.
  s = run(s, actions.switchWorkspace(3));
  s = open(s, 'maps', 'drawing');
  s = run(s, actions.setFocusView(true), actions.setFocusView(false));
  s = run(s, actions.maximizeWindow(id(s, 'maps')));
  s = run(s, actions.switchWorkspace(2), actions.setPref('focusFollowsMouse', false));
  return s;
}

const saved = (state) => JSON.parse(JSON.stringify(snapshotDesktop(state)));
const restore = (data, viewport = LARGE) => restoreDesktop(data, { apps: APPS, viewport })?.state;

/** A window without what a reload is meant to leave behind. */
const plain = ({ icon, tilePosition, init, instanceCount, ...w }) => w;
const windowsOf = (state) => Object.fromEntries(state.windows.map((w) => [w.id, plain(w)]));
const reachable = (w, view) => w.b.x + w.b.w >= 32 && w.b.x <= view.w - 32
  && w.b.y >= TB && w.b.y <= view.h - 32;

describe('saving and restoring a desktop', () => {
  it('brings a busy desktop back exactly', () => {
    const before = busyDesktop();
    // What the test means to cover really is in there.
    expect(bsp.leaves(before.layouts[1]).some((l) => l.stack)).toBe(true);
    expect(before.windows.some((w) => w.behindTiles)).toBe(true);
    expect(before.windows.some((w) => w.stackGroup)).toBe(true);
    expect(before.focusViews[2].centre.type).toBe('split');
    expect(before.focusViews[2].sides).toBeTruthy();
    expect(before.focusMemory[3]).toBeTruthy();

    const after = restore(saved(before));
    expect(windowsOf(after)).toEqual(windowsOf(before));
    expect(after.layouts[1]).toEqual(before.layouts[1]);
    expect(after.layouts[2]).toEqual(before.layouts[2]);
    expect(after.layouts[3]).toEqual(before.layouts[3]);
    expect(after.focusViews).toEqual(before.focusViews);
    expect(after.focusMemory).toEqual(before.focusMemory);
    expect([...after.minimizedOrder].sort()).toEqual([...before.minimizedOrder].sort());
    expect(after.activeId).toBe(before.activeId);
    expect(after.workspaces).toEqual(before.workspaces);
    expect(after.launcherOpen).toBe(false);
    expect(after.prefs).toEqual(before.prefs);
  });

  it('keeps working afterwards: a hidden window rejoins its stack, a view is re-entered', () => {
    const before = busyDesktop();
    let s = restore(saved(before));
    s = run(s, actions.restoreWindow(id(s, 'browser')));
    const slot = bsp.find(s.layouts[1], id(s, 'browser'));
    expect(slot.stack).toContain(id(s, 'terminal'));
    s = run(s, actions.switchWorkspace(3), actions.setFocusView(true));
    expect(s.focusViews[3].order).toHaveLength(2);
  });

  it('remembers that the start screen was up', () => {
    const before = run(busyDesktop(), actions.openLauncher());
    expect(restore(saved(before)).launcherOpen).toBe(true);
  });

  it('drops a parent link to a window that did not come back, keeping the child', () => {
    let s = open(initialState, 'terminal');
    s = run(s, { type: 'window/openChild', app: app('about'), parentId: id(s, 'terminal'), title: 'About Terminal', init: { appTitle: 'Terminal' } });
    const data = saved(s);
    const child = restore(data).windows.find((w) => w.appId === 'about');
    expect(child).toMatchObject({ parentId: id(s, 'terminal'), t: 'About Terminal', init: { appTitle: 'Terminal' } });
    data.workspaces[1].windows = data.workspaces[1].windows.filter((w) => w.appId === 'about');
    expect(restore(data).windows).toHaveLength(1);
    expect(restore(data).windows[0].parentId).toBeUndefined();
  });
});

describe('a smaller screen', () => {
  const after = restore(saved(busyDesktop()), SMALL);

  it('keeps every floating window within reach', () => {
    const floating = after.windows.filter((w) => w.floating);
    expect(floating.length).toBeGreaterThan(0);
    for (const w of floating) expect(reachable(w, SMALL), `${w.appId} ${JSON.stringify(w.b)}`).toBe(true);
    for (const w of floating) if (w.prevB) expect(reachable({ b: w.prevB }, SMALL)).toBe(true);
  });

  it('lays tiles, maximized and snapped windows out for it', () => {
    for (const w of after.windows.filter((x) => !x.floating && !x.m)) {
      expect(w.b.x + w.b.w, w.appId).toBeLessThanOrEqual(SMALL.w);
      expect(w.b.y + w.b.h, w.appId).toBeLessThanOrEqual(SMALL.h);
    }
    expect(win(after, 'maps').b).toEqual({ x: 0, y: TB, w: SMALL.w, h: SMALL.h - TB });
    expect(win(after, 'code').b).toEqual({ x: SMALL.w / 2, y: TB, w: SMALL.w / 2, h: SMALL.h - TB });
    expect(after.env.viewport).toEqual(SMALL);
  });

  it('pulls back a floating window saved far off any screen', () => {
    const data = saved(busyDesktop());
    const w = data.workspaces[1].windows.find((x) => x.appId === 'calculator');
    w.b = { x: 90000, y: -90000, w: 1, h: 1 };
    const back = win(restore(data, SMALL), 'calculator');
    expect(reachable(back, SMALL)).toBe(true);
    expect(back.b.w).toBeGreaterThanOrEqual(160);
  });
});

describe('bad saved data', () => {
  it.each([
    ['nothing', null],
    ['a string', 'hello'],
    ['an array', []],
    ['another version', { v: 99, workspaces: {} }],
    ['no workspaces', { v: 1 }],
  ])('is ignored when it is %s', (_, data) => {
    expect(restoreDesktop(data, { apps: APPS, viewport: LARGE })).toBeNull();
  });

  it('never leaves a blank screen when nothing survives', () => {
    const state = restore({ v: 1, launcherOpen: false, current: 2, workspaces: { 2: { windows: [null, 4, {}] } } });
    expect(state.windows).toEqual([]);
    expect(state.activeId).toBeNull();
    expect(state.launcherOpen).toBe(true);
  });

  it('drops an app that no longer exists and closes up its space', () => {
    const data = saved(busyDesktop());
    data.workspaces[2].windows.find((w) => w.appId === 'news').appId = 'gone';
    const state = restore(data);
    expect(state.windows.map((w) => w.appId)).not.toContain('gone');
    expect(state.windows.filter((w) => w.ws === 2)).toHaveLength(4);
    expect(bsp.ids(state.layouts[2])).toHaveLength(4);
    expect(state.focusViews[2].order).toHaveLength(4);
    expect(bsp.ids(state.focusViews[2].centre).every((x) => bsp.has(state.layouts[2], x))).toBe(true);
  });

  it('keeps the windows when the tree, views and fields are nonsense', () => {
    const data = saved(busyDesktop());
    data.count = 'many';
    data.current = 400;
    data.activeId = 12;
    data.splitPreference = 'sideways';
    data.prefs = { focusFollowsMouse: 'yes', hacked: true };
    data.viewport = { w: -1 };
    data.workspaces[1].layout = { type: 'split', a: { type: 'leaf', id: 'nobody' }, b: 7 };
    data.workspaces[2].focusView = { centre: { type: 'leaf' }, order: 'x' };
    data.workspaces[2].focusMemory = 5;
    data.workspaces[3].hidden = { no: 1 };
    const [first, ...rest] = data.workspaces[3].windows;
    data.workspaces[3].windows = [{ ...first, sn: 'WAT', z: 'top', t: 5, init: 'x', prevB: { x: 'a' } }, ...rest];

    const state = restore(data);
    expect(state.windows).toHaveLength(14);
    expect(state.workspaces.count).toBe(5);
    expect(state.focusViews[2]).toBeUndefined();
    expect(state.prefs).toEqual({ focusFollowsMouse: true });
    expect(state.splitPreference).toBeNull();
    const tiled = state.windows.filter((w) => w.ws === 1 && !w.floating && !w.m);
    expect(bsp.ids(state.layouts[1]).sort()).toEqual(tiled.map((w) => w.id).sort());
    for (const w of state.windows) {
      expect(Object.values(w.b).every(Number.isFinite)).toBe(true);
      expect(w.z).toBeGreaterThanOrEqual(1000);
    }
  });

  it('drops only the window whose rectangle is unusable, and repeats of an id', () => {
    const data = saved(busyDesktop());
    const list = data.workspaces[2].windows;
    list[0] = { ...list[0], b: { x: 0, y: null, w: 10, h: 10 } };
    list.push({ ...list[1] });
    expect(restore(data).windows.filter((w) => w.ws === 2)).toHaveLength(4);
  });

  it('holds to one window of a single-instance app, and to a sane number in all', () => {
    const one = saved(open(initialState, 'settings', 'terminal'));
    const list = one.workspaces[1].windows;
    one.workspaces[1].windows = Array.from({ length: 500 }, (_, i) => ({ ...list[i % 2], id: `w${i}` }));
    const state = restore(one);
    expect(state.windows.filter((w) => w.appId === 'settings')).toHaveLength(1);
    expect(state.windows.length).toBeLessThanOrEqual(120);
  });

  it('survives a tree nested absurdly deep', () => {
    const data = saved(open(initialState, 'terminal', 'browser'));
    let tree = data.workspaces[1].layout;
    for (let i = 0; i < 5000; i += 1) tree = { type: 'split', dir: 'v', ratio: 0.5, a: tree, b: null };
    data.workspaces[1].layout = tree;
    expect(bsp.ids(restore(data).layouts[1])).toHaveLength(2);
  });
});

describe('one workspace on its own', () => {
  const shape = (state, ws) => JSON.parse(JSON.stringify(state.layouts[ws], (key, value) => (
    key === 'id' ? state.windows.find((w) => w.id === value)?.appId
      : key === 'stack' ? value.map((x) => state.windows.find((w) => w.id === x).appId)
        : value
  )));
  const capture = (state, ws) => JSON.parse(JSON.stringify(snapshotWorkspace(state, ws)));
  const merge = (state, snapshot, ws, options) => mergeWorkspace(state, snapshot, ws, { apps: APPS, ...options });
  const without = (state, ws) => state.windows.filter((w) => w.ws === ws)
    .reduce((s, w) => reducer(s, actions.closeWindow(w.id)), state);

  it('opens onto an empty workspace as it was, under new ids', () => {
    const before = busyDesktop();
    const clear = without(before, 2);
    const { state, ids, skipped } = merge(clear, capture(before, 2), 4);
    expect(skipped).toEqual([]);
    expect(ids.size).toBe(5);
    expect([...ids.values()].some((x) => before.windows.some((w) => w.id === x))).toBe(false);
    expect(state.workspaces.current).toBe(4);
    expect(state.windows).toHaveLength(clear.windows.length + 5);
    expect(shape(state, 4)).toEqual(shape(before, 2));
    expect(state.focusViews[4].order).toEqual(before.focusViews[2].order.map((x) => ids.get(x)));
    expect(state.focusViews[4].sides).toBeTruthy();
  });

  it('keeps stacks, floating places and hidden windows', () => {
    const before = busyDesktop();
    const { state } = merge(without(before, 1), capture(before, 1), 1);
    expect(shape(state, 1)).toEqual(shape(before, 1));
    expect(win(state, 'calculator').b).toEqual(win(before, 'calculator').b);
    expect(state.windows.filter((w) => w.m).map((w) => w.appId).sort()).toEqual(['browser', 'files']);
  });

  it('shares an occupied workspace, or replaces it', () => {
    const before = busyDesktop();
    const snapshot = capture(before, 2);
    const clear = without(before, 2);
    const shared = merge(clear, snapshot, 3).state;
    expect(shared.windows.filter((w) => w.ws === 3)).toHaveLength(7);
    expect(shared.layouts[3].type).toBe('split');

    const replaced = merge(clear, snapshot, 3, { replace: true }).state;
    expect(replaced.windows.filter((w) => w.ws === 3)).toHaveLength(5);
    expect(replaced.windows.some((w) => w.appId === 'maps')).toBe(false);
  });

  it('leaves out an app that cannot have another window', () => {
    const before = open(initialState, 'settings', 'terminal');
    const { state, skipped } = merge(before, capture(before, 1), 2);
    expect(skipped).toEqual(['settings']);
    expect(state.windows.filter((w) => w.ws === 2).map((w) => w.appId)).toEqual(['terminal']);
  });

  it('can be read without being opened, and refuses what it cannot read', () => {
    const before = busyDesktop();
    const read = readWorkspace(capture(before, 1), { apps: APPS, viewport: SMALL });
    expect(read.windows).toHaveLength(7);
    expect(read.viewport).toEqual(SMALL);
    // A hidden tile gets its place when it is shown again; the rest are fitted now.
    for (const w of read.windows.filter((x) => !x.m)) expect(w.b.x, w.appId).toBeLessThanOrEqual(SMALL.w);
    for (const bad of [null, {}, { v: 9 }, { v: 1, windows: 'no' }]) {
      expect(readWorkspace(bad, { apps: APPS })).toBeNull();
      expect(merge(before, bad, 2).state).toBe(before);
    }
  });
});
