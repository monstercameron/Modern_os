import { TB } from './constants.js';

// 2x2 quadrant with gutters
export function qb(slot, view) {
  const pad = 0; // No padding - quadrants should span edge to edge
  const mid = 12; // Gutter between quads
  const availW = view.w - (pad * 2);
  const availH = view.h - (TB + pad * 2);
  const qw = (availW - mid) / 2;
  const qh = (availH - mid) / 2;
  const x0 = pad;
  const x1 = pad + qw + mid;
  const y0 = TB + pad; // Start right after taskbar, no additional padding
  const y1 = TB + pad + qh + mid;
  const idx = slot % 4; // TL, TR, BL, BR
  if (idx === 0) return { x: x0, y: y0, w: qw, h: qh };
  if (idx === 1) return { x: x1, y: y0, w: qw, h: qh };
  if (idx === 2) return { x: x0, y: y1, w: qh ? qw : qw, h: qh }; // guard qh
  return { x: x1, y: y1, w: qw, h: qh };
}

export function bottomRect(view) {
  const fullH = view.h - TB;
  const halfH = fullH / 2;
  const y = TB + halfH; // start at mid
  return { x: 0, y, w: view.w, h: halfH };
}

// geometry for halves/quads
export const halfRects = (view) => ({
  LEFT:   { x: 0, y: TB, w: view.w/2, h: view.h - TB },
  RIGHT:  { x: view.w/2, y: TB, w: view.w/2, h: view.h - TB },
  TOP:    { x: 0, y: TB, w: view.w, h: (view.h - TB)/2 },
  BOTTOM: { x: 0, y: TB + (view.h - TB)/2, w: view.w, h: (view.h - TB)/2 },
});

export const quadRects = (view) => [qb(0, view), qb(1, view), qb(2, view), qb(3, view)];

/** How much of a floating window stays on screen, however far off it is put. */
export const KEEP_ON_SCREEN = 32;

/**
 * A floating window may hang off the sides and the bottom. It may not leave
 * altogether, nor go up under the taskbar, where its title bar could not be had.
 */
export const keepReachable = (b, view) => ({
  ...b,
  x: Math.max(KEEP_ON_SCREEN - b.w, Math.min(b.x, view.w - KEEP_ON_SCREEN)),
  y: Math.max(TB, Math.min(b.y, view.h - KEEP_ON_SCREEN)),
});

/** A window dropped with the middle of its title bar at `p`. */
export const ghostFromPoint = (w, p, view) =>
  keepReachable({ x: p.x - w.b.w / 2, y: p.y - 20, w: w.b.w, h: w.b.h }, view);

/** Keep a rectangle wholly on screen below the taskbar, shrinking it if it must. */
export const clampToView = (b, view) => {
  const w = Math.min(b.w, view.w);
  const h = Math.min(b.h, Math.max(0, view.h - TB));
  return {
    x: Math.max(0, Math.min(b.x, view.w - w)),
    y: Math.max(TB, Math.min(b.y, view.h - h)),
    w,
    h,
  };
};

export const isWhollyOnScreen = (b, view) =>
  b.x >= 0 && b.y >= TB && b.x + b.w <= view.w && b.y + b.h <= view.h;

/**
 * For changes that are not the user moving a window (the screen resizing, a
 * keyboard resize): one that was wholly on screen stays so, and one hung off an
 * edge is left where it is.
 */
export const refit = (next, was, from, to) =>
  (isWhollyOnScreen(was, from) ? clampToView(next, to) : keepReachable(next, to));

/** The middle of the screen below the taskbar, shrunk only if larger than it. */
export const centerInView = (b, view) => {
  const w = Math.min(b.w, view.w);
  const h = Math.min(b.h, Math.max(0, view.h - TB));
  return { x: Math.round((view.w - w) / 2), y: Math.round(TB + (view.h - TB - h) / 2), w, h };
};
