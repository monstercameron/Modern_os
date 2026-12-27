/**
 * Dragging a tile in the focus view: what it can be dropped on, what a drag
 * over each place shows, and what a release there does.
 *
 * Pure; the gesture is features/wm/tileDrag.js. Everything is judged against
 * the view as it was drawn when the drag began, less the tile in hand, so
 * nothing moves from under the pointer while aiming.
 *
 * DROP_TARGETS is the one list of places, asked in order. To add a kind:
 *   hit(drag, point)  -> a drop (any object), or null to pass
 *   show(drag, drop)  -> { places?, slot?, onto?, stripOn?, label?, note? }
 *                        `places`: window id -> { index, box, slot }
 *   commit(drag, drop) -> the actions a release dispatches
 */

import * as bsp from './layout/bsp.js';
import { paneAt, zoneAt } from './layout/drop.js';
import { placeInFocus, sendToFocusRing, putOnSide } from './actions.js';
import { participatesInLayout } from './windowState.js';
import { viewFrame, viewPlaces, centreBounds, around } from './focusView.js';
import { dropAt, moveTile } from './focusArrange.js';
import { placeInCentre, sendToRing, ringOf } from './focusCentre.js';
import { TB, SN } from '../utils/constants.js';

/** Depth of the edge that takes a tile back when there is no ring to drop on. */
const STRIP = 96;

const inside = (r, p) => !!r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

/** What a drag of this window has to work with, or null if it cannot be dragged. */
export function focusDrag(state, id) {
  const ws = state.workspaces.current;
  const view = state.focusViews[ws];
  const win = state.windows.find((w) => w.id === id);
  if (!view || !win || win.ws !== ws || !participatesInLayout(win) || state.launcherOpen) return null;
  // Under a fullscreen window there is nowhere visible to drop.
  if (state.windows.some((w) => w.ws === ws && !w.m && w.sn === SN.FULL)) return null;
  const tree = state.layouts[ws];
  const slot = bsp.find(tree, id)?.id;
  if (!slot) return null;

  const { env } = state;
  const frame = viewFrame(view, env);
  const inCentre = bsp.has(view.centre, slot);
  // The middle's tiles close up over one lifted out of it.
  const rest = inCentre ? bsp.remove(view.centre, slot) : view.centre;
  const tiles = centreBounds(rest, frame.centre, env.gap);
  return { state, id, slot, inCentre, view, tree, env, frame, tiles };
}

/** Places, by window id, for middle slots at these rectangles. */
function middlePlaces(drag, rects, shared) {
  const places = new Map();
  for (const [slot, rect] of rects) {
    const place = { index: 0, box: rect, slot: rect, shared };
    for (const member of bsp.members(bsp.find(drag.tree, slot))) places.set(member, place);
  }
  return places;
}

/** For a middle tile when the middle has everything, so there is no ring. */
function strip({ inCentre, frame, env }) {
  if (!inCentre || frame.held < 2 || frame.slots.length) return null;
  const { w, h } = env.viewport;
  return w >= h - TB
    ? { x: w - STRIP, y: TB, w: STRIP, h: h - TB }
    : { x: 0, y: h - STRIP, w, h: STRIP };
}

const toStrip = {
  hit: (drag, point) => (inside(strip(drag), point) ? {} : null),
  show: () => ({ stripOn: true, note: 'to the ring' }),
  commit: (drag) => [sendToFocusRing(drag.id)],
};

/** A side of a middle tile shares its space; its middle takes its place. */
const onCentreTile = {
  hit({ tiles, env }, point) {
    const targetId = paneAt(tiles, point, env.gap);
    return targetId ? { targetId, zone: zoneAt(tiles.get(targetId), point) } : null;
  },
  show(drag, { targetId, zone }) {
    if (zone === 'center') {
      return { onto: drag.tiles.get(targetId), label: drag.inCentre ? 'Swap' : 'Replace' };
    }
    const next = placeInCentre(drag.view, drag.slot, targetId, zone);
    const rects = centreBounds(next.centre, drag.frame.centre, drag.env.gap);
    const slot = rects.get(drag.slot);
    // A small tile in hand stays where it is, unseen, until it is let go.
    if (!drag.inCentre) rects.delete(drag.slot);
    return { places: middlePlaces(drag, rects, true), slot };
  },
  commit: (drag, { targetId, zone }) => [placeInFocus(drag.id, targetId, zone)],
};

/** The only tile in the middle cannot leave it, but can trade with a small one. */
const onRingTile = {
  hit(drag, point) {
    if (!drag.inCentre || drag.frame.held > 1) return null;
    const seat = drag.frame.slots.findIndex((r) => inside(r, point));
    return seat < 0 ? null : { seat };
  },
  show: (drag, { seat }) => ({ onto: drag.frame.slots[seat], label: 'Swap' }),
  commit: (drag, { seat }) => [placeInFocus(ringOf(drag.view)[seat], drag.slot, 'center')],
};

/** Anywhere outside the middle sends one of several back to the ring. */
const toRing = {
  hit(drag, point) {
    if (!drag.inCentre || drag.frame.held < 2) return null;
    if (inside(around(drag.frame.centre, drag.env.gap), point)) return null;
    const next = sendToRing(drag.view, drag.slot);
    const frame = viewFrame(next, drag.env);
    // Where the sides were chosen, it goes to the one it is dragged to.
    const onSide = drag.view.sides && dropAt(next, frame, drag.env, drag.slot, point);
    if (onSide) return onSide;
    // Else the seat nearest the pointer, in the ring as it will be.
    const { slots } = frame;
    const far = (r) => Math.hypot(r.x + r.w / 2 - point.x, r.y + r.h / 2 - point.y);
    return { seat: slots.reduce((best, r, i) => (far(r) < far(slots[best]) ? i : best), 0) };
  },
  show: (drag, { side }) => ({ note: side ? `to the ${side}` : 'to the ring' }),
  commit: (drag, { seat, side, index }) => [
    sendToFocusRing(drag.id, seat),
    ...(side ? [putOnSide(drag.id, side, index)] : []),
  ],
};

/** A small tile put on a side of the screen; the middle takes what is left. */
const toSide = {
  hit: ({ inCentre, view, frame, env, slot }, point) => (
    inCentre ? null : dropAt(view, frame, env, slot, point)
  ),
  show(drag, { side, index }) {
    const next = moveTile(drag.view, drag.frame, drag.slot, side, index);
    // The tile in hand is unseen, and already where it will land.
    const places = viewPlaces(next, drag.tree, drag.env);
    return { places, slot: places.get(drag.id).slot, note: `to the ${side}` };
  },
  commit: (drag, { side, index }) => [putOnSide(drag.id, side, index)],
};

export const DROP_TARGETS = [toSide, toStrip, onCentreTile, onRingTile, toRing];

/** The place under the pointer, or null: releasing there changes nothing. */
export function focusAim(drag, point) {
  // A floating window sits over the view and hides what is under it.
  const covered = drag.state.windows.some((w) => w.ws === drag.state.workspaces.current
    && !w.m && w.floating && inside(w.b, point));
  if (covered) return null;
  for (let kind = 0; kind < DROP_TARGETS.length; kind += 1) {
    const drop = DROP_TARGETS[kind].hit(drag, point);
    if (drop) return { kind, drop };
  }
  return null;
}

/** What to draw: the tiles closed up over the one in hand, and the place aimed at. */
export function focusShow(drag, aim) {
  const base = {
    places: drag.inCentre ? middlePlaces(drag, drag.tiles, drag.frame.held > 2) : null,
    strip: strip(drag),
  };
  return aim ? { ...base, ...DROP_TARGETS[aim.kind].show(drag, aim.drop) } : base;
}

/** The actions a release at the place aimed at dispatches. */
export const focusCommit = (drag, aim) => (aim ? DROP_TARGETS[aim.kind].commit(drag, aim.drop) : []);
