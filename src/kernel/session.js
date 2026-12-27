/**
 * The desktop as plain data, and back again.
 *
 * Pure: no storage and no DOM. The unit is one workspace (its windows, tiling
 * tree and focus view), so a whole session is just every workspace plus a few
 * desktop-wide settings, and a single workspace can be captured on its own and
 * put back on another (snapshotWorkspace / mergeWorkspace).
 *
 * Nothing read back is trusted. Whatever is wrong is dropped and the rest is
 * kept: a window, a branch of a tree, a focus view.
 */

import { SN, TB, uid } from '../utils/constants.js';
import { qb, halfRects, refit } from '../utils/geometry.js';
import { acc } from '../utils/appHelpers.js';
import { isSingleInstance, getMaxInstances } from '../config/manifests.js';
import { reducer, initialState } from './reducer.js';
import { retileAll, closeWindow } from './actions.js';
import * as bsp from './layout/bsp.js';
import { SIDES } from './layout/sides.js';
import {
  MAX_NEST, isRoom, isSnapshot, realmOf, workspaceKey, tileOf, pathTo, homeOf, originsAround,
} from './rooms.js';
import { SNAPSHOT_APP } from '../config/snapshotApp.js';

export const SESSION_VERSION = 1;

const MAX_WINDOWS = 240;
const MAX_WORKSPACES = 20;
const MAX_DEPTH = 64;
const MAX_INIT = 200_000;
const FAR = 100_000;
/** The smallest a restored floating window may be. */
const MIN_W = 160;
const MIN_H = 100;

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isId = (v) => typeof v === 'string' && /^[\w.:-]{1,80}$/.test(v);
const list = (v) => (Array.isArray(v) ? v : []);
const isSnap = (v) => Object.values(SN).includes(v);

// ---------- writing ----------

const WINDOW_FIELDS = [
  'id', 'appId', 't', 'b', 'sn', 'z', 'm', 'floating', 'prevB', 'prevSN', 'quad',
  'behindTiles', 'hiddenWithParent', 'stackGroup', 'parentId', 'isChildWindow', 'instanceCount',
  'origin',
];

/** A snapshot tile is saved with the desktop inside it, and so on down. */
function packWindow(state, win, depth) {
  const out = {};
  for (const key of WINDOW_FIELDS) if (win[key] !== undefined) out[key] = win[key];
  if (isObject(win.init)) {
    // Where it flew in from: a restored window does not fly in again.
    const init = { ...win.init };
    delete init.tilePosition;
    if (Object.keys(init).length) out.init = init;
  }
  if (isSnapshot(win) && depth < MAX_NEST) out.desktop = packWorkspace(state, win.room, depth + 1);
  return out;
}

function packWorkspace(state, ws, depth = 0) {
  const windows = state.windows.filter((w) => w.ws === ws);
  const here = new Set(windows.map((w) => w.id));
  return {
    windows: windows.map((w) => packWindow(state, w, depth)),
    layout: state.layouts[ws] ?? null,
    focusView: state.focusViews[ws] ?? null,
    focusMemory: state.focusMemory[ws] ?? null,
    hidden: state.minimizedOrder.filter((id) => here.has(id)),
  };
}

/** One workspace on its own. */
export const snapshotWorkspace = (state, ws = state.workspaces.current) => ({
  v: SESSION_VERSION,
  viewport: { ...state.env.viewport },
  activeId: state.windows.some((w) => w.id === state.activeId && w.ws === ws) ? state.activeId : null,
  ...packWorkspace(state, ws, pathTo(state.windows, ws).length),
});

/** The whole desktop. */
export function snapshotDesktop(state) {
  const used = new Set([
    ...state.windows.map((w) => w.ws),
    ...Object.keys(state.focusMemory).map(workspaceKey),
  ].filter((ws) => !isRoom(ws)));
  // Where you are: the workspace, and the snapshot tiles gone into from it.
  const inside = pathTo(state.windows, state.workspaces.current).map((tile) => tile.id);
  return {
    v: SESSION_VERSION,
    viewport: { ...state.env.viewport },
    current: homeOf(state.windows, state.workspaces.current) ?? 1,
    ...(inside.length && { inside }),
    count: state.workspaces.count,
    activeId: state.activeId,
    launcherOpen: state.launcherOpen,
    splitPreference: state.splitPreference,
    prefs: state.prefs,
    workspaces: Object.fromEntries([...used].map((ws) => [ws, packWorkspace(state, ws)])),
  };
}

// ---------- reading ----------

function cleanRect(r) {
  if (!isObject(r)) return null;
  const { x, y, w, h } = r;
  if (![x, y, w, h].every((n) => Number.isFinite(n) && Math.abs(n) <= FAR)) return null;
  return { x, y, w: Math.max(0, w), h: Math.max(0, h) };
}

const cleanViewport = (v, fallback) => (
  isObject(v) && v.w > 0 && v.h > TB && v.w <= FAR && v.h <= FAR ? { w: v.w, h: v.h } : fallback
);

function cleanInit(init) {
  if (!isObject(init)) return {};
  try {
    if (JSON.stringify(init).length > MAX_INIT) return {};
  } catch {
    return {};
  }
  const rest = { ...init };
  delete rest.tilePosition;
  return rest;
}

/** Where a saved rectangle goes on the screen there is now. */
function fit(win, from, to) {
  if (win.sn === SN.FULL) return { x: 0, y: TB, w: to.w, h: to.h - TB };
  if (win.sn === SN.QUAD) return qb(win.quad ?? 0, to);
  if (win.sn !== SN.NONE) return halfRects(to)[win.sn];
  if (!win.floating) return win.b;
  const b = { ...win.b, w: Math.max(win.b.w, MIN_W), h: Math.max(win.b.h, MIN_H) };
  return refit(b, b, from, to);
}

function cleanWindow(raw, app, ws) {
  const b = cleanRect(raw.b);
  if (!b) return null;
  const floating = raw.floating === true;
  let sn = isSnap(raw.sn) ? raw.sn : SN.NONE;
  if (!floating && sn !== SN.FULL) sn = SN.NONE;
  const child = typeof raw.parentId === 'string';
  const init = cleanInit(raw.init);

  const win = {
    id: raw.id,
    appId: app.id,
    ws,
    t: typeof raw.t === 'string' && raw.t.length <= 200 ? raw.t : app.title,
    icon: app.icon,
    ax: child ? 'bg-slate-700' : acc(app.color),
    b,
    sn,
    z: Number.isFinite(raw.z) ? raw.z : 1000,
    m: raw.m === true,
    floating,
    init,
    instanceCount: Number.isInteger(raw.instanceCount) ? raw.instanceCount : 1,
  };
  const prevB = cleanRect(raw.prevB);
  if (prevB) win.prevB = prevB;
  if (isSnap(raw.prevSN)) win.prevSN = raw.prevSN;
  if (Number.isInteger(raw.quad) && raw.quad >= 0 && raw.quad < 4) win.quad = raw.quad;
  if (raw.behindTiles === true && floating) win.behindTiles = true;
  if (typeof raw.hiddenWithParent === 'boolean') win.hiddenWithParent = raw.hiddenWithParent;
  if (Array.isArray(raw.stackGroup)) win.stackGroup = raw.stackGroup;
  if (child) win.parentId = raw.parentId;
  if (raw.isChildWindow === true) win.isChildWindow = true;
  if (app.id === SNAPSHOT_APP.id) {
    win.room = `room-${uid()}`;
    if (isId(raw.origin)) win.origin = raw.origin;
  }
  return win;
}

/**
 * A tree with only the leaves `rename` still knows, its ids renamed by it and
 * each used once. A split left with one side closes up.
 */
function cleanTree(node, rename, used, stacks = true, depth = 0) {
  if (!isObject(node) || depth > MAX_DEPTH) return null;
  if (node.type === 'leaf') {
    const saved = stacks && Array.isArray(node.stack) ? node.stack : [node.id];
    const members = [];
    for (const id of saved) {
      const now = rename(id);
      if (!now || used.has(now)) continue;
      used.add(now);
      members.push(now);
    }
    if (!members.length) return null;
    const wanted = rename(node.id);
    const id = members.includes(wanted) ? wanted : members[0];
    return members.length > 1 ? { type: 'leaf', id, stack: members } : { type: 'leaf', id };
  }
  if (node.type !== 'split') return null;
  const a = cleanTree(node.a, rename, used, stacks, depth + 1);
  const b = cleanTree(node.b, rename, used, stacks, depth + 1);
  if (!a || !b) return a || b;
  const ratio = Number.isFinite(node.ratio) ? Math.min(0.85, Math.max(0.15, node.ratio)) : 0.5;
  return { type: 'split', dir: node.dir === 'h' ? 'h' : 'v', ratio, a, b };
}

/**
 * A focus view, or null if it cannot be made sense of. With `tree`, it is the
 * view on screen and must list exactly that tree's slots; without, it is one
 * remembered from before and may name windows long gone.
 */
function cleanView(view, rename, tree) {
  if (!isObject(view)) return null;
  const slot = (id) => {
    const now = rename(id);
    if (!now) return null;
    return tree === undefined ? now : bsp.find(tree, now)?.id ?? null;
  };
  const centre = cleanTree(view.centre, slot, new Set(), false);
  if (!centre) return null;

  const middle = bsp.ids(centre);
  const order = new Set(middle);
  for (const id of list(view.order)) {
    const now = isId(id) && slot(id);
    if (now) order.add(now);
  }
  if (tree) for (const leaf of bsp.leaves(tree)) order.add(leaf.id);

  const at = slot(view.at);
  const out = { order: [...order], centre, at: middle.includes(at) ? at : middle[0] };
  if (isObject(view.sides)) {
    const sides = {};
    for (const [id, side] of Object.entries(view.sides)) {
      const now = slot(id);
      if (now && SIDES.includes(side)) sides[now] = side;
    }
    out.sides = sides;
    if (SIDES.includes(view.spare)) out.spare = view.spare;
  }
  return out;
}

const nothingLoaded = () => ({
  windows: [], layouts: {}, focusViews: {}, focusMemory: {}, hidden: [], ids: new Map(), skipped: [],
});

const catalogueOf = (apps) => new Map([SNAPSHOT_APP, ...apps].map((a) => [a.id, a]));

/** Windows already open, per desktop and app (rooms.js). */
const countKey = (ws, appId) => `${realmOf(ws)} ${appId}`;

/**
 * The windows, tree and focus view of one saved workspace, fitted to `viewport`,
 * and of every snapshot inside it, added to `into`.
 *
 * @param {object} data
 * @param {object} options
 * @param {Map} options.apps       - app id -> APPS entry
 * @param {number|string} options.ws - the workspace or room it is going onto
 * @param {Map} options.counts     - windows already open (countKey); added to
 * @param {Set} options.taken      - window ids already in use; added to
 * @param {boolean} [options.freshIds] - mint new ids, for a copy
 * @param {number} [options.depth]   - how many snapshots `ws` is inside
 * @param {Set} [options.around]     - the saved layouts `ws` is inside of
 */
function loadWorkspace(data, options, into = nothingLoaded()) {
  const {
    apps, ws, from, to, counts, taken, freshIds = false, depth = 0, around = new Set(),
  } = options;
  const ids = new Map();
  const windows = [];
  const inner = [];
  if (!isObject(data)) return into;

  for (const raw of list(data.windows)) {
    if (!isObject(raw) || !isId(raw.id) || ids.has(raw.id)) continue;
    const app = apps.get(raw.appId);
    if (!app) continue;
    // Never a snapshot inside itself, and only so deep.
    if (app.id === SNAPSHOT_APP.id && (depth >= MAX_NEST || around.has(raw.origin))) continue;
    const open = counts.get(countKey(ws, app.id)) ?? 0;
    // Child windows are not counted against an app's limit when they are opened.
    const limit = isSingleInstance(app.id) ? 1 : getMaxInstances(app.id);
    if ((open >= limit && !raw.parentId) || taken.size >= MAX_WINDOWS) {
      into.skipped.push(app.id);
      continue;
    }
    const win = cleanWindow(raw, app, ws);
    if (!win) continue;
    const id = freshIds || taken.has(raw.id) ? uid() : raw.id;
    ids.set(raw.id, id);
    taken.add(id);
    counts.set(countKey(ws, app.id), open + 1);
    windows.push({ ...win, id });
    if (win.room) inner.push({ room: win.room, origin: win.origin, desktop: raw.desktop });
  }

  for (let i = 0; i < windows.length; i += 1) {
    const win = { ...windows[i] };
    if (win.parentId) {
      const parent = ids.get(win.parentId);
      if (parent) win.parentId = parent;
      else delete win.parentId;
    }
    if (win.stackGroup) {
      const group = win.stackGroup.map((id) => ids.get(id)).filter(Boolean);
      if (group.length > 1 && win.m) win.stackGroup = group;
      else delete win.stackGroup;
    }
    win.b = fit(win, from, to);
    if (win.prevB) win.prevB = refit(win.prevB, win.prevB, from, to);
    windows[i] = win;
  }

  const slotted = new Set(windows.filter((w) => !w.floating && !w.m).map((w) => w.id));
  const layout = cleanTree(data.layout, (id) => {
    const now = ids.get(id);
    return now && slotted.has(now) ? now : null;
  }, new Set());

  // A tiled window the tree has lost gets a slot again when it is laid out.
  let tree = layout;
  for (const id of slotted) if (!bsp.has(tree, id)) tree = bsp.insert(tree, id);

  const rename = (id) => (isId(id) ? ids.get(id) ?? null : null);
  const focusView = tree ? cleanView(data.focusView, rename, tree) : null;
  const focusMemory = cleanView(data.focusMemory, (id) => (isId(id) ? ids.get(id) ?? id : null));
  const hidden = new Set(list(data.hidden).map(rename).filter(Boolean));
  for (const w of windows) if (w.m) hidden.add(w.id);

  into.windows.push(...windows);
  if (tree) into.layouts[ws] = tree;
  if (focusView) into.focusViews[ws] = focusView;
  if (focusMemory) into.focusMemory[ws] = focusMemory;
  into.hidden.push(...[...hidden].filter((id) => windows.some((w) => w.id === id && w.m)));
  for (const [was, now] of ids) into.ids.set(was, now);

  for (const { room, origin, desktop } of inner) {
    loadWorkspace(desktop, {
      ...options,
      ws: room,
      depth: depth + 1,
      around: origin ? new Set(around).add(origin) : around,
    }, into);
  }
  return into;
}

/**
 * A saved workspace as what goes inside a new snapshot tile on `workspace`
 * (actions.addSnapshot's `contents`): windows, trees and focus views under a
 * new room, with fresh ids. `ids` maps the saved ids to them. Null when the
 * snapshot is unreadable.
 */
export function loadInside(state, snapshot, { apps, workspace, origin }) {
  if (!isObject(snapshot) || snapshot.v !== SESSION_VERSION) return null;
  const room = `room-${uid()}`;
  const to = state.env.viewport;
  const around = originsAround(state.windows, workspace);
  if (origin) around.add(origin);
  const loaded = loadWorkspace(snapshot, {
    apps: catalogueOf(apps),
    ws: room,
    from: cleanViewport(snapshot.viewport, to),
    to,
    counts: new Map(),
    taken: new Set(state.windows.map((w) => w.id)),
    freshIds: true,
    depth: pathTo(state.windows, workspace).length + 1,
    around,
  });
  // The one in use when it was saved is in use when it is entered.
  const used = loaded.ids.get(snapshot.activeId);
  const windows = loaded.windows.map((w) => (w.id === used ? { ...w, z: w.z + FAR } : w));
  return { ...loaded, windows, room };
}

/**
 * A saved workspace as kernel state pieces, without putting it anywhere: what a
 * thumbnail needs. Fitted to `viewport` (the saved one by default). Null when
 * the snapshot is unreadable or nothing in it can be opened.
 */
export function readWorkspace(snapshot, { apps, ws = 1, viewport } = {}) {
  if (!isObject(snapshot) || snapshot.v !== SESSION_VERSION) return null;
  const saved = cleanViewport(snapshot.viewport, cleanViewport(viewport, initialState.env.viewport));
  const to = cleanViewport(viewport, saved);
  const loaded = loadWorkspace(snapshot, {
    apps: catalogueOf(apps),
    ws,
    from: saved,
    to,
    counts: new Map(),
    taken: new Set(),
  });
  if (!loaded.windows.length) return null;
  const state = {
    ...initialState,
    windows: restack(loaded.windows),
    layouts: loaded.layouts,
    focusViews: loaded.focusViews,
    focusMemory: loaded.focusMemory,
    minimizedOrder: loaded.hidden,
    workspaces: { ...initialState.workspaces, current: ws, count: Math.max(ws, initialState.workspaces.count) },
    env: { viewport: to, gap: initialState.env.gap },
  };
  state.activeId = focusOn(state, loaded.ids.get(snapshot.activeId));
  // Laid out, so every tiled window has its rectangle for this screen.
  const { windows, layouts, focusViews, focusMemory, minimizedOrder, activeId } = reducer(state, retileAll());
  return { windows, layouts, focusViews, focusMemory, minimizedOrder, activeId, viewport: to };
}

/** Renumbered from 1000 in the reducer's order: behind the tiles, tiles, floating. */
function restack(windows) {
  const layer = (w) => {
    if (w.sn === SN.FULL) return 2;
    if (!w.floating) return 1;
    return w.behindTiles ? 0 : 2;
  };
  const order = [...windows].sort((a, b) => layer(a) - layer(b) || a.z - b.z);
  const rank = new Map(order.map((w, i) => [w.id, 1000 + i]));
  return windows.map((w) => ({ ...w, z: rank.get(w.id) }));
}

/** The window to focus on the current workspace: the saved one if it is there. */
function focusOn(state, wanted) {
  const visible = state.windows.filter((w) => w.ws === state.workspaces.current && !w.m);
  if (visible.some((w) => w.id === wanted)) return wanted;
  const behind = new Set(bsp.buried(state.layouts[state.workspaces.current] || null));
  const showing = visible.filter((w) => !behind.has(w.id));
  return showing.sort((a, b) => b.z - a.z)[0]?.id ?? null;
}

/**
 * A kernel state from a saved desktop, fitted to `viewport`, or null when there
 * is nothing in it to use.
 *
 * @returns {{state: object, ids: Map<string,string>}|null}
 */
export function restoreDesktop(saved, { apps, viewport }) {
  if (!isObject(saved) || saved.v !== SESSION_VERSION || !isObject(saved.workspaces)) return null;
  const catalogue = catalogueOf(apps);
  const count = Number.isInteger(saved.count) && saved.count >= 1
    ? Math.min(saved.count, MAX_WORKSPACES)
    : initialState.workspaces.count;
  const current = Number.isInteger(saved.current) ? Math.min(Math.max(1, saved.current), count) : 1;
  const from = cleanViewport(saved.viewport, viewport);
  const to = cleanViewport(viewport, from);

  const counts = new Map();
  const taken = new Set();
  const loaded = nothingLoaded();
  for (let ws = 1; ws <= count; ws += 1) {
    loadWorkspace(saved.workspaces[ws], { apps: catalogue, ws, from, to, counts, taken }, loaded);
  }
  const { windows, layouts, focusViews, focusMemory, hidden: minimizedOrder, ids } = loaded;

  // Back inside the snapshot that was open, as far as it is still there.
  let place = current;
  for (const savedId of list(saved.inside)) {
    const tile = windows.find((w) => w.id === ids.get(savedId));
    if (!isSnapshot(tile) || tile.ws !== place) break;
    place = tile.room;
  }

  const prefs = { ...initialState.prefs };
  for (const key of Object.keys(prefs)) {
    if (typeof saved.prefs?.[key] === typeof prefs[key]) prefs[key] = saved.prefs[key];
  }

  const state = {
    ...initialState,
    windows: restack(windows),
    layouts,
    focusViews,
    focusMemory,
    minimizedOrder,
    prefs,
    splitPreference: ['v', 'h'].includes(saved.splitPreference) ? saved.splitPreference : null,
    workspaces: { current: place, count },
    env: { viewport: to, gap: initialState.env.gap },
  };
  state.activeId = focusOn(state, ids.get(saved.activeId));
  // Never a blank screen: with nothing to look at here, the start screen.
  state.launcherOpen = saved.launcherOpen !== false
    || !state.windows.some((w) => w.ws === place && !w.m);

  return { state: reducer(state, retileAll()), ids };
}

/**
 * A saved workspace put onto workspace `ws` as new windows.
 *
 * Onto an empty one (or with `replace`, which closes what is there first) it
 * comes out as it was captured, focus view and all; otherwise its tiles share
 * the screen with those already there. An app that cannot have another window
 * is left out and named in `skipped`.
 *
 * @returns {{state: object, ids: Map<string,string>, skipped: string[]}}
 *          `ids` maps the snapshot's window ids to the new ones.
 */
export function mergeWorkspace(state, snapshot, ws, { apps, replace = false, follow = true } = {}) {
  const nothing = { state, ids: new Map(), skipped: [] };
  if (!isObject(snapshot) || snapshot.v !== SESSION_VERSION) return nothing;
  if (isRoom(ws) && !tileOf(state.windows, ws)) return nothing;
  const target = isRoom(ws) ? ws : Math.min(Math.max(1, ws), state.workspaces.count);

  let base = state;
  if (replace) {
    for (const w of state.windows.filter((x) => x.ws === target)) {
      base = reducer(base, closeWindow(w.id));
    }
  }

  const counts = new Map();
  for (const w of base.windows) {
    const key = countKey(w.ws, w.appId);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const to = base.env.viewport;
  const loaded = loadWorkspace(snapshot, {
    apps: catalogueOf(apps),
    ws: target,
    depth: pathTo(base.windows, target).length,
    around: originsAround(base.windows, target),
    from: cleanViewport(snapshot.viewport, to),
    to,
    counts,
    taken: new Set(base.windows.map((w) => w.id)),
    freshIds: true,
  });
  if (!loaded.windows.length) return { ...nothing, skipped: loaded.skipped };

  const empty = !base.windows.some((w) => w.ws === target);
  const there = base.layouts[target] ?? null;
  const arriving = loaded.layouts[target] ?? null;
  const layout = there && arriving
    ? { type: 'split', dir: 'v', ratio: 0.5, a: there, b: arriving }
    : there ?? arriving;

  // What is inside the snapshots that arrive is as it was saved.
  const { [target]: view, ...innerViews } = loaded.focusViews;
  const { [target]: memory, ...innerMemory } = loaded.focusMemory;
  const focusViews = { ...base.focusViews, ...innerViews };
  const focusMemory = { ...base.focusMemory, ...innerMemory };
  if (empty) {
    if (view) focusViews[target] = view;
    else delete focusViews[target];
    if (memory) focusMemory[target] = memory;
  } else if (focusViews[target]) {
    const kept = focusViews[target];
    focusViews[target] = { ...kept, order: [...kept.order, ...bsp.leaves(arriving).map((l) => l.id)] };
  }

  // Above what is already there, in the order they were saved in.
  const windows = restack([
    ...base.windows,
    ...loaded.windows.map((w) => ({ ...w, z: w.z + FAR })),
  ]);
  let next = {
    ...base,
    windows,
    layouts: { ...base.layouts, ...loaded.layouts, [target]: layout },
    focusViews,
    focusMemory,
    minimizedOrder: [...base.minimizedOrder, ...loaded.hidden],
  };
  if (follow) next = { ...next, workspaces: { ...next.workspaces, current: target }, launcherOpen: false };
  if (next.workspaces.current === target) {
    next.activeId = focusOn(next, loaded.ids.get(snapshot.activeId));
    next.launcherOpen = next.launcherOpen || !next.windows.some((w) => w.ws === target && !w.m);
  }

  return { state: reducer(next, retileAll()), ids: loaded.ids, skipped: loaded.skipped };
}
