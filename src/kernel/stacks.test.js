import { describe, it, expect } from 'vitest';
import { reducer, initialState } from './reducer.js';
import * as actions from './actions.js';
import * as select from './selectors.js';
import * as bsp from './layout/bsp.js';

/** Stacked window tiles: several windows sharing one slot of the tiling tree. */

const APP = (id) => ({ id, title: id, icon: {}, color: 'bg-slate-700' });

const boot = () => reducer(initialState, actions.setEnv({
  viewport: { w: 1600, h: 1000 }, gap: 8,
}));

/** A desktop with these apps open; `id(s, 'a')` finds a window by app. */
const openMany = (...apps) => apps.reduce((s, a) => reducer(s, actions.openWindow(APP(a))), boot());
const win = (s, app) => s.windows.find((w) => w.appId === app);
const id = (s, app) => win(s, app).id;
const run = (s, ...list) => list.reduce((acc, make) => reducer(acc, make(acc)), s);

const stack = (source, target) => (s) => actions.stackWindows(id(s, source), id(s, target));
const on = (creator, app, ...rest) => (s) => creator(id(s, app), ...rest);

/** The slots of a workspace as app names, the shown one marked: ['a*+b', 'c']. */
const slots = (s, ws = s.workspaces.current) => {
  const name = (wid) => s.windows.find((w) => w.id === wid).appId;
  return bsp.leaves(s.layouts[ws] || null).map((l) => (l.stack
    ? l.stack.map((m) => (m === l.id ? `${name(m)}*` : name(m))).join('+')
    : name(l.id)));
};
const active = (s) => s.windows.find((w) => w.id === s.activeId)?.appId;

describe('stacking', () => {
  it('puts both windows in the target slot, the dropped one showing', () => {
    let s = openMany('a', 'b', 'c');
    s = run(s, stack('a', 'b'));
    expect(slots(s)).toEqual(['b+a*', 'c']);
    expect(active(s)).toBe('a');
    expect(win(s, 'a').b).toEqual(win(s, 'b').b);
    expect(select.stacks(s)).toHaveLength(1);
  });

  it('gives the freed space back to the other panes', () => {
    const before = openMany('a', 'b');
    const s = run(before, stack('b', 'a'));
    expect(win(s, 'a').b.w).toBeGreaterThan(1500);
    expect(win(s, 'b').b).toEqual(win(s, 'a').b);
  });

  it('refuses floating, hidden, fullscreen and far-away windows', () => {
    const base = openMany('a', 'b', 'c');
    for (const prepare of [
      on(actions.toggleFloating, 'a'),
      on(actions.minimizeWindow, 'a'),
      on(actions.maximizeWindow, 'a'),
      on(actions.moveWindowToWorkspace, 'a', 2, { follow: false }),
    ]) {
      const s = run(base, prepare);
      expect(run(s, stack('a', 'b'))).toBe(s);
      expect(run(s, stack('b', 'a'))).toBe(s);
    }
    expect(run(base, stack('a', 'a'))).toBe(base);
  });

  it('keeps one window showing when a new one opens beside it', () => {
    let s = run(openMany('a', 'b'), stack('a', 'b'));
    s = reducer(s, actions.openWindow(APP('c')));
    expect(slots(s)).toEqual(['b+a*', 'c']);
  });
});

describe('cycling and focus', () => {
  const three = () => run(openMany('a', 'b', 'c', 'd'), stack('b', 'a'), stack('c', 'a'));

  it('cycles through the stack and wraps, either way', () => {
    let s = three();
    expect(slots(s)).toEqual(['a+b+c*', 'd']);
    s = run(s, on(actions.cycleStack, 'c'));
    expect(slots(s)).toEqual(['a*+b+c', 'd']);
    expect(active(s)).toBe('a');
    s = run(s, on(actions.cycleStack, 'a', -1));
    expect(slots(s)).toEqual(['a+b+c*', 'd']);
  });

  it('brings a buried window to the top when it is focused', () => {
    const s = run(three(), on(actions.focusWindow, 'b'));
    expect(slots(s)).toEqual(['a+b*+c', 'd']);
    expect(active(s)).toBe('b');
  });

  it('brings it up from another workspace too', () => {
    let s = run(three(), () => actions.switchWorkspace(2));
    s = run(s, on(actions.focusWindow, 'a'));
    expect(s.workspaces.current).toBe(1);
    expect(slots(s)).toEqual(['a*+b+c', 'd']);
  });

  it('treats the stack as one pane for directional focus', () => {
    let s = three();
    s = run(s, on(actions.focusWindow, 'd'), () => actions.focusDirection('left'));
    expect(active(s)).toBe('c');
    s = run(s, () => actions.focusDirection('right'));
    expect(active(s)).toBe('d');
    // Nothing is "behind" the shown window in any direction.
    s = run(s, () => actions.focusDirection('left'), () => actions.focusDirection('left'));
    expect(active(s)).toBe('c');
  });

  it('resizes and moves the stack as one pane', () => {
    let s = three();
    const width = win(s, 'a').b.w;
    s = run(s, on(actions.resizeTile, 'c', 'right'));
    expect(win(s, 'c').b.w).toBeGreaterThan(width);
    for (const app of ['a', 'b']) expect(win(s, app).b).toEqual(win(s, 'c').b);

    const left = win(s, 'c').b.x;
    s = run(s, on(actions.moveWindowDirection, 'c', 'right'));
    expect(slots(s)).toEqual(['d', 'a+b+c*']);
    expect(win(s, 'c').b.x).toBeGreaterThan(left);
    expect(win(s, 'a').b).toEqual(win(s, 'c').b);
  });
});

describe('leaving a stack', () => {
  const three = () => run(openMany('a', 'b', 'c', 'd'), stack('b', 'a'), stack('c', 'a'));

  it('closing the shown window focuses the next one in the slot', () => {
    const s = run(three(), on(actions.closeWindow, 'c'));
    expect(slots(s)).toEqual(['a*+b', 'd']);
    expect(active(s)).toBe('a');
  });

  it('closing a buried window changes nothing that is showing', () => {
    const s = run(three(), on(actions.closeWindow, 'a'));
    expect(slots(s)).toEqual(['b+c*', 'd']);
    expect(active(s)).toBe('c');
  });

  it('a stack of one is just a window', () => {
    const s = run(three(), on(actions.closeWindow, 'a'), on(actions.closeWindow, 'b'));
    expect(slots(s)).toEqual(['c', 'd']);
    expect(select.stacks(s)).toHaveLength(0);
  });

  it('unstacks the shown window into a slot of its own', () => {
    const s = run(three(), on(actions.unstackWindow, 'c'));
    expect(slots(s)).toEqual(['a*+b', 'c', 'd']);
    expect(active(s)).toBe('c');
    expect(win(s, 'c').b).not.toEqual(win(s, 'a').b);
  });

  it('floating takes a window out for good', () => {
    let s = run(three(), on(actions.toggleFloating, 'c'));
    expect(slots(s)).toEqual(['a*+b', 'd']);
    expect(active(s)).toBe('c');
    s = run(s, on(actions.toggleFloating, 'c'));
    expect(slots(s)).toEqual(['a*+b', 'd', 'c']);
  });

  it('moving to another workspace takes only that window', () => {
    const s = run(three(), on(actions.moveWindowToWorkspace, 'c', 2, { follow: false }));
    expect(slots(s, 1)).toEqual(['a*+b', 'd']);
    expect(slots(s, 2)).toEqual(['c']);
    expect(active(s)).toBe('a');
  });

  it('shrinking the workspace count moves a stack whole', () => {
    let s = run(openMany('a', 'b'), stack('b', 'a'));
    s = run(s, on(actions.moveWindowToWorkspace, 'b', 4));
    s = run(s, on(actions.moveWindowToWorkspace, 'a', 4), stack('b', 'a'));
    s = run(s, () => actions.setWorkspaceCount(2));
    expect(slots(s, 2)).toEqual(['a+b*']);
  });
});

describe('hiding and unhiding', () => {
  const three = () => run(openMany('a', 'b', 'c', 'd'), stack('b', 'a'), stack('c', 'a'));
  const unhide = () => actions.restoreLastWindow();

  it('returns a hidden window to its place in the stack', () => {
    let s = run(three(), on(actions.focusWindow, 'b'), on(actions.minimizeWindow, 'b'));
    expect(slots(s)).toEqual(['a+c*', 'd']);
    expect(active(s)).toBe('c');
    s = run(s, unhide);
    expect(slots(s)).toEqual(['a+b*+c', 'd']);
    expect(active(s)).toBe('b');
  });

  it('rebuilds a stack hidden one window at a time', () => {
    let s = run(three(),
      on(actions.minimizeWindow, 'a'), on(actions.minimizeWindow, 'b'), on(actions.minimizeWindow, 'c'));
    expect(slots(s)).toEqual(['d']);
    // Not last-hidden first: the order they come back in must not matter.
    s = run(s, on(actions.restoreWindow, 'b'), on(actions.restoreWindow, 'c'), on(actions.restoreWindow, 'a'));
    expect(slots(s).find((x) => x.includes('+'))).toBe('a*+b+c');
    expect(s.windows.some((w) => w.stackGroup)).toBe(false);
  });

  it('comes back to its stack when focused while hidden', () => {
    const s = run(three(), on(actions.minimizeWindow, 'a'), on(actions.focusWindow, 'a'));
    expect(slots(s)).toEqual(['a*+b+c', 'd']);
  });

  it('does not follow a window that was since moved out', () => {
    let s = run(three(), on(actions.minimizeWindow, 'a'), on(actions.unstackWindow, 'c'), unhide);
    expect(slots(s)).toEqual(['a*+b', 'c', 'd']);
  });
});

describe('fullscreen', () => {
  const two = () => run(openMany('a', 'b', 'c'), stack('b', 'a'));

  it('covers from a stack and returns to it', () => {
    let s = run(two(), on(actions.maximizeWindow, 'b'));
    expect(win(s, 'b').b.w).toBe(1600);
    s = run(s, on(actions.unmaximizeWindow, 'b'));
    expect(slots(s)).toEqual(['a+b*', 'c']);
    expect(win(s, 'b').b).toEqual(win(s, 'a').b);
  });

  it('leaves fullscreen when a stack mate is focused', () => {
    const s = run(two(), on(actions.maximizeWindow, 'b'), on(actions.focusWindow, 'a'));
    expect(win(s, 'b').sn).not.toBe('FULL');
    expect(slots(s)).toEqual(['a*+b', 'c']);
  });

  it('shows the window made fullscreen even if it was buried', () => {
    const s = run(two(), on(actions.maximizeWindow, 'a'));
    expect(slots(s)).toEqual(['a*+b', 'c']);
    expect(active(s)).toBe('a');
  });
});

describe('dragging a window out of a stack', () => {
  it('docking it beside another pane leaves the rest stacked', () => {
    let s = run(openMany('a', 'b', 'c'), stack('b', 'a'));
    s = run(s, (now) => actions.dockWindow(id(now, 'b'), id(now, 'c'), 'left'));
    expect(slots(s)).toEqual(['a', 'b', 'c']);
  });

  it('docking it beside its own stack splits that slot', () => {
    let s = run(openMany('a', 'b'), stack('b', 'a'));
    s = run(s, (now) => actions.dockWindow(id(now, 'b'), id(now, 'a'), 'right'));
    expect(slots(s)).toEqual(['a', 'b']);
  });
});
