import { describe, it, expect } from 'vitest';
import { reducer, initialState } from './reducer.js';
import * as actions from './actions.js';
import * as select from './selectors.js';
import {
  snapshotDesktop, restoreDesktop, snapshotWorkspace, mergeWorkspace, loadInside,
} from './session.js';
import { openSnapshot } from './savedLayout.js';
import { pathTo, MAX_NEST } from './rooms.js';
import { SNAPSHOT_APP } from '../config/snapshotApp.js';
import { liftedPanes, dropAt, dropAction } from './dragPreview.js';

/** Snapshots placed on a desktop as tiles, and snapshots inside those. */

const APP = (id) => ({ id, title: id, icon: {}, color: 'bg-slate-700' });
const APPS = ['terminal', 'notes', 'files', 'chat', 'email', 'calendar'].map(APP);

const boot = () => reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 }));
const run = (state, ...list) => list.reduce((s, action) => reducer(s, action), state);
const open = (state, ...names) => names.reduce((s, n) => run(s, actions.openWindow(APP(n))), state);

const byId = (state, id) => state.windows.find((w) => w.id === id);
const on = (state, ws) => state.windows.filter((w) => w.ws === ws).map((w) => w.appId).sort();
const here = (state) => on(state, state.workspaces.current);
const copy = (value) => JSON.parse(JSON.stringify(value));

/** Put an empty snapshot on the desktop on screen; returns [state, id, room]. */
function add(state, name, options) {
  const action = actions.addSnapshot(SNAPSHOT_APP, name, options);
  return [run(state, action), action.id, action.room];
}

/** terminal + a snapshot "B" holding notes and a snapshot "C" holding files. */
function twoDeep() {
  let s = open(boot(), 'terminal');
  let b; let c; let roomB; let roomC;
  [s, b, roomB] = add(s, 'B');
  s = run(s, actions.enterSnapshot(b));
  s = open(s, 'notes');
  [s, c, roomC] = add(s, 'C');
  s = run(s, actions.enterSnapshot(c));
  s = open(s, 'files');
  s = run(s, actions.leaveSnapshot(1));
  return { s, b, c, roomB, roomC };
}

const restore = (saved) => restoreDesktop(copy(saved), { apps: APPS, viewport: { w: 1400, h: 900 } });

/** Names and nesting, so ids do not matter. */
const outline = (state, ws) => state.windows.filter((w) => w.ws === ws)
  .map((w) => (w.room ? { [w.t]: outline(state, w.room) } : w.appId))
  .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));

describe('a snapshot tile', () => {
  it('tiles beside the windows without overlapping them', () => {
    const [s, id] = add(open(boot(), 'terminal'), 'B');
    const [a, b] = s.windows.map((w) => w.b);
    expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
    expect(s.activeId).toBe(id);
    expect(s.launcherOpen).toBe(false);
  });

  it('is entered and left, its windows staying where they are', () => {
    let [s, id, room] = add(open(boot(), 'terminal'), 'B');
    s = run(s, actions.enterSnapshot(id));
    expect(s.workspaces.current).toBe(room);
    // Nothing in it yet, so the start screen offers something.
    expect(s.launcherOpen).toBe(true);
    s = open(s, 'notes');
    expect(select.visibleWindows(s).map((w) => w.appId)).toEqual(['notes']);
    expect(select.layerPath(s).map((t) => t.t)).toEqual(['B']);
    // The taskbar still marks the workspace you went in from.
    expect(select.workspaceOccupancy(s)[0].current).toBe(true);

    s = run(s, actions.leaveSnapshot());
    expect(s.workspaces.current).toBe(1);
    expect(s.activeId).toBe(id);
    expect(here(s)).toEqual(['snapshot', 'terminal']);
    expect(on(s, room)).toEqual(['notes']);
  });

  it('keeps keyboard moves to the desktop on screen', () => {
    const { s: start, b, roomB } = twoDeep();
    const s = run(start, actions.enterSnapshot(b));
    for (const direction of ['left', 'right', 'up', 'down']) {
      const next = run(s, actions.focusDirection(direction));
      expect(byId(next, next.activeId).ws).toBe(roomB);
    }
  });

  it('is not led out of by a pointer passing over something', () => {
    const { s: start, b, roomB } = twoDeep();
    const s = run(start, actions.enterSnapshot(b));
    const outside = s.windows.find((w) => w.appId === 'terminal').id;
    expect(run(s, actions.focusWindow(outside, { keepLayers: true })).workspaces.current).toBe(roomB);
    // Going to it on purpose does lead out.
    expect(run(s, actions.focusWindow(outside)).workspaces.current).toBe(1);
  });

  it('counts an app’s limit inside it apart from outside', () => {
    let [s, id] = add(open(boot(), 'chat'), 'B');
    s = run(s, actions.enterSnapshot(id));
    s = open(s, 'chat', 'chat');
    expect(here(s)).toEqual(['chat']);
    expect(s.windows.filter((w) => w.appId === 'chat')).toHaveLength(2);
  });

  it('goes up two levels at once, onto the tile gone in by', () => {
    const { s: start, b, c } = twoDeep();
    let s = run(start, actions.enterSnapshot(b), actions.enterSnapshot(c));
    expect(select.layerPath(s).map((t) => t.t)).toEqual(['B', 'C']);
    expect(run(s, actions.leaveSnapshot()).activeId).toBe(c);
    expect(run(s, actions.leaveSnapshot(1)).activeId).toBe(b);
    // Choosing the workspace in the taskbar does the same.
    s = run(s, actions.switchWorkspace(1));
    expect(s.workspaces.current).toBe(1);
    expect(s.activeId).toBe(b);
  });

  it('takes everything inside with it when closed', () => {
    const { s: start, b, roomB, roomC } = twoDeep();
    const s = run(start, actions.closeWindow(b));
    expect(s.windows.map((w) => w.appId)).toEqual(['terminal']);
    expect(Object.keys(s.layouts)).not.toContain(roomB);
    expect(Object.keys(s.layouts)).not.toContain(roomC);
  });

  it('leaves nobody stranded when closed from inside', () => {
    const { s: start, b, c, roomB } = twoDeep();
    const deep = run(start, actions.enterSnapshot(b), actions.enterSnapshot(c));
    expect(run(deep, actions.closeWindow(c)).workspaces.current).toBe(roomB);
    expect(run(deep, actions.closeWindow(b)).workspaces.current).toBe(1);
  });

  it('keeps its contents when there are fewer workspaces', () => {
    let s = run(boot(), actions.switchWorkspace(5));
    let id; let room;
    [s, id, room] = add(s, 'B');
    s = run(s, actions.enterSnapshot(id));
    s = open(s, 'notes');
    s = run(s, actions.setWorkspaceCount(2));
    expect(byId(s, id).ws).toBe(2);
    expect(s.workspaces.current).toBe(room);
    expect(on(s, room)).toEqual(['notes']);
    expect(s.layouts[room]).toBeTruthy();
  });
});

describe('where a snapshot may go', () => {
  it('never inside itself, directly or through another', () => {
    const { s, b, c, roomB, roomC } = twoDeep();
    for (const room of [roomB, roomC]) {
      expect(run(s, actions.moveWindowToWorkspace(b, room, { follow: false }))).toBe(s);
    }
    const inside = run(s, actions.enterSnapshot(b), actions.enterSnapshot(c));
    expect(run(inside, actions.moveWindowToWorkspace(c, roomC, { follow: false }))).toBe(inside);
  });

  it('never inside a copy of the same saved layout', () => {
    let [s, x, roomX] = add(boot(), 'X', { origin: 'layout-x' });
    s = run(s, actions.enterSnapshot(x));
    expect(add(s, 'X again', { origin: 'layout-x' })[0]).toBe(s);
    // Nor with one in between, nor moved in from outside.
    let y; let roomY;
    [s, y, roomY] = add(s, 'Y');
    expect(add(s, 'X', { origin: 'layout-x', workspace: roomY })[0]).toBe(s);
    let other;
    [s, other] = add(s, 'X elsewhere', { origin: 'layout-x', workspace: 2 });
    expect(run(s, actions.moveWindowToWorkspace(other, roomX, { follow: false }))).toBe(s);
    expect(run(s, actions.moveWindowToWorkspace(other, roomY, { follow: false }))).toBe(s);
    expect(y).toBeTruthy();
  });

  it(`goes ${MAX_NEST} deep and no further`, () => {
    let s = boot();
    for (let depth = 0; depth < MAX_NEST; depth += 1) {
      let id;
      [s, id] = add(s, `level ${depth}`);
      s = run(s, actions.enterSnapshot(id));
    }
    expect(pathTo(s.windows, s.workspaces.current)).toHaveLength(MAX_NEST);
    expect(add(s, 'too deep')[0]).toBe(s);
  });

  it('takes a window dragged in, unless it has all of that app it may', () => {
    let [s, id, room] = add(open(boot(), 'chat', 'terminal'), 'B');
    const chat = s.windows.find((w) => w.appId === 'chat').id;
    s = run(s, actions.moveWindowToWorkspace(chat, room, { follow: false }));
    expect(on(s, room)).toEqual(['chat']);
    expect(s.workspaces.current).toBe(1);
    expect(s.launcherOpen).toBe(false);
    expect(s.layouts[room]).toEqual({ type: 'leaf', id: chat });

    s = open(s, 'chat');
    const second = s.windows.find((w) => w.appId === 'chat' && w.ws === 1).id;
    expect(run(s, actions.moveWindowToWorkspace(second, room, { follow: false }))).toBe(s);
    expect(id).toBeTruthy();
  });

  it.each([
    ['left', (tile, t) => tile.b.x < t.b.x && tile.b.y === t.b.y],
    ['right', (tile, t) => tile.b.x > t.b.x && tile.b.y === t.b.y],
    ['top', (tile, t) => tile.b.y < t.b.y && tile.b.x === t.b.x],
    ['bottom', (tile, t) => tile.b.y > t.b.y && tile.b.x === t.b.x],
    ['center', (tile, t) => tile.b.x === t.b.x && tile.b.w === t.b.w && tile.b.y === t.b.y],
  ])('is placed %s of the window asked for', (side, holds) => {
    const start = open(boot(), 'terminal', 'notes');
    const target = start.windows[0].id;
    const [s, id] = add(start, 'B', { targetId: target, side });
    expect(holds(byId(s, id), byId(s, target))).toBe(true);
    expect(s.activeId).toBe(id);
  });
});

describe('kept across a reload', () => {
  it('comes back as it was, contents and all', () => {
    const { s } = twoDeep();
    const { state } = restore(snapshotDesktop(s));
    expect(outline(state, 1)).toEqual(['terminal', { B: ['notes', { C: ['files'] }] }]);
    expect(state.workspaces.current).toBe(1);
  });

  it('comes back inside the snapshot that was open', () => {
    const { s: start, b, c } = twoDeep();
    const deep = run(start, actions.enterSnapshot(b), actions.enterSnapshot(c));
    const { state } = restore(snapshotDesktop(deep));
    expect(pathTo(state.windows, state.workspaces.current).map((t) => t.t)).toEqual(['B', 'C']);
    expect(select.visibleWindows(state).map((w) => w.appId)).toEqual(['files']);
    expect(state.launcherOpen).toBe(false);
  });

  it('still reads a session saved before there were snapshots', () => {
    const s = open(boot(), 'terminal', 'notes');
    const saved = copy(snapshotDesktop(s));
    expect(saved.inside).toBeUndefined();
    expect(restore(saved).state.windows.map((w) => w.appId)).toEqual(['terminal', 'notes']);
  });

  it('drops what would put a snapshot inside itself, and keeps the rest', () => {
    let [s, x] = add(open(boot(), 'terminal'), 'X', { origin: 'layout-x' });
    s = run(s, actions.enterSnapshot(x));
    s = open(s, 'notes');
    const saved = copy(snapshotDesktop(s));
    const tile = saved.workspaces[1].windows.find((w) => w.appId === 'snapshot');
    tile.desktop.windows.push(copy(tile));
    const { state } = restore(saved);
    expect(outline(state, 1)).toEqual(['terminal', { X: ['notes'] }]);
  });

  it('survives data that makes no sense', () => {
    const { s: start, b, c } = twoDeep();
    const saved = copy(snapshotDesktop(run(start, actions.enterSnapshot(b), actions.enterSnapshot(c))));
    const tile = saved.workspaces[1].windows.find((w) => w.appId === 'snapshot');
    for (const desktop of [null, 'x', [], { windows: 'x', layout: 7 }, { windows: [null, {}, { id: 1 }] }]) {
      tile.desktop = desktop;
      const { state } = restore({ ...saved, inside: [tile.id, 'nowhere', 7] });
      expect(state.windows.map((w) => w.appId).sort()).toEqual(['snapshot', 'terminal']);
      expect(pathTo(state.windows, state.workspaces.current)).toHaveLength(1);
      // An empty snapshot shows the start screen, not a blank one.
      expect(state.launcherOpen).toBe(true);
    }
    expect(restore({ ...saved, inside: 'x' }).state.workspaces.current).toBe(1);
  });

  it('stops at the depth limit however deep the data goes', () => {
    let desktop = { windows: [], layout: null };
    for (let i = 0; i < MAX_NEST + 4; i += 1) {
      desktop = {
        windows: [{ id: `t${i}`, appId: 'snapshot', t: `${i}`, b: { x: 0, y: 48, w: 9, h: 9 }, desktop }],
        layout: { type: 'leaf', id: `t${i}` },
      };
    }
    const { state } = restore({ v: 1, count: 5, current: 1, workspaces: { 1: desktop } });
    expect(state.windows).toHaveLength(MAX_NEST);
  });
});

describe('saved layouts holding snapshots', () => {
  it('keep the nesting and open as new windows', () => {
    const { s } = twoDeep();
    const layout = copy(snapshotWorkspace(s, 1));
    const { state } = mergeWorkspace(boot(), layout, 3, { apps: APPS });
    expect(outline(state, 3)).toEqual(outline(s, 1));
  });

  it('keep what a snapshot already on screen holds when reopened', () => {
    const { s, b, roomB } = twoDeep();
    const layout = copy(snapshotWorkspace(s, 1));
    const before = run(s, actions.enterSnapshot(b), actions.openWindow(APP('email')), actions.leaveSnapshot());
    const { state, workspace } = openSnapshot(before, layout, { apps: APPS });
    expect(workspace).toBe(1);
    expect(byId(state, b).room).toBe(roomB);
    expect(on(state, roomB)).toEqual(['email', 'notes', 'snapshot']);
    expect(state.windows).toHaveLength(before.windows.length);
  });

  it('open into the empty snapshot you are inside', () => {
    let [s, id, room] = add(boot(), 'B');
    s = run(s, actions.enterSnapshot(id));
    const layout = copy(snapshotWorkspace(open(boot(), 'notes', 'files'), 1));
    const { state, workspace } = openSnapshot(s, layout, { apps: APPS });
    expect(workspace).toBe(room);
    expect(on(state, room)).toEqual(['files', 'notes']);
  });

  it('are placed as a tile with everything in them', () => {
    const { s: source } = twoDeep();
    const layout = copy(snapshotWorkspace(source, 1));
    const s = open(boot(), 'terminal');
    const contents = loadInside(s, layout, { apps: APPS, workspace: 1, origin: 'layout-a' });
    const action = actions.addSnapshot(SNAPSHOT_APP, 'A', { origin: 'layout-a', contents });
    const next = run(s, action);
    expect(outline(next, 1)).toEqual(['terminal', { A: outline(source, 1) }]);
    expect(next.layouts[action.room]).toBeTruthy();

    // A copy of it cannot then be put inside it.
    const inside = run(next, actions.enterSnapshot(action.id));
    const again = loadInside(inside, layout, { apps: APPS, workspace: action.room, origin: 'layout-a' });
    const refused = actions.addSnapshot(SNAPSHOT_APP, 'A', { origin: 'layout-a', contents: again });
    expect(run(inside, refused)).toBe(inside);
  });
});

describe('dragging a tile onto a snapshot', () => {
  const desk = () => {
    let state = reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 }));
    state = reducer(state, actions.openWindow(APP('terminal')));
    const win = state.activeId;
    const add = actions.addSnapshot(SNAPSHOT_APP, 'Box');
    state = reducer(state, add);
    return { state, win, box: add.id, room: add.room };
  };

  it('goes inside from the middle, and beside it from an edge', () => {
    const { state, win, box, room } = desk();
    const lifted = liftedPanes(state, win);
    const rect = lifted.shown.get(box);
    const middle = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
    const drop = dropAt(state, win, lifted, middle);
    expect(drop).toEqual({ targetId: box, zone: 'into', room });

    const after = reducer(state, dropAction(win, drop));
    expect(after.windows.find((w) => w.id === win).ws).toBe(room);
    expect(after.workspaces.current).toBe(1);

    expect(dropAt(state, win, lifted, { x: rect.x + 10, y: middle.y }).zone).toBe('left');
  });
});
