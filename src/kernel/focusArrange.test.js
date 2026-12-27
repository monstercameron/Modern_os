import { describe, it, expect } from 'vitest';
import { reducer, initialState } from './reducer.js';
import * as actions from './actions.js';
import * as select from './selectors.js';
import * as bsp from './layout/bsp.js';
import { LABEL_H, ring } from './layout/ring.js';
import { sidedRing, SIDES } from './layout/sides.js';
import { viewFrame } from './focusView.js';
import { bySide, sideAt, dropAt, describeSides } from './focusArrange.js';
import { focusDrag, focusAim, focusShow, focusCommit } from './focusDrag.js';

/** Focus view: small tiles put on a side of the user's choosing. */

const APP = (id) => ({ id, title: id, icon: {}, color: 'bg-slate-700' });
const boot = (w = 1400, h = 900) => reducer(initialState, actions.setEnv({
  viewport: { w, h }, gap: 8,
}));
const run = (state, ...list) => list.reduce((s, action) => reducer(s, action), state);
const openMany = (state, names) => names.reduce((s, n) => run(s, actions.openWindow(APP(n))), state);

const idOf = (state, name) => state.windows.find((w) => w.appId === name).id;
const nameOf = (state, id) => state.windows.find((w) => w.id === id)?.appId;
const view = (state) => state.focusViews[state.workspaces.current];
const frameOf = (state) => viewFrame(view(state), state.env);
/** Which tiles are on which side, by name; empty sides left out. */
const sides = (state) => Object.fromEntries(
  Object.entries(bySide(view(state), frameOf(state)))
    .filter(([, ids]) => ids.length)
    .map(([side, ids]) => [side, ids.map((id) => nameOf(state, id))]),
);
const middle = (state) => nameOf(state, view(state).order[0]);
const put = (state, name, side, index) => run(state, actions.putOnSide(idOf(state, name), side, index));
const focus = (state, name) => run(state, actions.focusWindow(idOf(state, name)));
const viewing = (names, w, h) => run(openMany(boot(w, h), names), actions.setFocusView(true));
const places = (state) => select.focusPlaces(state);
const slotOf = (state, name) => places(state).get(idOf(state, name)).slot;

const AREA = { x: 0, y: 40, w: 1400, h: 860 };
const overlap = (a, b) => a.x + a.w > b.x + 1 && b.x + b.w > a.x + 1
  && a.y + a.h > b.y + 1 && b.y + b.h > a.y + 1;

/** Every slot on screen, clear of the middle and of the others. */
function expectSound({ centre, slots }, area, where) {
  const all = [centre, ...slots.map((s) => ({ ...s, h: s.h + LABEL_H }))];
  all.forEach((r, i) => {
    expect(r.x >= area.x - 1 && r.y >= area.y - 1
      && r.x + r.w <= area.x + area.w + 1 && r.y + r.h <= area.y + area.h + 1,
    `${where}: ${i} off screen`).toBe(true);
    expect(r.w >= 1 && r.h >= 1, `${where}: ${i} empty`).toBe(true);
    all.slice(i + 1).forEach((other) => expect(overlap(r, other), `${where}: overlap`).toBe(false));
  });
}

describe('the geometry of chosen sides', () => {
  const SCREENS = [[1920, 1040], [1400, 860], [1280, 760], [900, 400], [390, 800], [800, 1200], [3840, 2100], [640, 480]];
  const MIXES = [['top'], ['right'], ['bottom'], ['left'], ['left', 'right'], ['top', 'bottom'],
    ['right', 'bottom'], ['top', 'left'], SIDES];

  for (const [w, h] of SCREENS) {
    it(`keeps up to 20 on any sides apart and on screen at ${w}x${h}`, () => {
      const area = { x: 0, y: 40, w, h };
      for (const mix of MIXES) {
        for (const count of [1, 2, 3, 5, 8, 13, 20]) {
          const seats = Array.from({ length: count }, (_, i) => mix[i % mix.length]);
          const shape = sidedRing(area, 8, seats);
          const where = `${w}x${h}, ${count} on ${mix}`;
          expect(shape.slots, where).toHaveLength(count);
          expectSound(shape, area, where);
          // The middle stays the large one.
          expect(shape.centre.w, where).toBeGreaterThanOrEqual(w * 0.2);
          expect(shape.centre.h, where).toBeGreaterThanOrEqual(h * 0.2);
        }
      }
    });
  }

  it('gives a side with nothing on it back to the middle', () => {
    const both = sidedRing(AREA, 8, ['left', 'right']);
    const one = sidedRing(AREA, 8, ['right', 'right']);
    expect(one.centre.x).toBe(AREA.x + 8);
    expect(one.centre.w).toBeGreaterThan(both.centre.w + 150);
    const under = sidedRing(AREA, 8, ['bottom', 'bottom']);
    expect(under.centre.w).toBe(AREA.w - 16);
    expect(under.centre.h).toBeLessThan(both.centre.h);
  });

  it('takes more lanes on a crowded side, and leaves a sparse one large', () => {
    const { centre, slots } = sidedRing(AREA, 8, [...Array(19).fill('right'), 'left']);
    const [crowded] = slots;
    const lone = slots.at(-1);
    expect(new Set(slots.slice(0, 19).map((s) => s.x)).size).toBeGreaterThan(1);
    expect(crowded.w).toBeGreaterThanOrEqual(80);
    expect(lone.w).toBeGreaterThan(crowded.w * 1.5);
    expect(centre.w).toBeGreaterThan(AREA.w * 0.4);
  });

  it('draws opposite sides alike when they hold much the same', () => {
    const seats = [...Array(6).fill('top'), ...Array(5).fill('bottom'), 'left', 'left', 'right', 'right'];
    const { slots } = sidedRing({ x: 0, y: 40, w: 1600, h: 960 }, 8, seats);
    expect(slots[0].h).toBe(slots[6].h);
    expect(Math.abs(slots[11].w - slots[13].w)).toBeLessThanOrEqual(1);
  });

  it('matches the automatic ring when the sides hold what it would', () => {
    const auto = ring(AREA, 8, 4);
    const chosen = sidedRing(AREA, 8, ['left', 'left', 'right', 'right']);
    expect(chosen.centre).toEqual(auto.centre);
    expect(chosen.slots).toEqual(auto.slots);
  });
});

describe('arranging along top and left', () => {
  const NAMES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k'];
  const arrange = (state) => run(state, actions.arrangeSides(['top', 'left']));

  it('deals the ring along both in one step, by their lengths', () => {
    const before = viewing(NAMES, 1380, 1265);
    const s = arrange(before);
    expect(sides(s).top).toHaveLength(6);
    expect(sides(s).left).toHaveLength(4);
    expect(middle(s)).toBe(middle(before));
    expect(s.layouts).toBe(before.layouts);
  });

  it('changes nothing the second time, and goes back to automatic as ever', () => {
    const s = arrange(viewing(NAMES, 1380, 1265));
    expect(arrange(s)).toBe(s);
    expect(view(run(s, actions.arrangeRing())).sides).toBeUndefined();
  });

  it('keeps a tile on each, however few there are', () => {
    expect(Object.keys(sides(arrange(viewing(['a', 'b', 'c'], 1380, 1265))))).toEqual(['top', 'left']);
    expect(sides(arrange(viewing(['a', 'b'], 1380, 1265)))).toEqual({ top: ['a'] });
  });

  it('is said once, not tile by tile', () => {
    const before = viewing(NAMES, 1380, 1265);
    const after = arrange(before);
    expect(describeSides(view(before), frameOf(before), view(after), frameOf(after), (id) => id))
      .toEqual(['Tiles arranged on the top and left']);
  });
});

describe('putting a tile on a side', () => {
  it('moves that one and leaves the rest where they were', () => {
    const before = viewing(['a', 'b', 'c']);
    const was = sides(before);
    const [left] = was.left;
    const [right] = was.right;
    const s = put(before, left, 'bottom');
    expect(sides(s)).toEqual({ right: [right], bottom: [left] });
    // The empty side is the middle's again; the new one takes some of it.
    expect(frameOf(s).centre.x).toBe(8);
    expect(frameOf(s).centre.h).toBeLessThan(frameOf(before).centre.h);
    expect(middle(s)).toBe('c');
    expect(s.layouts).toBe(before.layouts);
  });

  it('widens the middle when everything goes to one side', () => {
    const before = viewing(['a', 'b', 'c']);
    const [left] = sides(before).left;
    const s = put(before, left, 'right');
    expect(sides(s).right).toHaveLength(2);
    expect(frameOf(s).centre.w).toBeGreaterThan(frameOf(before).centre.w + 150);
  });

  it('orders a side by the place asked for', () => {
    let s = viewing(['a', 'b', 'c', 'd']);
    s = put(put(put(s, 'a', 'top'), 'b', 'top'), 'c', 'top');
    expect(sides(s).top).toEqual(['a', 'b', 'c']);
    s = put(s, 'c', 'top', 0);
    expect(sides(s).top).toEqual(['c', 'a', 'b']);
    expect(slotOf(s, 'c').x).toBeLessThan(slotOf(s, 'a').x);
    s = run(s, actions.stepOnSide(idOf(s, 'c'), 1));
    expect(sides(s).top).toEqual(['a', 'c', 'b']);
  });

  it('changes nothing, and fixes nothing, when the tile is already there', () => {
    const s = viewing(['a', 'b', 'c']);
    const [left] = sides(s).left;
    expect(put(s, left, 'left')).toBe(s);
    expect(run(s, actions.stepOnSide(idOf(s, left), -1))).toBe(s);
    expect(run(s, actions.arrangeRing())).toBe(s);
    // Not the middle, and not outside the view.
    expect(put(s, 'c', 'top')).toBe(s);
    const off = run(s, actions.setFocusView(false));
    expect(put(off, left, 'top')).toBe(off);
  });

  it('goes back to the automatic ring on request', () => {
    const before = viewing(['a', 'b', 'c']);
    const moved = put(before, sides(before).left[0], 'top');
    const s = run(moved, actions.arrangeRing());
    expect(view(s).sides).toBeUndefined();
    expect(Object.keys(sides(s)).sort()).toEqual(['left', 'right']);
  });

  it('moves a whole stack, by any of its windows', () => {
    let s = openMany(boot(), ['a', 'b', 'c', 'd']);
    s = run(s, actions.stackWindows(idOf(s, 'b'), idOf(s, 'a')), actions.focusWindow(idOf(s, 'd')));
    s = run(s, actions.setFocusView(true));
    s = put(s, 'a', 'top');
    expect(sides(s).top).toHaveLength(1);
    expect(places(s).get(idOf(s, 'a'))).toBe(places(s).get(idOf(s, 'b')));
  });
});

describe('a chosen arrangement as things change', () => {
  /** d in the middle; a on top, b and c right and left of it. */
  const chosen = () => put(put(viewing(['a', 'b', 'c', 'd']), 'a', 'top'), 'b', 'right');

  it('hands a place to the window coming out of the middle', () => {
    const s = chosen();
    const after = focus(s, 'a');
    expect(middle(after)).toBe('a');
    expect(sides(after).top).toEqual(['d']);
    expect(frameOf(after)).toEqual(frameOf(s));
    expect(slotOf(after, 'd')).toEqual(slotOf(s, 'a'));
  });

  it('gives an emptied side back to the middle when its tile closes', () => {
    const s = chosen();
    const after = run(s, actions.closeWindow(idOf(s, 'a')));
    expect(sides(after).top).toBeUndefined();
    expect(frameOf(after).centre.h).toBeGreaterThan(frameOf(s).centre.h);
  });

  it('opens no new side for a new window', () => {
    let s = viewing(['a', 'b', 'c']);
    for (const name of ['a', 'b']) s = put(s, name, 'bottom');
    s = openMany(s, ['d']);
    expect(middle(s)).toBe('d');
    expect(Object.keys(sides(s))).toEqual(['bottom']);
    expect(sides(s).bottom).toHaveLength(3);
  });

  it('remembers the side when the only small tile is away and back', () => {
    let s = put(viewing(['a', 'b']), 'a', 'bottom');
    s = run(s, actions.minimizeWindow(idOf(s, 'b')));
    expect(middle(s)).toBe('a');
    s = run(s, actions.restoreLastWindow());
    expect(middle(s)).toBe('b');
    expect(sides(s)).toEqual({ bottom: ['a'] });
  });

  it('is there again after leaving the view, order and all', () => {
    let s = put(put(viewing(['a', 'b', 'c', 'd']), 'c', 'top'), 'a', 'top', 0);
    const was = sides(s);
    s = run(s, actions.setFocusView(false), actions.setFocusView(true));
    expect(sides(s)).toEqual(was);

    // With another window in use it takes the middle, and hands over its place.
    s = run(s, actions.setFocusView(false));
    s = run(focus(s, 'a'), actions.setFocusView(true));
    expect(middle(s)).toBe('a');
    expect(sides(s).top).toEqual(was.top.map((name) => (name === 'a' ? 'd' : name)));
  });

  it('outlasts the window that was in the middle', () => {
    let s = chosen();
    s = run(s, actions.setFocusView(false));
    s = run(s, actions.closeWindow(idOf(s, 'd')), actions.setFocusView(true));
    expect(view(s).sides).toBeDefined();
    expect(Object.values(sides(s)).flat()).toHaveLength(2);
  });

  it('belongs to its workspace', () => {
    let s = chosen();
    s = openMany(run(s, actions.switchWorkspace(2)), ['e', 'f']);
    s = run(s, actions.setFocusView(true));
    expect(view(s).sides).toBeUndefined();
    s = run(s, actions.switchWorkspace(1));
    expect(sides(s).top).toEqual(['a']);
  });

  it('survives a tile going into the middle and back to the ring', () => {
    let s = chosen();
    s = run(s, actions.placeInFocus(idOf(s, 'a'), idOf(s, 'd'), 'right'));
    expect(sides(s).top).toBeUndefined();
    s = run(s, actions.sendToFocusRing(idOf(s, 'a')));
    expect(sides(s).top).toEqual(['a']);
  });
});

describe('dragging a small tile to a side', () => {
  const dragOf = (state, name) => focusDrag(state, idOf(state, name));
  const at = (x, y) => ({ x, y });

  it('asks for a side outside the middle or along the screen edge, else nothing', () => {
    const area = { x: 0, y: 40, w: 1400, h: 860 };
    const centre = { x: 280, y: 48, w: 840, h: 844 };
    expect(sideAt(at(100, 400), area, centre)).toBe('left');
    expect(sideAt(at(1300, 400), area, centre)).toBe('right');
    // No row in use: the edge of the screen asks for one, though the middle is there.
    expect(sideAt(at(700, 60), area, centre)).toBe('top');
    expect(sideAt(at(700, 880), area, centre)).toBe('bottom');
    expect(sideAt(at(700, 450), area, centre)).toBeNull();
    expect(sideAt(at(700, 200), area, centre)).toBeNull();
  });

  it('shows where the tile would go and the middle it would leave', () => {
    const s = viewing(['a', 'b', 'c']);
    const [left] = sides(s).left;
    const drag = dragOf(s, left);
    const aim = focusAim(drag, at(700, 880));
    const shown = focusShow(drag, aim);
    const after = run(s, ...focusCommit(drag, aim));
    expect(sides(after).bottom).toEqual([left]);
    expect(shown.slot).toEqual(slotOf(after, left));
    expect(shown.places.get(after.activeId).box).toEqual(frameOf(after).centre);
    expect(shown.note).toBe('to the bottom');
  });

  it('orders by where it is let go along the side', () => {
    let s = viewing(['a', 'b', 'c', 'd']);
    s = put(put(put(s, 'a', 'right'), 'b', 'right'), 'c', 'right');
    const frame = frameOf(s);
    const c = idOf(s, 'c');
    const first = slotOf(s, 'a');
    const x = first.x + first.w / 2;
    expect(dropAt(view(s), frame, s.env, c, at(x, 60))).toEqual({ side: 'right', index: 0 });
    expect(dropAt(view(s), frame, s.env, c, at(x, 860))).toEqual({ side: 'right', index: 2 });
  });

  it('leaves the arrangement alone when let go where it was', () => {
    const s = viewing(['a', 'b', 'c']);
    const [left] = sides(s).left;
    const drag = dragOf(s, left);
    const slot = slotOf(s, left);
    const aim = focusAim(drag, at(slot.x + 20, slot.y + 20));
    expect(aim).not.toBeNull();
    expect(run(s, ...focusCommit(drag, aim))).toBe(s);
  });

  it('leaves the middle of the middle to splitting it', () => {
    const s = viewing(['a', 'b', 'c']);
    const [left] = sides(s).left;
    const drag = dragOf(s, left);
    const c = frameOf(s).centre;
    const aim = focusAim(drag, at(c.x + c.w - 150, c.y + c.h / 2));
    const after = run(s, ...focusCommit(drag, aim));
    expect(bsp.ids(view(after).centre)).toHaveLength(2);
  });

  it('sends a tile dragged out of the middle to the side it is let go on', () => {
    let s = put(viewing(['a', 'b', 'c', 'd']), 'a', 'top');
    s = run(s, actions.placeInFocus(idOf(s, 'a'), idOf(s, 'd'), 'right'));
    const [side] = Object.keys(sides(s));
    const beside = slotOf(s, sides(s)[side][0]);
    const drag = dragOf(s, 'a');
    // Below the tile already on that side, outside the middle.
    const aim = focusAim(drag, at(beside.x + beside.w / 2, 870));
    expect(focusShow(drag, aim).note).toBe(`to the ${side}`);
    const after = run(s, ...focusCommit(drag, aim));
    expect(sides(after)[side]).toEqual([...sides(s)[side], 'a']);
    expect(bsp.ids(view(after).centre)).toHaveLength(1);
  });

  it('does not claim a tile dragged out of the middle', () => {
    const s = viewing(['a', 'b', 'c']);
    const drag = dragOf(s, 'c');
    expect(focusCommit(drag, focusAim(drag, at(100, 400)))
      .some((action) => action.type === actions.ActionTypes.FOCUS_VIEW_SIDE)).toBe(false);
  });
});
