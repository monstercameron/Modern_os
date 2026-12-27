/**
 * What the tiles look like while one of them is being dragged.
 *
 * Nothing here touches the store. Each picture is the reducer run on a
 * throwaway copy of the state, so the preview cannot disagree with what a
 * release will commit.
 */

import { reducer } from './reducer.js';
import { dockWindow, moveWindowToWorkspace, stackWindows, toggleFloating } from './actions.js';
import { participatesInLayout } from './windowState.js';
import { buried, heir } from './layout/bsp.js';
import { paneAt, zoneAt } from './layout/drop.js';
import { isSnapshot, refusal } from './rooms.js';

/** Rectangles of a workspace's tiled windows, and which of them are on show. */
function panes(state, ws, without) {
  const behind = new Set(buried(state.layouts[ws] || null));
  const rects = new Map();
  const shown = new Map();
  for (const w of state.windows) {
    if (w.ws !== ws || w.id === without || !participatesInLayout(w)) continue;
    rects.set(w.id, w.b);
    if (!behind.has(w.id)) shown.set(w.id, w.b);
  }
  return { rects, shown };
}

/**
 * The state as it would be with a window carried from another workspace already
 * sent to the one on screen, which is what a drag there is judged against.
 */
export const carriedOver = (state, id) =>
  reducer(state, moveWindowToWorkspace(id, state.workspaces.current));

/**
 * A carried window over a workspace with no tile to aim at: the place it will be
 * given there. `state` is the one from `carriedOver`.
 */
export function arrival(state, id) {
  const { rects, shown } = panes(state, state.workspaces.current);
  shown.delete(id);
  return { rects, shown, slot: rects.get(id) ?? null, onto: null };
}

/** Can this window be picked up out of the tiling? */
export function canDrag(state, id) {
  const win = state.windows.find((w) => w.id === id);
  return !!win && participatesInLayout(win)
    && win.ws === state.workspaces.current
    && !state.launcherOpen
    // Under a fullscreen window there is nowhere visible to drop.
    && !state.windows.some((w) => w.ws === win.ws && !w.m && w.sn === 'FULL');
}

/**
 * The layout with the dragged window lifted out: the others close up over the
 * space it left. It is what a drag shows until it has chosen somewhere.
 */
export function liftedPanes(state, id) {
  const ws = state.windows.find((w) => w.id === id).ws;
  return {
    // Floating it is exactly "take it out of the tree and retile".
    ...panes(reducer(state, toggleFloating(id)), ws, id),
    // Lifting the front of a stack uncovers the one behind it.
    heir: heir(state.layouts[ws] || null, id),
  };
}

/**
 * The tile and the part of it under the pointer.
 *
 * @param {{shown: Map}} drawn - the tiles as they are on screen
 * @returns {{targetId: string, zone: 'left'|'right'|'top'|'bottom'|'center'|'into',
 *          room?: string}|null} null means nowhere: releasing restores the
 *          original layout
 */
export function dropAt(state, id, drawn, point) {
  const ws = state.windows.find((w) => w.id === id).ws;
  // A floating window sits over the tiles and hides whatever is under it.
  const covered = state.windows.some((w) =>
    w.ws === ws && !w.m && w.floating && paneAt(new Map([[w.id, w.b]]), point));
  if (covered) return null;
  const targetId = paneAt(drawn.shown, point, state.env.gap);
  if (!targetId) return null;
  const zone = zoneAt(drawn.shown.get(targetId), point);
  // The middle of a snapshot tile takes the window inside it, where it may go.
  const tile = zone === 'center' && state.windows.find((w) => w.id === targetId);
  if (tile && isSnapshot(tile)) {
    const win = state.windows.find((w) => w.id === id);
    if (!refusal(state.windows, win, tile.room)) return { targetId, zone: 'into', room: tile.room };
  }
  return { targetId, zone };
}

/** Is this drop onto the middle of a tile, rather than a side of it? */
const onMiddle = (zone) => zone === 'center' || zone === 'into';

/** The action a drop stands for. */
export function dropAction(id, drop) {
  if (!drop) return null;
  if (drop.zone === 'into') return moveWindowToWorkspace(id, drop.room, { follow: false });
  return drop.zone === 'center'
    ? stackWindows(id, drop.targetId)
    : dockWindow(id, drop.targetId, drop.zone);
}

/**
 * How to draw a drag in its current state.
 *
 * @returns {{rects: Map, shown: Map, slot: object|null, onto: object|null}}
 *          rects - where each tiled window goes; shown - the other tiles that
 *          can be seen there; slot - where the dragged one would land; onto -
 *          the pane it would be stacked on
 */
export function previewDrag(state, id, lifted, drop) {
  const idle = { rects: lifted.rects, shown: lifted.shown, slot: null, onto: null };
  if (!drop) return idle;
  // Stacking leaves every other pane as it is, lifted.
  if (onMiddle(drop.zone)) return { ...idle, onto: lifted.shown.get(drop.targetId) ?? null };

  const ws = state.windows.find((w) => w.id === id).ws;
  const next = reducer(state, dropAction(id, drop));
  const { rects, shown } = panes(next, ws);
  shown.delete(id);
  return { rects, shown, slot: rects.get(id) ?? null, onto: null };
}

/** How far the pointer may drift from where a choice was made and keep it. */
export const HOLD = 12;

const inside = (r, p) => !!r
  && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

/** Should the last choice stand, although the tiles have moved since? */
function holds({ drop, at, from, slot }, point) {
  if (Math.hypot(point.x - at.x, point.y - at.y) <= (drop ? HOLD : 0)) return true;
  if (!drop) return false;
  // The placeholder is the dragged window itself; there is nothing else there.
  if (inside(slot, point)) return true;
  // A stack moves the tiles back from under the pointer, so it also keeps the
  // zone it was picked from. That zone never leaves the tile being stacked on.
  return onMiddle(drop.zone) && inside(from, point) && zoneAt(from, point) === 'center';
}

/**
 * What a drag is showing once the pointer has reached a point.
 *
 * The pointer is judged against the tiles as they are drawn, which is the last
 * choice's preview. Choosing moves tiles, so a choice is then held (see
 * `holds`), and a still pointer never changes it.
 *
 * @param {object|null} previous - what this returned for the last position
 * @returns {{drop: object|null, rects: Map, shown: Map, slot: object|null,
 *          onto: object|null}} plus what the next call needs: `at` and `from`,
 *          where the pointer and the target were when it was chosen
 */
export function aim(state, id, lifted, previous, point) {
  const choose = (drop, at, from) => (
    { drop, at, from, state, ...previewDrag(state, id, lifted, drop) }
  );

  let last = previous;
  // The kernel changed under the drag: redraw the same choice, or forget it.
  if (last && last.state !== state) {
    const stands = !last.drop || lifted.shown.has(last.drop.targetId);
    last = stands ? choose(last.drop, last.at, last.from) : null;
  }

  const drawn = last ?? lifted;
  // Off the desk or over a floating window is nowhere, whatever was showing.
  const onDesk = !!dropAt(state, id, lifted, point);
  if (onDesk && last && holds(last, point)) return last;

  const drop = onDesk ? dropAt(state, id, drawn, point) : null;
  if (last && last.drop?.targetId === drop?.targetId && last.drop?.zone === drop?.zone) return last;
  return choose(drop, point, drop ? drawn.shown.get(drop.targetId) : null);
}
