/**
 * Which side of the focus view each small tile is on, once the user has said.
 *
 *   view.sides = { [slotId]: 'top' | 'right' | 'bottom' | 'left' }
 *
 * Absent while the ring arranges itself. Along a side the tiles keep the order
 * view.order has them in. Keyed by slot rather than by place, so the middle can
 * be split and traded without knowing about this: keepSides() hands the places
 * on afterwards.
 */

import { TB } from '../utils/constants.js';
import * as bsp from './layout/bsp.js';
import { LABEL_H, SIDES, sidedRing, within } from './layout/sides.js';
import { ringOf, arranged } from './focusCentre.js';

export { SIDES };

/** About how many fit along a side, to deal a newcomer to the emptiest one. */
const HOLDS = { right: 3, left: 3, bottom: 5, top: 5 };
/** How far in from the screen's edge a side can be asked for, as a share. */
const EDGE_SHARE = 0.07;
const EDGE_MIN = 28;
const EDGE_MAX = 96;

const areaOf = ({ viewport }) => ({ x: 0, y: TB, w: viewport.w, h: viewport.h - TB });

/** The custom ring's geometry: the middle, and a slot for each of `ids`. */
export const sideFrame = (view, env, ids) =>
  sidedRing(areaOf(env), env.gap, ids.map((id) => view.sides[id] ?? 'right'));

/** Which side of the middle a slot lies on. Rows own the corners. */
function sideOf(slot, centre) {
  if (slot.y + slot.h <= centre.y + 1) return 'top';
  if (slot.y >= centre.y + centre.h - 1) return 'bottom';
  return slot.x + slot.w <= centre.x + 1 ? 'left' : 'right';
}

/**
 * The ring by side, each in the order it reads: left to right, top to bottom.
 *
 * @param {object} frame - viewFrame() of this view
 */
export function bySide(view, frame) {
  const sides = Object.fromEntries(SIDES.map((side) => [side, []]));
  const tiles = ringOf(view).map((id, i) => ({ id, slot: frame.slots[i] }));
  // The automatic ring goes round the clock, so there read them off the screen.
  if (!view.sides) tiles.sort((a, b) => a.slot.x - b.slot.x || a.slot.y - b.slot.y);
  for (const { id, slot } of tiles) {
    sides[view.sides?.[id] ?? sideOf(slot, frame.centre)].push(id);
  }
  return sides;
}

/** Where a tile of the ring is: {side, index}, or null if it is not on it. */
export function placeOf(view, frame, id) {
  const sides = bySide(view, frame);
  const side = SIDES.find((s) => sides[s].includes(id));
  return side ? { side, index: sides[side].indexOf(id) } : null;
}

/**
 * A tile of the ring put on a side, `index` along it (the end if left out).
 * The first move fixes every other tile where it is now. The view itself when
 * nothing would move.
 */
export function moveTile(view, frame, id, side, index = Infinity) {
  const from = placeOf(view, frame, id);
  if (!from || !SIDES.includes(side)) return view;
  const sides = bySide(view, frame);
  const along = sides[side].filter((other) => other !== id);
  const to = Math.max(0, Math.min(index, along.length));
  if (side === from.side && to === from.index) return view;

  sides[from.side] = sides[from.side].filter((other) => other !== id);
  along.splice(to, 0, id);
  sides[side] = along;

  const ring = SIDES.flatMap((s) => sides[s]);
  // Those remembered for tiles now in the middle are left as they were.
  const kept = { ...view.sides };
  for (const s of SIDES) for (const tile of sides[s]) kept[tile] = s;
  return { ...view, order: [...view.order.slice(0, -ring.length), ...ring], sides: kept };
}

/**
 * The whole ring dealt along a row and a column, in proportion to their
 * lengths, so that a tile gets much the same room on either. A tile already on
 * one of the two tends to stay there. The view itself when nothing would move.
 *
 * @param {string[]} preset - [row, column], such as ['top', 'left']
 */
export function arrangeOn(view, frame, env, [row, column]) {
  const sides = bySide(view, frame);
  const others = SIDES.filter((s) => s !== row && s !== column);
  const ring = [row, ...others, column].flatMap((s) => sides[s]);
  if (!ring.length) return view;

  const { w, h } = within(areaOf(env), env.gap);
  // The column is shorter than the screen by the row's depth, about a fifth.
  const share = Math.round((ring.length * w) / (w + h * 0.8));
  const inRow = Math.max(1, Math.min(ring.length - 1, share));
  const dealt = { [row]: ring.slice(0, inRow), [column]: ring.slice(inRow) };

  const kept = { ...view.sides };
  for (const s of [row, column]) for (const id of dealt[s]) kept[id] = s;
  const order = SIDES.flatMap((s) => dealt[s] ?? []);
  const unmoved = view.sides && ringOf(view).every(
    (id, i) => order[i] === id && view.sides[id] === kept[id],
  );
  if (unmoved) return view;
  return { ...view, order: [...view.order.slice(0, -order.length), ...order], sides: kept };
}

/**
 * A custom arrangement on coming back: the tiles of the ring in the order they
 * were left in, whoever is new to it in the place of whoever has gone.
 */
export function resume(left, view, centre, ids) {
  const was = ringOf(left);
  const fresh = ids.filter((id) => !was.includes(id));
  const ring = was.map((id) => (ids.includes(id) ? id : fresh.shift())).filter(Boolean);
  return keepSides(left, arranged(view, centre, [...ring, ...fresh]));
}

/**
 * What a change of arrangement did, for saying out loud: a sentence per tile
 * that changed side, else per side read in a new order. Nothing when the ring
 * has gained or lost a tile, which is news of another kind.
 *
 * @param {Function} title - the name of a slot
 */
export function describeSides(was, wasFrame, now, nowFrame, title) {
  const ids = ringOf(now);
  if (ringOf(was).length !== ids.length || ringOf(was).some((id) => !ids.includes(id))) return [];
  if (!now.sides) return was.sides ? ['Sides arranged automatically'] : [];
  const before = bySide(was, wasFrame);
  const after = bySide(now, nowFrame);
  const moved = SIDES.flatMap((side) => after[side]
    .filter((id) => !before[side].includes(id))
    .map((id) => `${title(id)} moved to the ${side}`));
  // Several at once is a new arrangement: say where they all are, once.
  if (moved.length > 1) {
    return [`Tiles arranged on the ${SIDES.filter((side) => after[side].length).join(' and ')}`];
  }
  if (moved.length) return moved;
  return SIDES.filter((side) => after[side].join() !== before[side].join())
    .map((side) => `${title(after[side][0])} now first on the ${side}`);
}

/** Back to the ring that arranges itself. */
export function automatic(view) {
  if (!view.sides) return view;
  const rest = { ...view };
  delete rest.sides;
  delete rest.spare;
  return rest;
}

/**
 * What the reducer does with FOCUS_VIEW_SIDE. `id` is any window of the tile;
 * `step` moves it along the side it is on; `preset` arranges the whole ring
 * (arrangeOn); none of side, step and preset means automatic.
 */
export function placeOnSide(view, frame, env, tree, { id, side, index, step, preset }) {
  if (preset) return arrangeOn(view, frame, env, preset);
  if (!side && !step) return automatic(view);
  const slot = ringOf(view).find((s) => {
    const leaf = bsp.find(tree, s);
    return !!leaf && bsp.members(leaf).includes(id);
  });
  if (!slot) return view;
  if (!step) return moveTile(view, frame, slot, side, index);
  const at = placeOf(view, frame, slot);
  return moveTile(view, frame, slot, at.side, Math.max(0, at.index + step));
}

function emptiest(sides, ring) {
  const count = (side) => ring.filter((id) => sides[id] === side).length;
  const fullness = (side) => (count(side) + 1) / HOLDS[side];
  return Object.keys(HOLDS).filter(count)
    .reduce((best, side) => (!best || fullness(side) < fullness(best) ? side : best), null);
}

/**
 * A custom arrangement after the ring has changed: a tile coming into the ring
 * takes the place of one that left it, so trading with the middle moves nothing
 * else. With no place to take it goes back where it was before, else on the
 * emptiest side already in use: no side is opened for it.
 */
export function keepSides(before, after) {
  if (!before?.sides || !after?.sides) return after;
  const was = ringOf(before);
  const now = ringOf(after);
  const gone = was.filter((id) => !now.includes(id));
  const arrived = now.filter((id) => !was.includes(id));
  if (!gone.length && !arrived.length) return after;

  const sides = {};
  for (const id of after.order) if (after.sides[id]) sides[id] = after.sides[id];
  // With the ring empty there is no side in use to go by, so note one.
  const spare = now.length ? after.spare : before.sides[gone[0]];
  const free = [...gone];
  for (const id of arrived) {
    const same = free.findIndex((other) => was.indexOf(other) === now.indexOf(id));
    const [from] = free.splice(Math.max(0, same), 1);
    if (from !== undefined) sides[id] = before.sides[from];
    else sides[id] ??= emptiest(sides, now) ?? spare ?? 'right';
  }
  return spare ? { ...after, sides, spare } : { ...after, sides };
}

/**
 * The side a point asks for, or null if it is the middle's. Anywhere beyond the
 * middle as it stands, and a band along the screen's edge even where the middle
 * reaches it, which is how a side with nothing on it is asked for.
 */
export function sideAt(point, area, centre) {
  if (point.y < centre.y) return 'top';
  if (point.y >= centre.y + centre.h) return 'bottom';
  if (point.x < centre.x) return 'left';
  if (point.x >= centre.x + centre.w) return 'right';
  const band = (length) => Math.min(EDGE_MAX, Math.max(EDGE_MIN, length * EDGE_SHARE));
  const near = [
    ['top', (point.y - area.y) / band(area.h)],
    ['bottom', (area.y + area.h - point.y) / band(area.h)],
    ['left', (point.x - area.x) / band(area.w)],
    ['right', (area.x + area.w - point.x) / band(area.w)],
  ].filter(([, depth]) => depth < 1).sort((a, b) => a[1] - b[1]);
  return near[0]?.[0] ?? null;
}

/** Where a tile let go at a point would go: {side, index}, or null. */
export function dropAt(view, frame, env, id, point) {
  const side = sideAt(point, areaOf(env), frame.centre);
  if (!side) return null;
  const sides = bySide(view, frame);
  // The side's places with this tile on it: the same whichever of them it takes.
  const seats = SIDES.flatMap((s) => Array(
    sides[s].filter((other) => other !== id).length + Number(s === side),
  ).fill(s));
  const { slots } = sidedRing(areaOf(env), env.gap, seats);
  const far = (slot) => Math.hypot(
    point.x - slot.x - slot.w / 2,
    point.y - slot.y - (slot.h + LABEL_H) / 2,
  );
  const along = slots.filter((_, i) => seats[i] === side).map(far);
  return { side, index: along.indexOf(Math.min(...along)) };
}
