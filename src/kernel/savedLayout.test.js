import { describe, it, expect } from 'vitest';
import { reducer, initialState } from './reducer.js';
import * as actions from './actions.js';
import * as bsp from './layout/bsp.js';
import { snapshotWorkspace } from './session.js';
import { openSnapshot, MAX_WORKSPACES } from './savedLayout.js';

/** Opening a saved layout on a desktop that may already be in use. */

const APP = (id) => ({ id, title: id, icon: {}, color: 'bg-slate-700' });
const APPS = ['terminal', 'browser', 'notes', 'files', 'settings', 'calculator'].map(APP);

const boot = () => reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 }));
const run = (state, ...list) => list.reduce((s, action) => reducer(s, action), state);
const open = (state, ...names) => names.reduce((s, n) => run(s, actions.openWindow(APP(n))), state);

const idOf = (state, name) => state.windows.find((w) => w.appId === name).id;
const winOf = (state, name) => state.windows.find((w) => w.appId === name);
const on = (state, ws) => state.windows.filter((w) => w.ws === ws).map((w) => w.appId).sort();
const save = (state, ws = state.workspaces.current) => JSON.parse(JSON.stringify(snapshotWorkspace(state, ws)));
const apply = (state, snapshot) => openSnapshot(state, snapshot, { apps: APPS });

/** A workspace's arrangement by app name, so that ids do not matter. */
function shape(state, ws = state.workspaces.current) {
  const name = (id) => state.windows.find((w) => w.id === id)?.appId;
  const tree = (node) => {
    if (!node) return null;
    if (node.type === 'leaf') return node.stack ? { show: name(node.id), stack: node.stack.map(name) } : name(node.id);
    return [node.dir, node.ratio, tree(node.a), tree(node.b)];
  };
  const view = state.focusViews[ws];
  return {
    tree: tree(state.layouts[ws]),
    view: view && {
      order: view.order.map(name),
      centre: tree(view.centre),
      sides: view.sides && Object.fromEntries(Object.entries(view.sides).map(([id, s]) => [name(id), s])),
    },
    windows: Object.fromEntries(state.windows.filter((w) => w.ws === ws)
      .map((w) => [w.appId, { b: w.b, floating: w.floating, sn: w.sn, m: w.m }])),
  };
}

/** Columns resized, two windows stacked, one floating, one hidden. */
function busy() {
  let s = open(boot(), 'terminal', 'notes', 'browser', 'files', 'calculator');
  s = run(s, actions.setSplitRatio(1, '', 0.3));
  s = run(s, actions.stackWindows(idOf(s, 'notes'), idOf(s, 'terminal')));
  s = run(s, actions.toggleFloating(idOf(s, 'calculator')));
  s = run(s, actions.moveWindowTo(idOf(s, 'calculator'), 900, 300));
  return run(s, actions.minimizeWindow(idOf(s, 'files')));
}

describe('opening a saved layout', () => {
  it('brings the whole arrangement back onto an empty workspace', () => {
    const before = busy();
    const result = apply(boot(), save(before));
    expect(result.workspace).toBe(1);
    expect(shape(result.state)).toEqual(shape(before));
    expect(result.state.launcherOpen).toBe(false);
    expect(result.opened).toHaveLength(5);
  });

  it('brings a focus view back, sides and all', () => {
    let s = open(boot(), 'terminal', 'notes', 'browser', 'calculator');
    s = run(s, actions.setFocusView(true));
    // One of the small tiles, not the one in the middle.
    const small = s.windows.find((w) => w.id !== s.focusViews[1].at).appId;
    s = run(s, actions.putOnSide(idOf(s, small), 'bottom'));
    expect(shape(s).view.sides[small]).toBe('bottom');
    const result = apply(boot(), save(s));
    expect(shape(result.state).view).toEqual(shape(s).view);
  });

  it('uses an empty workspace when the one on screen is taken, touching nothing', () => {
    const snapshot = save(open(boot(), 'terminal', 'notes'));
    const mine = open(boot(), 'browser', 'files');
    const result = apply(mine, snapshot);

    expect(result.workspace).toBe(2);
    expect(result.state.workspaces.current).toBe(2);
    expect(on(result.state, 2)).toEqual(['notes', 'terminal']);
    expect(shape(result.state, 1)).toEqual(shape(mine, 1));
    expect(result.moved).toEqual([]);
  });

  it('moves a single-instance app over, keeping its window', () => {
    const snapshot = save(open(boot(), 'settings', 'notes'));
    const mine = open(boot(), 'files', 'settings');
    const settings = idOf(mine, 'settings');
    const result = apply(mine, snapshot);

    expect(result.workspace).toBe(2);
    expect(result.moved.map((w) => w.appId)).toEqual(['settings']);
    expect(idOf(result.state, 'settings')).toBe(settings);
    expect(winOf(result.state, 'settings').ws).toBe(2);
    expect(result.state.windows.filter((w) => w.appId === 'settings')).toHaveLength(1);
    // Its old neighbour takes the room it left.
    expect(on(result.state, 1)).toEqual(['files']);
    expect(winOf(result.state, 'files').b.w).toBe(1400 - 16);
    expect(shape(result.state, 2)).toEqual(shape(open(boot(), 'settings', 'notes'), 1));
  });

  it('rearranges windows that are already there rather than opening more', () => {
    const saved = busy();
    const snapshot = save(saved);
    const mine = run(
      saved,
      actions.restoreWindow(idOf(saved, 'files')),
      actions.toggleFloating(idOf(saved, 'calculator')),
      actions.rotateLayout(),
    );
    const result = apply(mine, snapshot);

    expect(result.opened).toEqual([]);
    expect(result.workspace).toBe(1);
    expect(shape(result.state)).toEqual(shape(saved));
    expect(result.state.windows.map((w) => w.id).sort()).toEqual(mine.windows.map((w) => w.id).sort());

    // And again changes nothing.
    const again = apply(result.state, snapshot);
    expect(shape(again.state)).toEqual(shape(saved));
    expect(again.state.windows).toHaveLength(5);
  });

  it('goes back to the workspace that already holds it', () => {
    const snapshot = save(open(boot(), 'terminal', 'notes'));
    let s = apply(open(boot(), 'browser'), snapshot).state;
    s = run(s, actions.switchWorkspace(1));
    const result = apply(s, snapshot);
    expect(result.workspace).toBe(2);
    expect(result.state.windows).toHaveLength(3);
  });

  it('keeps an About box with the window it belongs to', () => {
    let s = open(boot(), 'files', 'settings');
    s = run(s, { type: 'window/openChild', app: APP('settings'), parentId: idOf(s, 'settings'), title: 'About Settings', id: 'about-1' });
    const result = apply(s, save(open(boot(), 'settings')));
    const child = result.state.windows.find((w) => w.id === 'about-1');
    expect(child.appId).toBe('settings');
    expect(child.ws).toBe(winOf(result.state, 'settings').ws);
    expect(result.moved.map((w) => w.appId)).toEqual(['settings']);
  });

  it('adds a workspace when all are in use, and says when there can be no more', () => {
    const snapshot = save(open(boot(), 'terminal'));
    let s = boot();
    for (let ws = 1; ws <= 5; ws += 1) s = open(run(s, actions.switchWorkspace(ws)), 'files', 'notes');
    const result = apply(s, snapshot);
    expect(result.workspace).toBe(6);
    expect(result.state.workspaces.count).toBe(6);
    expect(on(result.state, 6)).toEqual(['terminal']);

    s = run(s, actions.setWorkspaceCount(MAX_WORKSPACES));
    for (let ws = 6; ws <= MAX_WORKSPACES; ws += 1) s = open(run(s, actions.switchWorkspace(ws)), 'notes');
    expect(apply(s, snapshot)).toEqual({ error: 'full' });
  });

  it('refuses what it cannot read', () => {
    const s = open(boot(), 'files');
    for (const bad of [null, 'x', {}, { v: 99, windows: [] }, { v: 1, windows: [{ id: 'a', appId: 'gone' }] }]) {
      expect(apply(s, bad)).toEqual({ error: 'unreadable' });
    }
  });

  it('leaves out apps that no longer exist and keeps the rest', () => {
    const snapshot = save(open(boot(), 'terminal', 'notes'));
    snapshot.windows[0].appId = 'gone';
    const result = apply(boot(), snapshot);
    expect(on(result.state, 1)).toEqual(['notes']);
    expect(bsp.ids(result.state.layouts[1])).toHaveLength(1);
  });
});
