import { describe, it, expect } from 'vitest';
import { LABEL_H, SIDES, sidedRing, within } from './sides.js';
import { ring } from './ring.js';

/** Focus view geometry: one gap everywhere and every outer edge in line. */

const boundsOf = (w, h) => ({ x: 0, y: 40, w, h });
const seatsOf = (spec) => Object.entries(spec).flatMap(([side, n]) => Array(n).fill(side));

/** A tile with its name strip. */
const cell = (slot) => ({ ...slot, h: slot.h + LABEL_H });
const right = (r) => r.x + r.w;
const bottom = (r) => r.y + r.h;
const shareY = (a, b) => a.y < bottom(b) && b.y < bottom(a);
const shareX = (a, b) => a.x < right(b) && b.x < right(a);

/** Everything that is wrong with the spacing of a layout; empty when tidy. */
function faults({ centre, slots }, bounds, gap) {
  const area = within(bounds, gap);
  const all = [centre, ...slots.map(cell)];
  const found = [];
  all.forEach((a, i) => {
    const across = all.filter((b) => b.x >= right(a) && shareY(a, b)).map((b) => b.x - right(a));
    const below = all.filter((b) => b.y >= bottom(a) && shareX(a, b)).map((b) => b.y - bottom(a));
    // The nearest thing each way is exactly a gap off, or there is only the edge.
    if (across.length && Math.min(...across) !== gap) found.push(`${i}: ${Math.min(...across)} across`);
    if (below.length && Math.min(...below) !== gap) found.push(`${i}: ${Math.min(...below)} down`);
    if (!across.length && right(a) !== right(area)) found.push(`${i}: stops short on the right`);
    if (!below.length && bottom(a) !== bottom(area)) found.push(`${i}: stops short at the bottom`);
    if (!all.some((b) => right(b) <= a.x && shareY(a, b)) && a.x !== area.x) found.push(`${i}: off the left`);
    if (!all.some((b) => bottom(b) <= a.y && shareX(a, b)) && a.y !== area.y) found.push(`${i}: off the top`);
    all.slice(i + 1).forEach((b, j) => {
      if (shareX(a, b) && shareY(a, b)) found.push(`${i} overlaps ${i + j + 1}`);
    });
  });
  return found;
}

const SCREENS = [[1380, 1225], [1200, 1060], [1920, 1040], [3840, 2120], [1280, 760], [900, 400], [800, 1200], [390, 800]];

describe('one gap, and every edge in line', () => {
  const MIXES = [
    ['top', 'left'], ['top', 'right'], ['bottom', 'left'], ['bottom', 'right'], ['left', 'right'],
    ['top', 'bottom'], ['top'], ['right'], ['bottom'], ['left'], ['top', 'left', 'right'], SIDES,
  ];

  for (const [w, h] of SCREENS) {
    it(`holds for chosen sides at ${w}x${h}`, () => {
      for (const mix of MIXES) {
        for (const count of [1, 2, 3, 4, 6, 9, 10, 15, 20]) {
          for (const gap of [4, 8, 16]) {
            const seats = Array.from({ length: count }, (_, i) => mix[i % mix.length]);
            const shape = sidedRing(boundsOf(w, h), gap, seats);
            expect(faults(shape, boundsOf(w, h), gap), `${count} on ${mix}, gap ${gap}`).toEqual([]);
          }
        }
      }
    });

    it(`holds for the automatic ring at ${w}x${h}`, () => {
      for (let count = 1; count <= 22; count += 1) {
        const shape = ring(boundsOf(w, h), 8, count);
        expect(shape.slots, `${count}`).toHaveLength(count);
        expect(faults(shape, boundsOf(w, h), 8), `${count}`).toEqual([]);
      }
    });
  }

  it('shares a side evenly, to within a pixel', () => {
    const { centre, slots } = sidedRing(boundsOf(1383, 1231), 8, seatsOf({ top: 7, left: 3 }));
    const spread = (list) => Math.max(...list) - Math.min(...list);
    expect(spread(slots.slice(0, 7).map((s) => s.w))).toBeLessThanOrEqual(1);
    expect(spread(slots.slice(7).map((s) => s.h))).toBeLessThanOrEqual(1);
    expect(slots[0].x).toBe(8);
    expect(right(slots[6])).toBe(1375);
    // The column starts under the row and ends with the middle.
    expect(slots[7].y).toBe(centre.y);
    expect(bottom(cell(slots[9]))).toBe(bottom(centre));
  });
});

describe('six along the top and four down the left', () => {
  const bounds = boundsOf(1380, 1225);
  const { centre, slots } = sidedRing(bounds, 8, seatsOf({ top: 6, left: 4 }));
  const [top, left] = [slots.slice(0, 6), slots.slice(6)];

  it('spans the screen along the top, the corner with it', () => {
    expect(top[0]).toMatchObject({ x: 8, y: 48 });
    expect(right(top[5])).toBe(1372);
    expect(new Set(top.map((s) => s.y)).size).toBe(1);
  });

  it('runs the column from under the row to the foot of the middle', () => {
    expect(left[0].y).toBe(bottom(cell(top[0])) + 8);
    expect(bottom(cell(left[3]))).toBe(1257);
    expect(bottom(centre)).toBe(1257);
  });

  it('lines the column up with the first tile of the row', () => {
    for (const s of left) expect([s.x, s.w]).toEqual([top[0].x, top[0].w]);
    expect(centre.x).toBe(top[1].x);
  });

  it('keeps tiles wide along the top and no taller than wide down the side', () => {
    for (const s of top) expect(s.w / s.h).toBeGreaterThan(1.1);
    for (const s of left) expect(s.w / s.h).toBeGreaterThanOrEqual(1);
  });
});

describe('how deep a side is', () => {
  it('takes more lanes rather than make tiles too small to read', () => {
    const { slots } = sidedRing(boundsOf(1400, 860), 8, seatsOf({ left: 14 }));
    expect(new Set(slots.map((s) => s.x)).size).toBe(2);
    for (const s of slots) {
      expect(s.w).toBeGreaterThanOrEqual(110);
      expect(s.h).toBeGreaterThanOrEqual(80);
    }
  });

  it('does not leave a tile alone on a side of the automatic ring where a row can spare one', () => {
    const { centre, slots } = ring(boundsOf(1380, 1225), 8, 8);
    const beside = slots.filter((s) => s.y >= centre.y && s.y < bottom(centre));
    expect(beside).toHaveLength(4);
  });
});
