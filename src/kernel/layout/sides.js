/**
 * Focus view geometry: a large middle and a strip of small tiles along any of
 * its four sides, for sides the user chose and for the ring that arranges
 * itself (ring.js) alike.
 *
 * One gap everywhere: between tiles, between a tile and the middle, and at the
 * edges. Rows run the full width, so the corners are theirs; columns stand
 * beside the middle, level with it. The tiles along a side share its whole
 * length evenly, so every outer edge lines up. A tile is a slot, for the
 * picture, with a strip under it for its name.
 */

/** Height of the name strip under each tile. */
export const LABEL_H = 22;
export const SIDES = ['top', 'right', 'bottom', 'left'];

/** A tile's picture, wide over tall, where its shape is free to choose. */
const SHAPE = 1.2;
/** Stretched no wider than this to line a column up with the tiles of a row. */
const WIDEST = 1.8;
/** The most of the screen one strip takes for the sake of its shape... */
const ROW_SHARE = 0.19;
const COLUMN_SHARE = 0.2;
/** ...and what the middle keeps, however many tiles there are. */
const MIDDLE_SHARE = 0.45;
/** A side takes another lane while its pictures would be smaller than this. */
const MIN_W = 110;
const MIN_H = 80;
const MAX_LANES = 12;
/** Opposite strips this close in depth are drawn alike. */
const ALIKE = 1.35;
/** The smallest a tile may be: along its side, and across it. */
const ROW = { along: MIN_W, across: MIN_H + LABEL_H };
const COLUMN = { along: MIN_H + LABEL_H, across: MIN_W };

const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

/** The length of each of `n` equal parts, a gap between them. */
const share = (length, n, gap) => (length - (n - 1) * gap) / n;
/** Where the i-th of them starts, in whole pixels, so that no gap is rounded. */
const edge = (i, n, length, gap) => Math.round((i * (length + gap)) / n);
const part = (i, n, length, gap) => {
  const at = edge(i, n, length, gap);
  return { at, size: Math.max(1, edge(i + 1, n, length, gap) - gap - at) };
};

/** The fewest lanes that make a side's tiles as near readable as they can be. */
function lanesFor(count, length, budget, least, gap) {
  let lanes = 1;
  let best = -Infinity;
  for (let n = 1; n <= Math.min(count, MAX_LANES); n += 1) {
    const score = Math.min(
      1,
      share(budget, n, gap) / least.across,
      share(length, Math.ceil(count / n), gap) / least.along,
    );
    if (score > best + 0.02) {
      lanes = n;
      best = score;
    }
  }
  return lanes;
}

/** A row's lanes and their depth (strip included), or null for an empty side. */
function rowStrip(count, area, budget, gap) {
  if (!count) return null;
  const lanes = lanesFor(count, area.w, budget, ROW, gap);
  const each = Math.ceil(count / lanes);
  // Being readable comes before keeping to the share, within the budget.
  const most = Math.min(Math.max(area.h * ROW_SHARE, ROW.across), share(budget, lanes, gap));
  const wanted = share(area.w, each, gap) / SHAPE + LABEL_H;
  const depth = Math.floor(clamp(wanted, Math.min(ROW.across, most), most));
  return { count, lanes, each, depth: Math.max(LABEL_H + 1, depth) };
}

/**
 * A column's lanes and their width. Where there is a row, the column is as wide
 * as a whole number of the row's tiles if it can be, so that its edge and
 * theirs make one line. `fromEnd` is for the column on the right.
 */
function columnStrip(count, area, length, budget, row, gap, fromEnd) {
  if (!count) return null;
  const lanes = lanesFor(count, length, budget, COLUMN, gap);
  const picture = Math.max(1, share(length, Math.ceil(count / lanes), gap) - LABEL_H);
  const most = Math.min(Math.max(area.w * COLUMN_SHARE, COLUMN.across), share(budget, lanes, gap));
  const least = Math.min(COLUMN.across, most);
  const wanted = clamp(picture * SHAPE, least, most);

  const lined = Array.from({ length: row?.each ?? 0 }, (_, i) => (fromEnd
    ? area.w - edge(row.each - i - 1, row.each, area.w, gap)
    : edge(i + 1, row.each, area.w, gap) - gap
  )).filter((w) => w >= least && w <= most && w <= picture * WIDEST);
  const off = (w) => Math.abs(Math.log(w / wanted));
  const depth = lined.length
    ? lined.reduce((best, w) => (off(w) < off(best) ? w : best))
    : Math.floor(wanted);
  return { count, lanes, depth: Math.max(1, depth) };
}

function alike(a, b) {
  if (!a || !b) return;
  const low = Math.min(a.depth, b.depth);
  const high = Math.max(a.depth, b.depth);
  // A pixel apart is rounding, and each is in line with its row's edges.
  if (high - low <= 1 || high > low * ALIKE) return;
  a.depth = low;
  b.depth = low;
}

const thickness = (strip, gap) => (strip
  ? strip.lanes * strip.depth + (strip.lanes - 1) * gap : 0);

/** Each lane of a row shares the full width; the first lanes hold any extra. */
function rowSlots(strip, area, y, gap) {
  if (!strip) return [];
  const { count, lanes, depth } = strip;
  return Array.from({ length: lanes }, (_, lane) => {
    const held = Math.floor(count / lanes) + Number(lane < count % lanes);
    return Array.from({ length: held }, (__, i) => {
      const { at, size } = part(i, held, area.w, gap);
      return { x: area.x + at, y: y + lane * (depth + gap), w: size, h: depth - LABEL_H };
    });
  }).flat();
}

/** Each lane of a column shares its height; the tiles are dealt across them. */
function columnSlots(strip, level, x, gap) {
  if (!strip) return [];
  const { count, lanes, depth } = strip;
  return Array.from({ length: count }, (_, i) => {
    const lane = i % lanes;
    const { at, size } = part(Math.floor(i / lanes), Math.ceil((count - lane) / lanes), level.h, gap);
    return { x: x + lane * (depth + gap), y: level.y + at, w: depth, h: Math.max(1, size - LABEL_H) };
  });
}

/** A screen's tiling area inside its outer gap. */
export const within = (bounds, gap) => ({
  x: bounds.x + gap, y: bounds.y + gap, w: bounds.w - gap * 2, h: bounds.h - gap * 2,
});

/**
 * @param {{x:number,y:number,w:number,h:number}} area - inside the outer gap
 * @param {number} gap
 * @param {object} counts - how many tiles each side holds
 * @returns {{centre: object, slots: object}} the slots by side, each in the
 *          order it reads: left to right, then top to bottom
 */
export function strips(area, gap, counts) {
  const budget = (length, a, b) => (length * (1 - MIDDLE_SHARE)) / (Number(!!a) + Number(!!b) || 1) - gap;
  const inset = (strip) => (strip ? thickness(strip, gap) + gap : 0);

  const tall = budget(area.h, counts.top, counts.bottom);
  const top = rowStrip(counts.top, area, tall, gap);
  const bottom = rowStrip(counts.bottom, area, tall, gap);
  alike(top, bottom);
  const level = { y: area.y + inset(top), h: Math.max(1, area.h - inset(top) - inset(bottom)) };

  const wide = budget(area.w, counts.left, counts.right);
  const column = (count, fromEnd) => columnStrip(
    count, area, level.h, wide, top ?? bottom, gap, fromEnd,
  );
  const left = column(counts.left, false);
  const right = column(counts.right, true);
  alike(left, right);

  return {
    centre: {
      x: area.x + inset(left),
      y: level.y,
      w: Math.max(1, area.w - inset(left) - inset(right)),
      h: level.h,
    },
    slots: {
      top: rowSlots(top, area, area.y, gap),
      right: columnSlots(right, level, area.x + area.w - thickness(right, gap), gap),
      bottom: rowSlots(bottom, area, area.y + area.h - thickness(bottom, gap), gap),
      left: columnSlots(left, level, area.x, gap),
    },
  };
}

/**
 * @param {{x:number,y:number,w:number,h:number}} bounds - the tiling area
 * @param {number} gap
 * @param {string[]} seats - the side of each tile, in order
 * @returns {{centre: object, slots: object[]}} a slot for each seat, in order
 */
export function sidedRing(bounds, gap, seats) {
  const counts = Object.fromEntries(SIDES.map((side) => [side, seats.filter((s) => s === side).length]));
  const { centre, slots } = strips(within(bounds, gap), gap, counts);
  const taken = Object.fromEntries(SIDES.map((side) => [side, 0]));
  return { centre, slots: seats.map((side) => slots[side][taken[side]++]) };
}
