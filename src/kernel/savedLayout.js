/**
 * Opening a saved layout on a desktop that is already in use. Pure.
 *
 * The snapshot and putting it back are session.js's. What this adds is that
 * nothing open is closed or doubled up on: windows already in place are
 * rearranged, and one whose app cannot have another moves over, keeping its id
 * and so everything it was showing.
 */

import { isSingleInstance, getMaxInstances } from '../config/manifests.js';
import * as bsp from './layout/bsp.js';
import { followViews } from './focusView.js';
import { reducer } from './reducer.js';
import { setWorkspaceCount, retileAll } from './actions.js';
import { readWorkspace, mergeWorkspace } from './session.js';
import { isRoom, isSnapshot, sameRealm, homeOf, originsIn, originsAround, sweepRooms } from './rooms.js';

/** As many as $mod+digit can reach. */
export const MAX_WORKSPACES = 9;

/** What a window is a window of: an app, or a particular snapshot. */
const kindOf = (w) => (isSnapshot(w) ? `${w.appId}:${w.origin ?? w.t}` : w.appId);

const appsOf = (windows) => windows.filter((w) => !w.parentId).map(kindOf).sort().join('\n');

/**
 * Where a layout with these windows goes: a workspace already holding exactly
 * these apps (to be put back in order), else an empty one, the one on screen
 * first either way; else a new one. Null when there is no room for another.
 */
export function chooseWorkspace(state, windows) {
  const { current, count } = state.workspaces;
  const home = homeOf(state.windows, current) ?? 1;
  const order = [home, ...Array.from({ length: count }, (_, i) => i + 1).filter((n) => n !== home)];
  // Inside a snapshot, it can go in here, unless that would put one in itself.
  if (isRoom(current)) {
    const around = originsAround(state.windows, current);
    const circular = windows.some((w) => [...originsIn(windows, w)].some((o) => around.has(o)));
    if (!circular) order.unshift(current);
  }
  const on = (ws) => state.windows.filter((w) => w.ws === ws);
  // What is inside its snapshot tiles is no part of what is on the workspace.
  const wanted = appsOf(windows.filter((w) => !isRoom(w.ws)));
  return order.find((ws) => appsOf(on(ws)) === wanted)
    ?? order.find((ws) => on(ws).length === 0)
    ?? (count < MAX_WORKSPACES ? count + 1 : null);
}

/** Saved id -> the open window that takes that place rather than a new one. */
export function reusable(state, saved, workspace) {
  const pairs = new Map();
  const claimed = new Set();
  // Only from the desktop it is going onto: a snapshot's windows stay in it.
  const near = state.windows.filter((w) => sameRealm(w.ws, workspace));
  const free = (w) => !w.parentId && !claimed.has(w.id);
  const claim = (s, w) => {
    pairs.set(s.id, w);
    claimed.add(w.id);
  };

  // Those already there first, so that nothing is moved in while they stand.
  for (const s of saved) {
    const here = near.find((w) => w.ws === workspace && kindOf(w) === kindOf(s) && free(w));
    if (here) claim(s, here);
  }

  const open = new Map();
  for (const w of near) if (!w.parentId) open.set(w.appId, (open.get(w.appId) ?? 0) + 1);
  for (const s of saved) {
    if (pairs.has(s.id)) continue;
    const have = open.get(s.appId) ?? 0;
    const full = isSingleInstance(s.appId) ? have > 0 : have >= getMaxInstances(s.appId);
    if (!full) {
      open.set(s.appId, have + 1);
      continue;
    }
    const other = near.find((w) => w.appId === s.appId && free(w));
    if (other) claim(s, other);
  }
  return pairs;
}

/** The desktop with these windows taken off it, their slots closed up. */
function lift(state, windows) {
  if (!windows.length) return state;
  const gone = new Set(windows.map((w) => w.id));
  const layouts = { ...state.layouts };
  for (const w of windows) layouts[w.ws] = bsp.remove(layouts[w.ws] || null, w.id);
  return followViews(state, {
    ...state,
    windows: state.windows.filter((w) => !gone.has(w.id)),
    layouts,
    minimizedOrder: state.minimizedOrder.filter((id) => !gone.has(id)),
    activeId: gone.has(state.activeId) ? null : state.activeId,
  });
}

/** Every mention of a window id in `state`, passed through `idOf`. */
function renamed(state, ws, idOf) {
  const tree = (node) => {
    if (!node) return node;
    if (node.type !== 'leaf') return { ...node, a: tree(node.a), b: tree(node.b) };
    return { ...node, id: idOf(node.id), ...(node.stack && { stack: node.stack.map(idOf) }) };
  };
  const view = (v) => v && {
    ...v,
    order: v.order.map(idOf),
    at: idOf(v.at),
    centre: tree(v.centre),
    ...(v.sides && {
      sides: Object.fromEntries(Object.entries(v.sides).map(([id, side]) => [idOf(id), side])),
    }),
  };
  const at = (table, change) => (table[ws] ? { ...table, [ws]: change(table[ws]) } : table);
  return {
    ...state,
    windows: state.windows.map((w) => ({
      ...w,
      id: idOf(w.id),
      ...(w.parentId && { parentId: idOf(w.parentId) }),
      ...(w.stackGroup && { stackGroup: w.stackGroup.map(idOf) }),
    })),
    layouts: at(state.layouts, tree),
    focusViews: at(state.focusViews, view),
    focusMemory: at(state.focusMemory, view),
    minimizedOrder: state.minimizedOrder.map(idOf),
    activeId: state.activeId && idOf(state.activeId),
  };
}

/**
 * `snapshot` (session.js's snapshotWorkspace) opened on a workspace of `state`.
 * With `follow` off, the workspace on screen and the start screen stay as they are.
 *
 * @returns {{error: 'unreadable'|'full'} | {
 *   state: object,
 *   workspace: number,
 *   ids: Map<string,string>,   // saved id -> the window now showing it
 *   opened: object[],          // windows that are new
 *   moved: object[],           // windows brought from another workspace, as they were
 *   skipped: string[],         // apps that could not have another window
 * }}
 */
export function openSnapshot(state, snapshot, { apps, follow = true }) {
  const saved = readWorkspace(snapshot, { apps });
  if (!saved) return { error: 'unreadable' };
  // Its own windows; what is inside its snapshot tiles comes with them.
  const top = saved.windows.filter((w) => !isRoom(w.ws));
  const workspace = chooseWorkspace(state, saved.windows);
  if (workspace === null) return { error: 'full' };

  const pairs = reusable(state, top, workspace);
  const reused = new Set([...pairs.values()].map((w) => w.id));
  // Everything there comes off, so it arrives as onto an empty workspace.
  const lifted = state.windows.filter((w) => w.ws === workspace || reused.has(w.id));

  let base = lift(state, lifted);
  if (!isRoom(workspace) && workspace > base.workspaces.count) {
    base = reducer(base, setWorkspaceCount(workspace));
  }
  // mergeWorkspace counts a child window (an About box) against its app's limit,
  // which opening one does not: so they go unnamed while it counts.
  const children = new Map(base.windows.filter((w) => w.parentId).map((w) => [w.id, w.appId]));
  const counted = { ...base, windows: base.windows.map((w) => (w.parentId ? { ...w, appId: '' } : w)) };
  const merged = mergeWorkspace(counted, snapshot, workspace, { apps, follow });
  // A window that was lifted must never fail to come back.
  if (merged.state === counted || [...pairs.keys()].some((id) => !merged.ids.has(id))) {
    return { error: 'unreadable' };
  }

  const back = new Map([...pairs].map(([savedId, win]) => [merged.ids.get(savedId), win]));
  let next = renamed(merged.state, workspace, (id) => back.get(id)?.id ?? id);

  const own = new Map([...pairs.values()].map((w) => [w.id, w]));
  const windows = next.windows.map((w) => {
    if (children.has(w.id)) return { ...w, appId: children.get(w.id) };
    const was = own.get(w.id);
    // Arranged as saved; what it is showing, or holds, stays its own.
    if (!was) return w;
    const kept = { t: was.t, init: was.init, instanceCount: was.instanceCount };
    return { ...w, ...kept, ...(was.room && { room: was.room, origin: was.origin }) };
  });
  // Child windows ride along: those that were there, and those of a window that moved.
  const layouts = { ...next.layouts };
  for (const w of lifted) {
    if (!own.has(w.id)) windows.push({ ...w, ws: workspace, z: w.z + windows.length });
  }
  for (let i = 0; i < windows.length; i += 1) {
    const child = windows[i];
    if (!child.parentId || !own.has(child.parentId) || child.ws === workspace) continue;
    layouts[child.ws] = bsp.remove(layouts[child.ws] || null, child.id);
    windows[i] = { ...child, ws: workspace };
  }
  // A snapshot already here was kept, so the saved copy of its inside is spare.
  next = reducer(sweepRooms({ ...next, windows, layouts }), retileAll());
  // Staying behind, the keyboard stays with a window on this workspace.
  if (next.workspaces.current !== workspace) {
    const here = next.windows.filter((w) => w.ws === next.workspaces.current && !w.m);
    if (!here.some((w) => w.id === next.activeId)) {
      next = { ...next, activeId: here.sort((a, b) => b.z - a.z)[0]?.id ?? null };
    }
  }

  const ids = new Map([...merged.ids].map(([savedId, id]) => [savedId, back.get(id)?.id ?? id]));
  const added = new Set([...ids.values()].filter((id) => !own.has(id)));
  return {
    state: next,
    workspace,
    ids,
    opened: next.windows.filter((w) => added.has(w.id)),
    moved: [...pairs.values()].filter((w) => w.ws !== workspace),
    skipped: merged.skipped,
  };
}
