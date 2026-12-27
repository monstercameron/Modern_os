import { describe, it, expect } from 'vitest';
import { reducer, initialState } from './reducer.js';
import * as actions from './actions.js';
import { canDrag, liftedPanes, dropAt, dropAction, previewDrag, aim, HOLD } from './dragPreview.js';
import { dock, paneAt, zoneAt, SIDES } from './layout/drop.js';
import * as bsp from './layout/bsp.js';
import { APPS } from '../config/apps.js';
import { TB } from '../utils/constants.js';

const app = (id) => APPS.find((a) => a.id === id);

/** Three tiled windows: a | (b / c). */
function desk() {
  let state = reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 }));
  const ids = ['terminal', 'calculator', 'notes'].map((appId) => {
    state = reducer(state, actions.openWindow(app(appId), {}));
    return state.activeId;
  });
  return { state, ids };
}

const bounds = (state, id) => state.windows.find((w) => w.id === id).b;
const middle = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const near = (r, side) => ({
  left: { x: r.x + 10, y: r.y + r.h / 2 },
  right: { x: r.x + r.w - 10, y: r.y + r.h / 2 },
  top: { x: r.x + r.w / 2, y: r.y + 10 },
  bottom: { x: r.x + r.w / 2, y: r.y + r.h - 10 },
}[side]);

describe('drop geometry', () => {
  const rect = { x: 100, y: 100, w: 400, h: 200 };

  it('splits a pane into four sides and a centre', () => {
    for (const side of SIDES) expect(zoneAt(rect, near(rect, side))).toBe(side);
    expect(zoneAt(rect, middle(rect))).toBe('center');
  });

  it('finds the pane under a point, allowing for the gap', () => {
    const rects = new Map([['a', rect], ['b', { x: 508, y: 100, w: 400, h: 200 }]]);
    expect(paneAt(rects, { x: 120, y: 120 })).toBe('a');
    expect(paneAt(rects, { x: 506, y: 120 }, 8)).toBe('b');
    expect(paneAt(rects, { x: 502, y: 120 }, 8)).toBe('a');
    expect(paneAt(rects, { x: 120, y: 80 }, 8)).toBeNull();
  });

  it('leaves the tree alone when the window is already there', () => {
    const tree = bsp.setRatio(bsp.insert(bsp.insert(null, 'a'), 'b', 'a', new Map(), 'v'), '', 0.7);
    expect(dock(tree, 'b', 'a', 'right')).toBe(tree);
    expect(dock(tree, 'a', 'b', 'left')).toBe(tree);
    expect(dock(tree, 'a', 'a', 'left')).toBe(tree);
    expect(dock(tree, 'a', 'nobody', 'left')).toBe(tree);
    expect(bsp.ids(dock(tree, 'b', 'a', 'left'))).toEqual(['b', 'a']);
    expect(dock(tree, 'b', 'a', 'bottom')).toMatchObject({ dir: 'h', ratio: 0.5 });
  });

  it('moves only the visible window out of a stacked slot', () => {
    let tree = bsp.insert(bsp.insert(null, 'a'), 'b', 'a', new Map(), 'v');
    tree = bsp.insert(tree, 'c', 'b', new Map(), 'h');
    tree = bsp.stackOnto(tree, 'c', 'a');
    const moved = dock(tree, 'c', 'b', 'bottom');
    expect(bsp.find(moved, 'a').stack).toBeUndefined();
    expect(bsp.ids(moved)).toEqual(['a', 'b', 'c']);
  });
});

describe('dragging a tile', () => {
  it('lifts the window out so the others fill the space', () => {
    const { state, ids: [a, b, c] } = desk();
    const lifted = liftedPanes(state, c);
    expect([...lifted.rects.keys()].sort()).toEqual([a, b].sort());
    expect(lifted.rects.get(b).h).toBe(900 - TB - 16);
    // The preview is a picture: the real state has not moved.
    expect(bounds(state, b).h).toBeLessThan(lifted.rects.get(b).h);
  });

  it('previews exactly what a release commits, on every side of every pane', () => {
    const { state, ids } = desk();
    for (const source of ids) {
      const lifted = liftedPanes(state, source);
      for (const [targetId, rect] of lifted.shown) {
        for (const zone of SIDES) {
          const drop = dropAt(state, source, lifted, near(rect, zone));
          expect(drop).toEqual({ targetId, zone });
          const picture = previewDrag(state, source, lifted, drop);
          const after = reducer(state, dropAction(source, drop));
          for (const id of ids) expect(picture.rects.get(id)).toEqual(bounds(after, id));
          expect(picture.slot).toEqual(bounds(after, source));
          // The slot is on the side that was pointed at.
          const slot = middle(picture.slot);
          const other = middle(picture.rects.get(targetId));
          if (zone === 'left') expect(slot.x).toBeLessThan(other.x);
          if (zone === 'right') expect(slot.x).toBeGreaterThan(other.x);
          if (zone === 'top') expect(slot.y).toBeLessThan(other.y);
          if (zone === 'bottom') expect(slot.y).toBeGreaterThan(other.y);
        }
      }
    }
  });

  it('offers a stack in the middle of a pane, and commits it', () => {
    const { state, ids: [a, , c] } = desk();
    const lifted = liftedPanes(state, c);
    const drop = dropAt(state, c, lifted, middle(lifted.shown.get(a)));
    expect(drop).toEqual({ targetId: a, zone: 'center' });
    const picture = previewDrag(state, c, lifted, drop);
    expect(picture.onto).toEqual(lifted.shown.get(a));
    expect(picture.slot).toBeNull();
    const after = reducer(state, dropAction(c, drop));
    expect(bsp.find(after.layouts[1], a).stack).toEqual([a, c]);
    expect(bounds(after, a)).toEqual(picture.onto);
  });

  it('is nowhere over the taskbar, off screen, or under a floating window', () => {
    let { state, ids: [a, b, c] } = desk();
    const lifted = liftedPanes(state, c);
    expect(dropAt(state, c, lifted, { x: 700, y: 10 })).toBeNull();
    expect(dropAt(state, c, lifted, { x: 700, y: 2000 })).toBeNull();
    expect(dropAction(c, null)).toBeNull();
    state = reducer(state, actions.toggleFloating(a));
    const floating = bounds(state, a);
    expect(dropAt(state, c, liftedPanes(state, c), middle(floating))).toBeNull();
    expect(canDrag(state, a)).toBe(false);
    expect(canDrag(state, b)).toBe(true);
  });

  it('cannot start on the start screen or under a fullscreen window', () => {
    const { state, ids: [a, b] } = desk();
    expect(canDrag(reducer(state, actions.openLauncher()), a)).toBe(false);
    expect(canDrag(reducer(state, actions.maximizeWindow(b)), b)).toBe(false);
  });

  it('refuses to dock windows that are not tiled together', () => {
    const { state, ids: [a, b] } = desk();
    const floated = reducer(state, actions.toggleFloating(a));
    expect(reducer(floated, actions.dockWindow(a, b, 'left'))).toBe(floated);
    expect(reducer(state, actions.dockWindow(a, 'nobody', 'left'))).toBe(state);
  });
});

/** `count` tiled windows: as opened, in a row of columns, or in a pile of rows. */
function layout(count, arrange) {
  let state = reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 }));
  const ids = ['terminal', 'notes', 'calculator', 'files'].slice(0, count).map((appId) => {
    state = reducer(state, actions.openWindow(app(appId), {}));
    return state.activeId;
  });
  const side = { columns: 'right', rows: 'bottom' }[arrange];
  if (side) {
    for (let i = 1; i < ids.length; i += 1) {
      state = reducer(state, actions.dockWindow(ids[i], ids[i - 1], side));
    }
  }
  return { state, ids };
}

/** A drag of one window, moved from point to point as the pointer is. */
function drag(state, id) {
  const lifted = liftedPanes(state, id);
  let sight = null;
  return {
    lifted,
    get drawn() { return sight ?? lifted; },
    to(point) {
      sight = aim(state, id, lifted, sight, point);
      return sight;
    },
  };
}

const LAYOUTS = [2, 3, 4].flatMap((n) => ['opened', 'columns', 'rows'].map((a) => [n, a]));

/** Every way to have one preview up: each source, at each side of each tile. */
function* previews(state, ids) {
  for (const source of ids) {
    for (const [targetId, rect] of liftedPanes(state, source).shown) {
      for (const zone of SIDES) {
        const open = () => {
          const d = drag(state, source);
          expect(d.to(near(rect, zone)).drop).toEqual({ targetId, zone });
          return d;
        };
        yield { source, targetId, zone, rect, open };
      }
    }
  }
}

describe('aiming at what is drawn', () => {
  it('stacks on the tile pointed at, not where it was before it moved', () => {
    // Terminal on top of Calculator, with Notes beside Terminal.
    let { state, ids: [terminal, notes, calculator] } = layout(3, 'opened');
    state = reducer(state, actions.dockWindow(calculator, terminal, 'bottom'));
    state = reducer(state, actions.dockWindow(notes, terminal, 'right'));
    const d = drag(state, notes);
    const whole = d.lifted.shown.get(terminal);
    expect(whole).toMatchObject({ y: 48, h: 418 });
    d.to(near(whole, 'top'));
    const shrunk = d.drawn.shown.get(terminal);
    expect(shrunk).toMatchObject({ y: 261, h: 205 });
    const point = middle(shrunk);
    // Where it was before it moved, this is the bottom edge.
    expect(zoneAt(whole, point)).toBe('bottom');

    const stacked = d.to(point);
    expect(stacked.drop).toEqual({ targetId: terminal, zone: 'center' });
    // The tile has moved back from under the pointer, and the choice holds.
    expect(stacked.shown.get(terminal)).toEqual(whole);
    expect(d.to(point)).toBe(stacked);
    expect(d.to({ x: point.x + 30, y: point.y + 20 })).toBe(stacked);
    expect(d.to(middle(whole))).toBe(stacked);
  });

  it.each(LAYOUTS)('offers a stack at the visible middle of any tile (%i, %s)', (count, arrange) => {
    const { state, ids } = layout(count, arrange);
    for (const { source, open } of previews(state, ids)) {
      for (const [other, rect] of open().drawn.shown) {
        const d = open();
        const sight = d.to(middle(rect));
        expect(sight.drop).toEqual({ targetId: other, zone: 'center' });
        expect(sight.onto).toEqual(d.lifted.shown.get(other));
        expect(d.to(middle(rect))).toBe(sight);
        expect(d.to({ x: middle(rect).x + HOLD / 2, y: middle(rect).y })).toBe(sight);
        const after = reducer(state, dropAction(source, sight.drop));
        for (const id of ids) {
          if (id !== source) expect(sight.rects.get(id)).toEqual(bounds(after, id));
        }
      }
    }
  });

  it.each(LAYOUTS)('docks at the visible edges of any tile (%i, %s)', (count, arrange) => {
    const { state, ids } = layout(count, arrange);
    for (const { source, open } of previews(state, ids)) {
      for (const [other, rect] of open().drawn.shown) {
        for (const zone of SIDES) {
          const sight = open().to(near(rect, zone));
          expect(sight.drop).toEqual({ targetId: other, zone });
          const after = reducer(state, dropAction(source, sight.drop));
          for (const id of ids) expect(sight.rects.get(id)).toEqual(bounds(after, id));
          expect(sight.slot).toEqual(bounds(after, source));
        }
      }
    }
  });

  it.each(LAYOUTS)('can leave a stack for any visible edge (%i, %s)', (count, arrange) => {
    const { state, ids } = layout(count, arrange);
    for (const { open } of previews(state, ids)) {
      for (const [other, rect] of open().drawn.shown) {
        for (const zone of SIDES) {
          const d = open();
          d.to(middle(rect));
          const seen = d.drawn.shown.get(other);
          expect(d.to(near(seen, zone)).drop).toEqual({ targetId: other, zone });
        }
      }
    }
  });

  it('holds a side while the pointer is in the placeholder', () => {
    const { state, ids: [terminal, notes] } = layout(2, 'columns');
    const d = drag(state, notes);
    const sight = d.to(near(d.lifted.shown.get(terminal), 'left'));
    const { slot } = sight;
    for (const side of SIDES) expect(d.to(near(slot, side))).toBe(sight);
    expect(d.to(middle(slot))).toBe(sight);
  });

  it.each(LAYOUTS)('never changes for a still or trembling pointer (%i, %s)', (count, arrange) => {
    const { state, ids } = layout(count, arrange);
    for (const source of ids) {
      const d = drag(state, source);
      // Wander all over the desk, so choices are made from every preview.
      for (let i = 0; i < 400; i += 1) {
        const point = { x: (i * 547) % 1400, y: (i * 311) % 900 };
        const sight = d.to(point);
        const beside = { x: point.x + 2, y: point.y + 2 };
        expect(d.to(point)).toBe(sight);
        // Crossing the edge of the desk is a real change, not a tremble.
        const on = (p) => !!dropAt(state, source, d.lifted, p);
        if (on(point) !== on(beside)) continue;
        const moved = d.to(beside);
        for (let n = 0; n < 3; n += 1) {
          expect(d.to(point).drop).toEqual(moved.drop);
          expect(d.to(beside).drop).toEqual(moved.drop);
        }
      }
    }
  });

  it('is nowhere off the desk, whatever was showing', () => {
    const { state, ids: [terminal, notes] } = layout(2, 'columns');
    const d = drag(state, notes);
    const top = near(d.lifted.shown.get(terminal), 'top');
    expect(d.to(top).drop).not.toBeNull();
    const off = d.to({ x: top.x, y: 10 });
    expect(off.drop).toBeNull();
    expect(off.slot).toBeNull();
    expect(off.rects).toBe(d.lifted.rects);
  });

  it('redraws its choice when the kernel changes under it', () => {
    let { state, ids: [terminal, notes, calculator] } = layout(3, 'columns');
    let lifted = liftedPanes(state, notes);
    const point = middle(lifted.shown.get(calculator));
    let sight = aim(state, notes, lifted, null, point);
    state = reducer(state, actions.setEnv({ viewport: { w: 1200, h: 800 } }));
    lifted = liftedPanes(state, notes);
    sight = aim(state, notes, lifted, sight, point);
    expect(sight.onto).toEqual(lifted.shown.get(calculator));
    // Its target closes: the pointer is looked at afresh.
    state = reducer(state, actions.closeWindow(calculator));
    lifted = liftedPanes(state, notes);
    expect(aim(state, notes, lifted, sight, point).drop?.targetId).toBe(terminal);
  });
});
