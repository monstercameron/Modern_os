import { describe, it, expect } from 'vitest';
import { reducer, initialState } from './reducer.js';
import * as actions from './actions.js';
import * as select from './selectors.js';
import * as bsp from './layout/bsp.js';
import { viewFrame } from './focusView.js';
import { focusDrag, focusAim, focusShow, focusCommit } from './focusDrag.js';

/** A focus view middle shared by several tiles, and what a drag can do to it. */

const APP = (id) => ({ id, title: id, icon: {}, color: 'bg-slate-700' });

const boot = (w = 1600, h = 1000) => reducer(initialState, actions.setEnv({
  viewport: { w, h }, gap: 8,
}));
const run = (state, ...list) => list.reduce((s, action) => reducer(s, action), state);
const openMany = (state, names) => names.reduce((s, n) => run(s, actions.openWindow(APP(n))), state);

const idOf = (s, name) => s.windows.find((w) => w.appId === name).id;
const nameOf = (s, id) => s.windows.find((w) => w.id === id)?.appId;
const view = (s) => s.focusViews[s.workspaces.current];
const names = (s, list) => list.map((id) => nameOf(s, id));
const middle = (s) => names(s, bsp.ids(view(s).centre));
const ringed = (s) => names(s, view(s).order.slice(bsp.ids(view(s).centre).length));
const place = (s, name) => select.focusPlaces(s).get(idOf(s, name));
const focused = (s) => nameOf(s, s.activeId);
const focus = (s, name) => run(s, actions.focusWindow(idOf(s, name)));
const add = (s, name, target, side) => run(s, actions.placeInFocus(
  idOf(s, name), target && idOf(s, target), side,
));
const send = (s, name, seat) => run(s, actions.sendToFocusRing(idOf(s, name), seat));
const bounds = (s) => Object.fromEntries(s.windows.map((w) => [w.appId, w.b]));

/** a..., the last focused and alone in the middle. */
const viewing = (...list) => run(openMany(boot(), list), actions.setFocusView(true));
/** e in the middle with d beside it, four tiles round them. */
const split = () => add(viewing('a', 'b', 'c', 'd', 'e'), 'd', 'e', 'right');

/** `order` is the middle's slots and then the ring's, each slot once. */
const sound = (s) => {
  const { order, centre, at } = view(s);
  expect(order.slice(0, bsp.ids(centre).length)).toEqual(bsp.ids(centre));
  expect(new Set(order).size).toBe(order.length);
  expect(order.length).toBe(bsp.leaves(s.layouts[s.workspaces.current]).length);
  expect(bsp.has(centre, at)).toBe(true);
};

describe('sharing the middle', () => {
  it('splits it on the side asked for, leaving the tiling alone', () => {
    const one = viewing('a', 'b', 'c');
    for (const [side, check] of [
      ['left', (n, o) => n.slot.x < o.slot.x && n.slot.y === o.slot.y],
      ['right', (n, o) => n.slot.x > o.slot.x && n.slot.y === o.slot.y],
      ['top', (n, o) => n.slot.y < o.slot.y && n.slot.x === o.slot.x],
      ['bottom', (n, o) => n.slot.y > o.slot.y && n.slot.x === o.slot.x],
    ]) {
      const s = add(one, 'a', 'c', side);
      sound(s);
      expect(middle(s).sort(), side).toEqual(['a', 'c']);
      expect(ringed(s), side).toEqual(['b']);
      expect(focused(s), side).toBe('a');
      expect(check(place(s, 'a'), place(s, 'c')), side).toBe(true);
      expect(s.layouts, side).toBe(one.layouts);
      expect(bounds(s), side).toEqual(bounds(one));
    }
  });

  it('fills the middle exactly, at each tile\'s own size', () => {
    const s = split();
    const { centre } = viewFrame(view(s), s.env);
    const [e, d] = [place(s, 'e'), place(s, 'd')];
    expect(e.index).toBe(0);
    expect(d.index).toBe(0);
    expect(e.box).toEqual(e.slot);
    expect(e.slot.x).toBe(centre.x);
    // To within the pixel that rounding two halves can add.
    expect(Math.abs(d.slot.x + d.slot.w - centre.x - centre.w)).toBeLessThanOrEqual(1);
    expect(d.slot.x - (e.slot.x + e.slot.w)).toBe(8);
    expect(e.slot.h).toBe(centre.h);
    // A tile of the ring still has the whole middle's room, in its own shape.
    const { box, slot } = place(s, 'a');
    expect((box.w * box.h) / (centre.w * centre.h)).toBeCloseTo(1, 2);
    expect(box.w / box.h).toBeCloseTo(slot.w / slot.h, 2);
  });

  it('splits further with each one added', () => {
    const s = add(split(), 'c', 'd', 'bottom');
    sound(s);
    expect(middle(s)).toEqual(['e', 'd', 'c']);
    expect(place(s, 'c').slot.x).toBe(place(s, 'd').slot.x);
    expect(place(s, 'c').slot.y).toBeGreaterThan(place(s, 'd').slot.y);
    expect(place(s, 'e').slot.h).toBeGreaterThan(place(s, 'c').slot.h);
  });

  it('halves the longer side of the one in use when no side is named', () => {
    const s = add(viewing('a', 'b', 'c'), 'a');
    expect(place(s, 'a').slot.x).toBeGreaterThan(place(s, 'c').slot.x);
    const tall = add(run(boot(700, 1200), ...['a', 'b'].map((n) => actions.openWindow(APP(n))),
      actions.setFocusView(true)), 'a');
    expect(place(tall, 'a').slot.y).toBeGreaterThan(place(tall, 'b').slot.y);
    // Asking again for one already there changes nothing, and neither does
    // naming a target that is not in the middle.
    expect(add(s, 'a')).toBe(s);
    expect(add(s, 'b', 'b')).toBe(s);
  });

  it('takes a tile\'s place when let go on its middle', () => {
    const s = split();
    const before = ringed(s);
    const next = add(s, 'b', 'd', 'center');
    sound(next);
    expect(middle(next)).toEqual(['e', 'b']);
    // The one put out sits where the newcomer sat.
    expect(ringed(next)).toEqual(before.map((n) => (n === 'b' ? 'd' : n)));
    expect(focused(next)).toBe('b');
  });

  it('rearranges and swaps the tiles already in it', () => {
    const s = split();
    const below = add(s, 'e', 'd', 'bottom');
    expect(place(below, 'e').slot.y).toBeGreaterThan(place(below, 'd').slot.y);
    const swapped = add(s, 'e', 'd', 'center');
    expect(middle(swapped)).toEqual(['d', 'e']);
    // Where it is already: nothing changes, and a sized divider is kept.
    expect(add(s, 'd', 'e', 'right')).toBe(s);
  });

  it('sends a tile back to the seat asked for, keeping one', () => {
    const s = split();
    const next = send(s, 'd', 1);
    sound(next);
    expect(middle(next)).toEqual(['e']);
    expect(ringed(next)[1]).toBe('d');
    expect(focused(next)).toBe('e');
    expect(send(next, 'e')).toBe(next);
  });
});

describe('a shared middle and the focus', () => {
  it('trades a ring tile with the middle tile in use', () => {
    let s = split();
    s = focus(s, 'e');
    const before = ringed(s);
    s = focus(s, 'b');
    sound(s);
    expect(middle(s)).toEqual(['b', 'd']);
    expect(ringed(s)).toEqual(before.map((n) => (n === 'b' ? 'e' : n)));
  });

  it('moves focus about the middle without moving tiles', () => {
    const s = split();
    const next = focus(s, 'e');
    expect(view(next).order).toEqual(view(s).order);
    const right = run(next, actions.focusDirection('right'));
    expect(focused(right)).toBe('d');
    expect(view(right).order).toEqual(view(s).order);
  });

  it('remembers the tile in use while a floating window has focus', () => {
    let s = add(viewing('a', 'b', 'c', 'd'), 'c', 'd', 'right');
    s = run(focus(s, 'a'), actions.toggleFloating(idOf(s, 'b')));
    s = focus(focus(s, 'd'), 'b');
    s = focus(s, 'c');
    expect(middle(s).sort()).toEqual(['a', 'c']);
  });

  it('keeps focus in the middle when the tile in use goes', () => {
    for (const leave of [
      (id) => actions.closeWindow(id),
      (id) => actions.minimizeWindow(id),
      (id) => actions.moveWindowToWorkspace(id, 2, { follow: false }),
    ]) {
      // b takes e's place, so e, used after d, would be next in line for focus.
      let s = focus(focus(split(), 'e'), 'b');
      expect(middle(s)).toEqual(['b', 'd']);
      s = run(s, leave(s.activeId));
      sound(s);
      expect(middle(s)).toEqual(['d']);
      expect(focused(s)).toBe('d');
    }
  });

  it('puts a new window in the place of the one in use', () => {
    const s = openMany(split(), ['f']);
    sound(s);
    expect(middle(s)).toEqual(['e', 'f']);
    expect(focused(s)).toBe('f');
  });
});

describe('resizing within the middle', () => {
  it('moves its dividers and nothing in the tiling', () => {
    const s = split();
    const [divider, ...others] = select.tileSplits(s);
    expect(others).toHaveLength(0);
    expect(divider.dir).toBe('v');
    for (const action of [
      actions.setSplitRatio(1, divider.path, 0.7),
      actions.resizeTile(idOf(s, 'e'), 'right'),
    ]) {
      const next = run(s, action);
      expect(place(next, 'e').slot.w, action.type).toBeGreaterThan(place(s, 'e').slot.w);
      expect(next.layouts, action.type).toBe(s.layouts);
    }
    const sized = run(s, actions.setSplitRatio(1, '', 0.7));
    expect(place(run(sized, actions.equalizeLayout()), 'e').slot.w).toBe(place(s, 'e').slot.w);
    expect(place(run(s, actions.toggleSplit(idOf(s, 'd'))), 'd').slot.x).toBe(place(s, 'e').slot.x);
    expect(run(s, actions.rotateLayout()).focusViews[1].centre.dir).toBe('h');
  });

  it('trades places with a neighbour from the keyboard', () => {
    const s = split();
    const next = run(s, actions.moveWindowDirection(s.activeId, 'left'));
    expect(middle(next)).toEqual(['d', 'e']);
    expect(next.layouts).toBe(s.layouts);
  });
});

describe('leaving and coming back', () => {
  it('gives the tiling back as it was, and then the same middle', () => {
    const tiled = openMany(boot(), ['a', 'b', 'c', 'd']);
    let s = run(tiled, actions.setFocusView(true));
    s = add(s, 'a', 'd', 'bottom');
    s = run(s, actions.setSplitRatio(1, '', 0.3));
    const was = view(s).centre;

    s = run(s, actions.setFocusView(false));
    expect(bounds(s)).toEqual(bounds(tiled));
    expect(s.layouts).toBe(tiled.layouts);

    s = run(s, actions.setFocusView(true));
    sound(s);
    expect(view(s).centre).toEqual(was);
    expect(focused(s)).toBe('a');
  });

  it('brings a tile focused outside into the place last used', () => {
    let s = run(focus(split(), 'd'), actions.setFocusView(false));
    s = run(focus(s, 'b'), actions.setFocusView(true));
    sound(s);
    expect(middle(s)).toEqual(['e', 'b']);
  });

  it('forgets tiles that have since gone', () => {
    let s = run(split(), actions.setFocusView(false));
    s = run(s, actions.closeWindow(idOf(s, 'd')), actions.setFocusView(true));
    sound(s);
    expect(middle(s)).toHaveLength(1);
  });

  it('keeps one arrangement per workspace', () => {
    let s = split();
    s = openMany(run(s, actions.switchWorkspace(2)), ['f', 'g']);
    s = run(s, actions.setFocusView(true));
    expect(middle(s)).toEqual(['g']);
    s = run(s, actions.switchWorkspace(1));
    expect(middle(s)).toEqual(['e', 'd']);
  });
});

describe('stacks in a shared middle', () => {
  it('close up the middle when two of its slots become one', () => {
    let s = split();
    s = run(s, actions.stackWindows(idOf(s, 'd'), idOf(s, 'e')));
    sound(s);
    expect(middle(s)).toEqual(['d']);
    expect(place(s, 'e')).toBe(place(s, 'd'));
  });
});

describe('what a drag can be dropped on', () => {
  const at = (r, fx, fy) => ({ x: r.x + r.w * fx, y: r.y + r.h * fy });
  const drag = (s, name) => focusDrag(s, idOf(s, name));
  const drop = (s, name, point) => {
    const d = drag(s, name);
    const aim = focusAim(d, point);
    return { picture: focusShow(d, aim), after: run(s, ...focusCommit(d, aim)) };
  };

  it('splits a middle tile on each side, and the preview is what is kept', () => {
    const s = viewing('a', 'b', 'c', 'd', 'e');
    const { slot } = place(s, 'e');
    for (const [fx, fy, side] of [[0.15, 0.5, 'left'], [0.85, 0.5, 'right'], [0.5, 0.15, 'top'], [0.5, 0.85, 'bottom']]) {
      const { picture, after } = drop(s, 'b', at(slot, fx, fy));
      expect(middle(after), side).toEqual(side === 'left' || side === 'top' ? ['b', 'e'] : ['e', 'b']);
      expect(picture.places.get(idOf(s, 'e')).slot, side).toBeDefined();
      // The small tile in hand stays in its seat until the release.
      expect(picture.places.has(idOf(s, 'b')), side).toBe(false);
      const half = side === 'left' || side === 'right' ? 'w' : 'h';
      expect(picture.slot[half], side).toBeLessThan(slot[half] / 1.9);
    }
  });

  it('replaces on the middle of a tile', () => {
    const s = viewing('a', 'b', 'c');
    const { slot } = place(s, 'c');
    const { picture, after } = drop(s, 'a', at(slot, 0.5, 0.5));
    expect(picture.label).toBe('Replace');
    expect(picture.onto).toEqual(slot);
    expect(middle(after)).toEqual(['a']);
  });

  it('does nothing with a small tile let go round the ring', () => {
    const s = split();
    const d = drag(s, 'a');
    const aim = focusAim(d, at(place(s, 'b').slot, 0.5, 0.5));
    // Another target may claim the sides of the screen; the middle does not.
    if (aim) expect(focusShow(d, aim).onto).toBeUndefined();
  });

  it('sends a middle tile back when let go outside the middle', () => {
    const s = split();
    const outside = at(place(s, 'a').slot, 0.5, 0.5);
    const { picture, after } = drop(s, 'd', outside);
    expect(picture.note).toBe('to the ring');
    // The other closes up over it while it is in hand.
    expect(picture.places.get(idOf(s, 'e')).slot).toEqual(viewFrame(view(s), s.env).centre);
    expect(middle(after)).toEqual(['e']);
    expect(ringed(after)).toContain('d');
  });

  it('offers a strip when there is no ring left to drop on', () => {
    const s = add(viewing('a', 'b'), 'a', 'b', 'right');
    const d = drag(s, 'a');
    const { strip } = focusShow(d, null);
    expect(strip).not.toBeNull();
    const { picture, after } = drop(s, 'a', at(strip, 0.5, 0.5));
    expect(picture.stripOn).toBe(true);
    expect(middle(after)).toEqual(['b']);
  });

  it('trades the only middle tile with a small one it is dropped on', () => {
    const s = viewing('a', 'b', 'c');
    const small = ringed(s)[0];
    const { picture, after } = drop(s, 'c', at(place(s, small).slot, 0.5, 0.5));
    expect(picture.label).toBe('Swap');
    expect(middle(after)).toEqual([small]);
  });

  it('is nowhere under a floating window', () => {
    let s = viewing('a', 'b', 'c');
    s = run(focus(s, 'a'), actions.toggleFloating(idOf(s, 'a')));
    s = focus(s, 'c');
    const floater = s.windows.find((w) => w.appId === 'a').b;
    expect(focusAim(drag(s, 'b'), at(floater, 0.5, 0.5))).toBeNull();
  });

  it('cannot start without a view, a tile or a clear screen', () => {
    const tiled = openMany(boot(), ['a', 'b']);
    expect(drag(tiled, 'a')).toBeNull();
    const s = viewing('a', 'b');
    expect(drag(s, 'a')).not.toBeNull();
    expect(drag(run(s, actions.openLauncher()), 'a')).toBeNull();
    expect(drag(run(s, actions.toggleMaximizeWindow(s.activeId)), 'a')).toBeNull();
    expect(drag(run(s, actions.toggleFloating(idOf(s, 'a'))), 'a')).toBeNull();
  });
});
