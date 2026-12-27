import { describe, it, expect } from 'vitest';
import { detectSnapZone, getSnapZones, SNAP_ZONES, SNAP_EDGE, SNAP_CORNER } from './snapZones.js';
import { TB } from './constants.js';

const W = 1280;
const PAGE_H = 800;
const H = PAGE_H - TB;
const at = (x, y) => detectSnapZone(x, y, W, H);
const MID_Y = 400;

describe('snap zones in page coordinates', () => {
  it('wait for the pointer to reach a side of the screen', () => {
    expect(at(SNAP_EDGE, MID_Y)).toBe(SNAP_ZONES.LEFT);
    expect(at(SNAP_EDGE + 1, MID_Y)).toBe(SNAP_ZONES.NONE);
    expect(at(W - SNAP_EDGE, MID_Y)).toBe(SNAP_ZONES.RIGHT);
    expect(at(W - SNAP_EDGE - 1, MID_Y)).toBe(SNAP_ZONES.NONE);
    expect(at(W / 2, PAGE_H - SNAP_EDGE)).toBe(SNAP_ZONES.BOTTOM);
    expect(at(W / 2, PAGE_H - SNAP_EDGE - 1)).toBe(SNAP_ZONES.NONE);
    expect(at(W / 2, SNAP_EDGE)).toBe(SNAP_ZONES.TOP);
    expect(at(W / 2, SNAP_EDGE + 1)).toBe(SNAP_ZONES.NONE);
  });

  it('leave a window pushed up against the taskbar alone', () => {
    expect(at(W / 2, TB - 5)).toBe(SNAP_ZONES.NONE);
    expect(at(W / 2, TB + 20)).toBe(SNAP_ZONES.NONE);
  });

  it('count a pointer past a side as on it', () => {
    expect(at(-50, MID_Y)).toBe(SNAP_ZONES.LEFT);
    expect(at(W + 50, MID_Y)).toBe(SNAP_ZONES.RIGHT);
    expect(at(W / 2, -50)).toBe(SNAP_ZONES.TOP);
    expect(at(W / 2, PAGE_H + 50)).toBe(SNAP_ZONES.BOTTOM);
  });

  it('give a quarter to an edge hit near a corner, along either side', () => {
    expect(at(0, TB + SNAP_CORNER)).toBe(SNAP_ZONES.TOP_LEFT);
    expect(at(0, TB + SNAP_CORNER + 1)).toBe(SNAP_ZONES.LEFT);
    expect(at(SNAP_CORNER, 0)).toBe(SNAP_ZONES.TOP_LEFT);
    expect(at(SNAP_CORNER + 1, 0)).toBe(SNAP_ZONES.TOP);
    expect(at(W, TB + SNAP_CORNER)).toBe(SNAP_ZONES.TOP_RIGHT);
    expect(at(W - SNAP_CORNER, 0)).toBe(SNAP_ZONES.TOP_RIGHT);
    expect(at(0, PAGE_H - SNAP_CORNER)).toBe(SNAP_ZONES.BOTTOM_LEFT);
    expect(at(SNAP_CORNER, PAGE_H - 1)).toBe(SNAP_ZONES.BOTTOM_LEFT);
    expect(at(W - 1, PAGE_H - SNAP_CORNER)).toBe(SNAP_ZONES.BOTTOM_RIGHT);
    expect(at(W - SNAP_CORNER, PAGE_H - 1)).toBe(SNAP_ZONES.BOTTOM_RIGHT);
  });

  it('give nothing near a corner that touches neither side', () => {
    for (const [x, y] of [[40, TB + 40], [W - 40, TB + 40], [40, PAGE_H - 40], [W - 40, PAGE_H - 40]]) {
      expect(at(x, y)).toBe(SNAP_ZONES.NONE);
    }
  });

  it('draws every area on the screen, even on a small one', () => {
    for (const [w, h] of [[W, H], [360, 320], [20, 20]]) {
      for (const { areas } of Object.values(getSnapZones(w, h))) {
        for (const a of areas) {
          expect(a.width).toBeGreaterThanOrEqual(0);
          expect(a.height).toBeGreaterThanOrEqual(0);
          expect(a.x).toBeGreaterThanOrEqual(0);
          expect(a.y).toBeGreaterThanOrEqual(0);
          expect(a.x + a.width).toBeLessThanOrEqual(w);
          expect(a.y + a.height).toBeLessThanOrEqual(TB + h);
        }
      }
    }
  });
});
