/**
 * Focus view geometry while the ring arranges itself: one large slot in the
 * middle and a ring of tiles round it.
 *
 * Decided here is which sides are used and how many each holds, by dealing
 * miniatures of the middle's proportions round it; sides.js then lays the sides
 * out, as it does for sides the user chose.
 */

import { LABEL_H, within, strips } from './sides.js';

export { LABEL_H };
/** The largest a miniature is dealt at against the middle one. */
const MAX_SCALE = 1 / 3;
const SMALLEST_SCALE = 0.02;
/** A side is not used where a miniature on it would be smaller than this. */
const MIN_W = 110;
const MIN_H = 80;
/** Squeezed shorter than this, the miniatures take all four sides after all. */
const CRAMPED_H = 40;
const ALL_ROUND = ['top', 'right', 'bottom', 'left'];

const isColumn = (side) => side === 'left' || side === 'right';

/** The ways a ring of `count` may be arranged on a screen of this shape. */
function arrangements(count, { w, h }) {
  const wide = w >= h;
  const pair = wide ? ['left', 'right'] : ['top', 'bottom'];
  let wanted = [pair];
  if (count === 1) wanted = wide ? [['right'], ['bottom']] : [['bottom'], ['right']];
  if (count >= 4) wanted = [ALL_ROUND, pair];
  const typical = (length) => (length * MAX_SCALE) / (1 + 2 * MAX_SCALE);
  const readable = (side) => (isColumn(side) ? typical(w) >= MIN_W : typical(h) >= MIN_H);
  const usable = wanted.map((sides) => sides.filter(readable)).filter((sides) => sides.length);
  return usable.length ? usable : [[wide ? 'right' : 'bottom']];
}

/** The middle rectangle, miniature size and room per side at one scale. */
function frame(area, gap, sides, scale) {
  const used = (side) => sides.includes(side);
  const columns = Number(used('left')) + Number(used('right'));
  const rows = Number(used('top')) + Number(used('bottom'));
  const w = Math.max(1, area.w - columns * gap) / (1 + columns * scale);
  const h = Math.max(1, area.h - rows * (LABEL_H + gap)) / (1 + rows * scale);
  const thumb = { w: w * scale, h: h * scale };
  const middle = {
    x: area.x + (used('left') ? thumb.w + gap : 0),
    y: area.y + (used('top') ? thumb.h + LABEL_H + gap : 0),
    w,
    h,
  };
  // Rows run the full width, corners included; columns sit between them.
  const room = (side) => (isColumn(side)
    ? Math.floor((h + gap) / (thumb.h + LABEL_H + gap))
    : Math.floor((area.w + gap) / (thumb.w + gap)));
  return { sides, middle, thumb, room };
}

/** How many miniatures each side holds, filled evenly; null if they do not fit. */
function share(count, sides, room) {
  const held = Object.fromEntries(sides.map((side) => [side, 0]));
  const fullness = (side) => (held[side] + 1) / room(side);
  for (let i = 0; i < count; i += 1) {
    const free = sides.filter((side) => held[side] < room(side));
    if (!free.length) return null;
    held[free.reduce((best, side) => (fullness(side) < fullness(best) ? side : best))] += 1;
  }
  return held;
}

/** The largest scale at which `count` miniatures fit on these sides. */
function fit(count, area, gap, sides) {
  for (let scale = MAX_SCALE; scale >= SMALLEST_SCALE; scale -= 0.005) {
    const shape = frame(area, gap, sides, scale);
    const held = share(count, sides, shape.room);
    if (held) return { ...shape, held };
  }
  return null;
}

/** The arrangement with the biggest miniatures; the first, unless clearly beaten. */
function arrange(count, area, gap) {
  const size = ({ thumb }) => thumb.w * thumb.h;
  const biggest = (options) => options
    .map((sides) => fit(count, area, gap, sides))
    .filter(Boolean)
    .reduce((best, next) => (!best || size(next) > size(best) * 1.02 ? next : best), null);

  let chosen = biggest(arrangements(count, area));
  if (!chosen || chosen.thumb.h < CRAMPED_H) {
    chosen = biggest(chosen ? [chosen.sides, ALL_ROUND] : [ALL_ROUND]);
  }
  if (chosen) return chosen;
  // More than would fit as miniatures: deal them round evenly.
  const held = Object.fromEntries(ALL_ROUND.map((side, i) => [
    side, Math.floor(count / 4) + (i < count % 4 ? 1 : 0),
  ]));
  return { ...frame(area, gap, ALL_ROUND, SMALLEST_SCALE), held };
}

/**
 * A column's tiles run from the top row to the bottom one, so a tile alone on a
 * side would be a pillar. A row that can spare one gives it.
 */
function level(held) {
  const counts = { top: 0, right: 0, bottom: 0, left: 0, ...held };
  for (const column of ['right', 'left']) {
    const row = counts.top >= counts.bottom ? 'top' : 'bottom';
    if (counts[column] === 1 && counts[row] > 2) {
      counts[row] -= 1;
      counts[column] += 1;
    }
  }
  return counts;
}

/**
 * @param {{x:number,y:number,w:number,h:number}} bounds - the tiling area
 * @param {number} gap
 * @param {number} count - miniatures wanted
 * @returns {{centre: object, slots: object[]}} the slots go round the middle
 */
export function ring(bounds, gap, count) {
  const area = within(bounds, gap);
  if (count <= 0) return { centre: area, slots: [] };

  const { sides, held } = arrange(count, area, gap);
  const { centre, slots: { top, right, bottom, left } } = strips(area, gap, level(held));
  // With both rows and columns in use the order goes round the clock.
  const clockwise = sides.some(isColumn) && sides.some((side) => !isColumn(side));
  const slots = clockwise
    ? [...top, ...right, ...bottom.reverse(), ...left.reverse()]
    : [...top, ...left, ...right, ...bottom];

  return { centre, slots };
}
