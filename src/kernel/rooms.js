/**
 * Snapshots placed on a desktop.
 *
 * A snapshot tile is an ordinary window (`appId: 'snapshot'`) that owns a
 * desktop of its own, named by `room`. The windows in it carry that id as their
 * `ws`, where a numbered workspace carries a number, so whatever holds for a
 * workspace (its tree, its focus view, what is on screen) holds inside a
 * snapshot with no second copy of the rules.
 *
 * Nothing else is stored: where you are is the chain of tiles above
 * `workspaces.current`.
 */

import { getMaxInstances } from '../config/manifests.js';

export const SNAPSHOT = 'snapshot';

/** How deep snapshots go: a snapshot in a snapshot in a snapshot... */
export const MAX_NEST = 6;

export const isRoom = (ws) => typeof ws === 'string';

export const isSnapshot = (w) => w?.appId === SNAPSHOT && isRoom(w.room);

/** A key of `layouts` or `focusViews`, in the form windows hold it. */
export const workspaceKey = (key) => (/^\d+$/.test(key) ? Number(key) : key);

/**
 * How many of each app may be open is counted per desktop: each snapshot is
 * one of its own, and the numbered workspaces together are another.
 */
export const realmOf = (ws) => (isRoom(ws) ? ws : '');

export const sameRealm = (a, b) => realmOf(a) === realmOf(b);

/** For saying where something is: "workspace 2", or a snapshot's name in quotes. */
export const placeLabel = (windows, ws) => (isRoom(ws)
  ? `“${windows.find((w) => isSnapshot(w) && w.room === ws)?.t ?? 'a snapshot'}”`
  : `workspace ${ws}`);

/** The tile a room belongs to. */
export const tileOf = (windows, room) =>
  windows.find((w) => isSnapshot(w) && w.room === room) ?? null;

/** The tiles gone through to be at `ws`, outermost first. */
export function pathTo(windows, ws) {
  const path = [];
  const seen = new Set();
  let at = ws;
  while (isRoom(at) && !seen.has(at)) {
    seen.add(at);
    const tile = tileOf(windows, at);
    if (!tile) break;
    path.unshift(tile);
    at = tile.ws;
  }
  return path;
}

/** The numbered workspace a place is on, or null for a room nothing holds. */
export function homeOf(windows, ws) {
  if (!isRoom(ws)) return ws;
  const top = pathTo(windows, ws)[0];
  return top && !isRoom(top.ws) ? top.ws : null;
}

/** A snapshot tile's own room and every room nested in it. */
export function roomsWithin(windows, id) {
  const top = windows.find((w) => w.id === id);
  if (!isSnapshot(top)) return new Set();
  const found = new Set([top.room]);
  // Tiles move about, so a nested one can come before the one holding it.
  for (let grew = true; grew;) {
    grew = false;
    for (const w of windows) {
      if (isSnapshot(w) && found.has(w.ws) && !found.has(w.room)) {
        found.add(w.room);
        grew = true;
      }
    }
  }
  return found;
}

/** How many levels a window adds: none for an app, one for an empty snapshot. */
export function heightOf(windows, win, seen = new Set()) {
  if (!isSnapshot(win) || seen.has(win.room)) return 0;
  seen.add(win.room);
  let below = 0;
  for (const w of windows) {
    if (w.ws === win.room) below = Math.max(below, heightOf(windows, w, seen));
  }
  return below + 1;
}

/** The saved layouts a place is inside of. */
export const originsAround = (windows, ws) =>
  new Set(pathTo(windows, ws).map((tile) => tile.origin).filter(Boolean));

/** The saved layouts a window is a copy of, or holds a copy of. */
export function originsIn(windows, win) {
  if (!isSnapshot(win)) return new Set();
  const rooms = roomsWithin(windows, win.id);
  const tiles = [win, ...windows.filter((w) => isSnapshot(w) && rooms.has(w.ws))];
  return new Set(tiles.map((tile) => tile.origin).filter(Boolean));
}

/**
 * Why `win` cannot go to `ws`, or null when it can.
 *   'self' — a snapshot would end up inside itself
 *   'deep' — past MAX_NEST
 *   'full' — that desktop has all of this app it may
 */
export function refusal(windows, win, ws) {
  if (isSnapshot(win)) {
    if (roomsWithin(windows, win.id).has(ws)) return 'self';
    const around = originsAround(windows, ws);
    if ([...originsIn(windows, win)].some((origin) => around.has(origin))) return 'self';
    if (pathTo(windows, ws).length + heightOf(windows, win) > MAX_NEST) return 'deep';
  }
  if (!win.parentId && !sameRealm(win.ws, ws)) {
    const there = windows.filter(
      (w) => w.appId === win.appId && !w.parentId && sameRealm(w.ws, ws),
    ).length;
    if (there >= getMaxInstances(win.appId)) return 'full';
  }
  return null;
}

/** Drop what belonged to rooms no tile holds any more. Identity if nothing did. */
export function sweepRooms(state) {
  let { windows } = state;
  for (;;) {
    const rooms = new Set(windows.filter(isSnapshot).map((w) => w.room));
    const kept = windows.filter((w) => !isRoom(w.ws) || rooms.has(w.ws));
    if (kept.length === windows.length) break;
    windows = kept;
  }
  const rooms = new Set(windows.filter(isSnapshot).map((w) => w.room));
  const gone = (key) => isRoom(workspaceKey(key)) && !rooms.has(key);
  const without = (map) => {
    if (!map || !Object.keys(map).some(gone)) return map;
    return Object.fromEntries(Object.entries(map).filter(([key]) => !gone(key)));
  };
  const layouts = without(state.layouts);
  const focusViews = without(state.focusViews);
  const focusMemory = without(state.focusMemory);
  if (
    windows === state.windows && layouts === state.layouts
    && focusViews === state.focusViews && focusMemory === state.focusMemory
  ) return state;
  return { ...state, windows, layouts, focusViews, focusMemory };
}

/** Every window in a snapshot tile, however deep, tiles included. */
export function contentsOf(windows, id) {
  const rooms = roomsWithin(windows, id);
  return rooms.size === 0 ? [] : windows.filter((w) => rooms.has(w.ws));
}
