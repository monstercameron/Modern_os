import { describe, it, expect } from 'vitest';
import { reducer, initialState } from './reducer.js';
import * as actions from './actions.js';
import * as select from './selectors.js';
import * as bsp from './layout/bsp.js';
import { ring, LABEL_H } from './layout/ring.js';

/** Focus view: one tile in the middle, the rest round it, the tree untouched. */

const APP = (id) => ({ id, title: id, icon: {}, color: 'bg-slate-700' });

const boot = (w = 1600, h = 1000) => reducer(initialState, actions.setEnv({
  viewport: { w, h }, gap: 8,
}));

const run = (state, ...list) => list.reduce((s, action) => reducer(s, action), state);
const openMany = (state, names) => names.reduce((s, n) => run(s, actions.openWindow(APP(n))), state);

const idOf = (state, name) => state.windows.find((w) => w.appId === name).id;
const nameOf = (state, id) => state.windows.find((w) => w.id === id)?.appId;
const order = (state, ws = state.workspaces.current) => state.focusViews[ws]?.order.map((id) => nameOf(state, id));
const focus = (state, name) => run(state, actions.focusWindow(idOf(state, name)));
const bounds = (state) => Object.fromEntries(state.windows.map((w) => [w.appId, w.b]));

/** Windows a, b, c..., the last opened focused, with the view on. */
const viewing = (...names) => run(openMany(boot(), names), actions.setFocusView(true));

describe('the ring around the middle', () => {
  const SCREENS = [[1920, 1040], [1280, 760], [900, 400], [390, 800], [800, 1200], [3840, 2100], [640, 480]];
  const COUNTS = [0, 1, 2, 3, 4, 5, 7, 8, 11, 15, 24, 40];

  const inside = (r, area) => r.x >= area.x - 1 && r.y >= area.y - 1
    && r.x + r.w <= area.x + area.w + 1 && r.y + r.h <= area.y + area.h + 1;
  const overlap = (a, b) => a.x + a.w > b.x + 1 && b.x + b.w > a.x + 1
    && a.y + a.h > b.y + 1 && b.y + b.h > a.y + 1;

  for (const [w, h] of SCREENS) {
    it(`keeps every slot on screen and clear of the others at ${w}x${h}`, () => {
      const area = { x: 0, y: 40, w, h };
      for (const count of COUNTS) {
        const { centre, slots } = ring(area, 8, count);
        const where = `${w}x${h}, ${count}`;
        expect(slots, where).toHaveLength(count);
        // Each miniature takes its name strip with it.
        const all = [centre, ...slots.map((s) => ({ ...s, h: s.h + LABEL_H }))];
        all.forEach((r, i) => {
          expect(inside(r, area), `${where}: slot ${i} off screen`).toBe(true);
          expect(r.w > 0 && r.h > 0, `${where}: slot ${i} empty`).toBe(true);
          all.slice(i + 1).forEach((other) => expect(overlap(r, other), `${where}: overlap`).toBe(false));
        });
        // The middle stays the large one.
        for (const slot of slots) {
          expect(slot.w * slot.h, where).toBeLessThan(centre.w * centre.h);
        }
      }
    });
  }

  it('gives one window the whole area', () => {
    expect(ring({ x: 0, y: 40, w: 1000, h: 600 }, 8, 0).centre).toEqual({ x: 8, y: 48, w: 984, h: 584 });
  });

  it('surrounds the middle once two columns would make the miniatures small', () => {
    const { centre, slots } = ring({ x: 0, y: 40, w: 1600, h: 960 }, 8, 8);
    expect(slots.some((s) => s.y + s.h <= centre.y)).toBe(true);
    expect(slots.some((s) => s.y >= centre.y + centre.h)).toBe(true);
    expect(slots.some((s) => s.x + s.w <= centre.x)).toBe(true);
    expect(slots.some((s) => s.x >= centre.x + centre.w)).toBe(true);
  });

  it('keeps a few others in two columns, the middle the full height', () => {
    const { centre, slots } = ring({ x: 0, y: 40, w: 1600, h: 960 }, 8, 4);
    expect(centre.h).toBe(960 - 16);
    for (const s of slots) expect(s.x + s.w <= centre.x || s.x >= centre.x + centre.w).toBe(true);
  });

  it('reaches into all four corners when there are many', () => {
    const area = { x: 0, y: 40, w: 1440, h: 860 };
    const { slots } = ring(area, 8, 14);
    const at = (x, y) => slots.some((s) => Math.abs(s.x - x(s)) <= 1 && Math.abs(s.y - y(s)) <= 1);
    const left = () => area.x + 8;
    const right = (s) => area.x + area.w - 8 - s.w;
    const top = () => area.y + 8;
    const bottom = (s) => area.y + area.h - 8 - s.h - LABEL_H;
    for (const [x, y] of [[left, top], [right, top], [left, bottom], [right, bottom]]) {
      expect(at(x, y)).toBe(true);
    }
    // Far bigger than a quarter of the middle, which left the ring half empty.
    expect(slots[0].w).toBeGreaterThanOrEqual(260);
  });

  it('uses only the sides on a short screen, and only top and bottom on a narrow one', () => {
    const short = ring({ x: 0, y: 40, w: 1200, h: 360 }, 8, 6);
    for (const s of short.slots) {
      expect(s.x + s.w <= short.centre.x || s.x >= short.centre.x + short.centre.w).toBe(true);
    }
    const narrow = ring({ x: 0, y: 40, w: 390, h: 760 }, 8, 6);
    for (const s of narrow.slots) {
      expect(s.y + s.h <= narrow.centre.y || s.y >= narrow.centre.y + narrow.centre.h).toBe(true);
    }
  });
});

describe('turning the view on and off', () => {
  it('puts the focused window in the middle and leaves the layout alone', () => {
    const tiled = focus(openMany(boot(), ['a', 'b', 'c']), 'b');
    const on = run(tiled, actions.toggleFocusView());
    expect(select.focusViewOn(on)).toBe(true);
    expect(order(on)[0]).toBe('b');
    expect([...order(on)].sort()).toEqual(['a', 'b', 'c']);
    expect(on.layouts).toBe(tiled.layouts);
    expect(bounds(on)).toEqual(bounds(tiled));
    expect(on.activeId).toBe(tiled.activeId);
  });

  it('returns every tile to its place, with the last focused one focused', () => {
    const tiled = openMany(boot(), ['a', 'b', 'c', 'd']);
    let s = run(tiled, actions.toggleFocusView());
    s = focus(focus(s, 'a'), 'c');
    s = run(s, actions.toggleFocusView());
    expect(select.focusViewOn(s)).toBe(false);
    expect(bounds(s)).toEqual(bounds(tiled));
    expect(nameOf(s, s.activeId)).toBe('c');
  });

  it('does nothing without a tiled window', () => {
    const none = boot();
    expect(run(none, actions.toggleFocusView())).toBe(none);
    let floating = openMany(boot(), ['a']);
    floating = run(floating, actions.toggleFloating(floating.activeId));
    expect(run(floating, actions.toggleFocusView())).toBe(floating);
    expect(run(floating, actions.setFocusView(false))).toBe(floating);
  });

  it('gives a tile the focus when a floating window had it', () => {
    let s = openMany(boot(), ['a', 'b', 'c']);
    s = run(s, actions.toggleFloating(idOf(s, 'c')), actions.toggleFocusView());
    expect(order(s)).toHaveLength(2);
    expect(nameOf(s, s.activeId)).toBe(order(s)[0]);
    // The floating window stays floating, out of the ring.
    expect(order(s)).not.toContain('c');
  });

  it('belongs to one workspace', () => {
    let s = viewing('a', 'b');
    s = openMany(run(s, actions.switchWorkspace(2)), ['c', 'd']);
    expect(select.focusViewOn(s)).toBe(false);
    s = run(s, actions.switchWorkspace(1));
    expect(select.focusViewOn(s)).toBe(true);
    expect([...order(s)].sort()).toEqual(['a', 'b']);
  });

  it('is drawn without the dividers, which come back on leaving', () => {
    const s = viewing('a', 'b');
    expect(select.tileSplits(s)).toHaveLength(0);
    expect(select.tileSplits(run(s, actions.toggleFocusView()))).toHaveLength(1);
  });
});

describe('trading places', () => {
  it('swaps the focused miniature with the middle and moves nothing else', () => {
    const s = viewing('a', 'b', 'c', 'd');
    const before = order(s);
    const chosen = before[2];
    const after = order(focus(s, chosen));
    expect(after).toEqual([chosen, before[1], before[0], before[3]]);
  });

  it('lays a small tile out in its own shape, with the room the middle has', () => {
    const s = viewing('a', 'b', 'c');
    const places = [...select.focusPlaces(s).values()];
    expect(places).toHaveLength(3);
    expect(places.filter((p) => p.index === 0)).toHaveLength(1);
    const middle = places.find((p) => p.index === 0).box;
    for (const { box, slot } of places.filter((p) => p.index)) {
      // Shown by scaling alone: the same proportions as the tile it fills.
      expect(box.w / box.h).toBeCloseTo(slot.w / slot.h, 2);
      expect((box.w * box.h) / (middle.w * middle.h)).toBeCloseTo(1, 2);
    }
    expect(select.focusPlaces(s)).toBe(select.focusPlaces(s));
  });

  it('brings the window a direction points at to the middle', () => {
    const s = viewing('a', 'b', 'c');
    const places = select.focusPlaces(s);
    const [, one, two] = order(s);
    const leftmost = places.get(idOf(s, one)).slot.x < places.get(idOf(s, two)).slot.x ? one : two;
    const next = run(s, actions.focusDirection('left'));
    expect(order(next)[0]).toBe(leftmost);
    expect(nameOf(next, next.activeId)).toBe(leftmost);
  });

  it('refuses changes to the layout that could not be seen', () => {
    const s = viewing('a', 'b', 'c');
    for (const action of [
      actions.moveWindowDirection(s.activeId, 'left'),
      actions.resizeTile(s.activeId, 'left'),
      actions.toggleSplit(s.activeId),
      actions.rotateLayout(),
      actions.equalizeLayout(),
      actions.setSplitRatio(1, '', 0.2),
      actions.dockWindow(s.activeId, idOf(s, 'a'), 'left'),
    ]) {
      expect(run(s, action), action.type).toBe(s);
    }
  });
});

describe('windows coming and going', () => {
  it('puts a new window in the middle and the old one at the end of the ring', () => {
    const s = viewing('a', 'b', 'c');
    const before = order(s);
    const after = order(openMany(s, ['d']));
    expect(after).toEqual(['d', before[1], before[2], before[0]]);
  });

  it('closes up behind a miniature that is closed', () => {
    const s = viewing('a', 'b', 'c', 'd');
    const before = order(s);
    const after = run(s, actions.closeWindow(idOf(s, before[2])));
    expect(order(after)).toEqual([before[0], before[1], before[3]]);
  });

  it('brings the window last used to the middle when the middle one closes', () => {
    let s = viewing('a', 'b', 'c', 'd');
    s = focus(focus(s, 'a'), 'c');
    const before = order(s);
    s = run(s, actions.closeWindow(s.activeId));
    expect(nameOf(s, s.activeId)).toBe('a');
    expect(order(s)).toEqual(['a', ...before.slice(1).filter((n) => n !== 'a')]);
  });

  it('takes a hidden window out of the ring and back in', () => {
    let s = viewing('a', 'b', 'c');
    const hidden = order(s)[1];
    s = run(s, actions.minimizeWindow(idOf(s, hidden)));
    expect(order(s)).toHaveLength(2);
    s = run(s, actions.restoreLastWindow());
    expect(order(s)[0]).toBe(hidden);
    expect(order(s)).toHaveLength(3);
  });

  it('lets a floated window leave the ring and a retiled one rejoin it', () => {
    let s = viewing('a', 'b', 'c');
    const id = s.activeId;
    s = run(s, actions.toggleFloating(id));
    expect(order(s)).toHaveLength(2);
    expect(s.activeId).toBe(id);
    s = run(s, actions.toggleFloating(id));
    expect(order(s)).toHaveLength(3);
    expect(s.focusViews[1].order[0]).toBe(id);
  });

  it('keeps a maximized window in its slot', () => {
    let s = viewing('a', 'b', 'c');
    const before = order(s);
    s = run(s, actions.toggleMaximizeWindow(s.activeId));
    expect(order(s)).toEqual(before);
    s = run(s, actions.toggleMaximizeWindow(s.activeId));
    expect(order(s)).toEqual(before);
  });

  it('ends when the last tile goes, so the next window opens as usual', () => {
    let s = viewing('a', 'b');
    s = run(s, actions.closeWindow(idOf(s, 'a')));
    expect(order(s)).toEqual(['b']);
    s = run(s, actions.closeWindow(idOf(s, 'b')));
    expect(s.focusViews).toEqual({});
    expect(select.focusViewOn(openMany(s, ['c']))).toBe(false);
  });

  it('follows windows to another workspace and back', () => {
    let s = viewing('a', 'b', 'c');
    s = run(s, actions.moveWindowToWorkspace(s.activeId, 2));
    expect(s.focusViews[1].order).toHaveLength(2);
    expect(select.focusViewOn(s)).toBe(false);
    s = run(s, actions.moveWindowToWorkspace(s.activeId, 1));
    expect(order(s)).toHaveLength(3);
    expect(s.focusViews[1].order[0]).toBe(s.activeId);
  });

  it('is dropped with its workspace', () => {
    let s = openMany(run(boot(), actions.switchWorkspace(3)), ['a', 'b']);
    s = run(s, actions.toggleFocusView(), actions.setWorkspaceCount(2));
    expect(s.focusViews).toEqual({});
  });
});

describe('stacks', () => {
  /** a+b stacked (b showing), c and d, with the view on and d in the middle. */
  const stackedView = () => {
    let s = openMany(boot(), ['a', 'b', 'c', 'd']);
    s = run(s, actions.stackWindows(idOf(s, 'b'), idOf(s, 'a')));
    s = focus(s, 'd');
    return run(s, actions.toggleFocusView());
  };

  it('take one slot each, every member placed in it', () => {
    const s = stackedView();
    expect(order(s)).toHaveLength(3);
    const places = select.focusPlaces(s);
    expect(places.get(idOf(s, 'a'))).toBe(places.get(idOf(s, 'b')));
  });

  it('keep their slot through a cycle, and trade places as one', () => {
    let s = stackedView();
    const at = order(s).indexOf('b');
    s = run(s, actions.cycleStack(idOf(s, 'b')));
    expect(order(s)[0]).toBe('a');
    s = focus(s, 'd');
    expect(order(s)[at]).toBe('a');
    expect(bsp.find(s.layouts[1], idOf(s, 'a')).stack).toHaveLength(2);
  });

  it('keep their slot when the window showing closes', () => {
    let s = stackedView();
    const at = order(s).indexOf('b');
    s = run(s, actions.closeWindow(idOf(s, 'b')));
    expect(order(s)[at]).toBe('a');
    expect(order(s)).toHaveLength(3);
  });

  it('split into two slots, the unstacked window taking the middle', () => {
    let s = focus(stackedView(), 'b');
    s = run(s, actions.unstackWindow(idOf(s, 'b')));
    expect(order(s)[0]).toBe('b');
    expect(order(s)).toHaveLength(4);
  });
});
