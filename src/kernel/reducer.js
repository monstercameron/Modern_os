/**
 * Kernel Reducer
 *
 * The single source of truth for windows, workspaces, the launcher and tiles.
 * Pure: (state, action) => state. No side effects, no event publishing, no DOM
 * writes — the bridge layer handles those after a dispatch settles.
 *
 * Window transitions are resolved through utils/windowStateMachine.js so the
 * machine that documents the transitions is the machine that performs them.
 */

import { SN, B0, TB, uid } from '../utils/constants.js';
import { qb, ghostFromPoint, clampToView, keepReachable, refit, centerInView } from '../utils/geometry.js';
import { pickNeighbour } from '../utils/spatialNav.js';
import { acc, clearBadgeState } from '../utils/appHelpers.js';
import { isSingleInstance, getMaxInstances } from '../config/manifests.js';
import { ActionTypes as T } from './actions.js';
import * as bsp from './layout/bsp.js';
import { dock } from './layout/drop.js';
import { enterView, followViews, viewPlaces, viewFrame, centreBounds } from './focusView.js';
import { arranged as arrangedView, ringOf, placeInCentre, sendToRing } from './focusCentre.js';
import { placeOnSide } from './focusArrange.js';
import {
  ACTION as WA,
  readState,
  transition,
  applyState,
  participatesInLayout,
} from './windowState.js';
import {
  isRoom, isSnapshot, workspaceKey, sameRealm, tileOf, pathTo, contentsOf, refusal, sweepRooms,
} from './rooms.js';

export const DEFAULT_WORKSPACE_COUNT = 5;

export const initialState = {
  windows: [],
  activeId: null,
  /** Ids of hidden windows in the order they were hidden. */
  minimizedOrder: [],
  /** Direction the next tiled window splits in: 'v' | 'h' | null (automatic). */
  splitPreference: null,
  /** Per-workspace BSP trees: { [workspaceIndex]: node|null } */
  layouts: {},
  /** Workspaces in focus view: { [workspaceIndex]: { order } } (focusView.js). */
  focusViews: {},
  /** A focus view as it was left, to share its middle the same way again. */
  focusMemory: {},
  workspaces: { current: 1, count: DEFAULT_WORKSPACE_COUNT },
  // The desktop boots to the start screen; a tiling desktop with no windows
  // would otherwise be a blank background.
  launcherOpen: true,
  tiles: { sizes: {}, editMode: false },
  // As many as the notification centre starts with unread for each.
  badges: { messages: 2, email: 2 },
  /** Desktop preferences that are not themeing. */
  prefs: { focusFollowsMouse: true },
  animatingBadge: null,
  /** True while the keyboard is latched into resize mode. */
  resizeMode: false,
  /*
   * The environment the layout is computed against.
   *
   * The reducer used to read window.innerWidth and getComputedStyle directly,
   * which meant the same (state, action) pair produced different results in a
   * different browser window and could not be tested at all. The shell measures
   * these and dispatches setEnv; the reducer only ever reads them from state.
   */
  env: { viewport: { w: 1280, h: 800 }, gap: bsp.GAP },
};

// ---------- helpers ----------

const viewport = (state) => state.env.viewport;

/** Full-screen bounds below the taskbar. */
function fullBounds(state) {
  const { w, h } = viewport(state);
  return { x: 0, y: TB, w, h: h - TB };
}

/** Bounds for a half-screen snap. */
function halfBounds(state, snapType) {
  const { w, h } = viewport(state);
  const usableH = h - TB;
  switch (snapType) {
    case SN.LEFT: return { x: 0, y: TB, w: w / 2, h: usableH };
    case SN.RIGHT: return { x: w / 2, y: TB, w: w / 2, h: usableH };
    case SN.TOP: return { x: 0, y: TB, w, h: usableH / 2 };
    case SN.BOTTOM: return { x: 0, y: TB + usableH / 2, w, h: usableH / 2 };
    case SN.FULL: return fullBounds(state);
    default: return null;
  }
}

/** Floating-window keyboard resize: pixels per press and the smallest size. */
const RESIZE_STEP = 40;
const MIN_W = 200;
const MIN_H = 150;

/** The rectangle a snap state implies, or null when the window owns its own. */
function snappedBounds(state, win) {
  if (win.sn === SN.QUAD) return qb(win.quad ?? 0, viewport(state));
  return win.sn === SN.NONE ? null : halfBounds(state, win.sn);
}

/** Remember where a window was before it snapped, so it can be restored. */
function withRestorePoint(win) {
  return win.sn === SN.NONE ? win.b : (win.prevB || win.b);
}

/** The area tiled windows share: the viewport below the taskbar. */
function tilingArea(state) {
  const { w, h } = viewport(state);
  return { x: 0, y: TB, w, h: h - TB };
}

/** Spacing between tiled windows, measured by the shell and kept in state. */
const windowGap = (state) => state.env.gap;

/**
 * Whether the layout should give this window a rectangle right now. Delegated
 * to the state machine so there is one definition of "tiled and visible".
 */
const isTiled = participatesInLayout;

/**
 * Run a window through the state machine.
 * Returns the updated window, or null when the machine refuses the action.
 */
function step(win, action, extra = {}) {
  const result = transition(readState(win), action);
  if (!result.ok) return null;
  return { ...applyState(win, result), ...extra };
}

/** Whether a window holds a slot in the tree. A fullscreen one keeps its own. */
const inTree = (w) => !w.floating && !w.m;

// ---------- stacks ----------

/*
 * A stack lives on its leaf in the tree. A hidden window has no leaf, so it
 * carries `stackGroup`: the stack it was hidden out of, in order.
 */

/** The stack a window is being hidden out of, including mates hidden before it. */
function groupOf(state, win) {
  const node = bsp.find(state.layouts[win.ws] || null, win.id);
  const now = node ? bsp.members(node) : [win.id];
  const earlier = state.windows
    .filter((w) => w.m && w.stackGroup?.includes(win.id))
    .flatMap((w) => w.stackGroup);
  const group = [...new Set([...earlier, ...now])];
  return group.length > 1 ? group : null;
}

/** Put a returning window back with its old stack; null if none of it is here. */
function rejoin(tree, win) {
  const group = win.stackGroup;
  const mate = group?.find((id) => id !== win.id && bsp.has(tree, id));
  if (!mate) return null;
  // Its old place in the order, relative to whoever is still there.
  const before = new Set(group.slice(0, group.indexOf(win.id)));
  const at = bsp.members(bsp.find(tree, mate)).filter((id) => before.has(id)).length;
  return bsp.stackOnto(tree, win.id, mate, at);
}

/** Drop a window from every hidden window's memory of its stack, and its own. */
function forget(state, id) {
  let changed = false;
  const windows = state.windows.map((w) => {
    if (!w.stackGroup?.includes(id)) return w;
    changed = true;
    const { stackGroup, ...rest } = w;
    const group = w.id === id ? [] : stackGroup.filter((m) => m !== id);
    return group.length > 1 ? { ...rest, stackGroup: group } : rest;
  });
  return changed ? { ...state, windows } : state;
}

/**
 * Recompute the tree for a workspace and write the resulting rectangles onto
 * its tiled windows. Floating windows keep whatever bounds they had.
 *
 * State identity is preserved when nothing moved.
 */
function retile(state, workspace, { insertNextTo, dir } = {}) {
  const members = state.windows.filter((w) => w.ws === workspace && inTree(w));
  const memberIds = new Set(members.map((w) => w.id));
  const stored = state.layouts[workspace] || null;

  let tree = bsp.prune(stored, memberIds);

  /*
   * Anything tiled but missing from the tree (opened, restored, un-floated,
   * moved in) is inserted beside a leaf. The caller can name that leaf —
   * WINDOW_OPEN passes the window that was focused before the new one — and
   * otherwise we fall back to whatever is focused now.
   */
  const preferred = insertNextTo ?? state.activeId;
  for (const id of memberIds) {
    if (!bsp.has(tree, id)) {
      const back = rejoin(tree, members.find((w) => w.id === id));
      if (back) {
        tree = back;
        continue;
      }
      const rects = bsp.computeBounds(tree, tilingArea(state), windowGap(state));
      const target = memberIds.has(preferred) && preferred !== id ? preferred : null;
      tree = bsp.insert(tree, id, target, rects, dir);
    }
  }

  // A fullscreen window keeps its slot but the others share the area without it.
  const placed = bsp.prune(tree, new Set(members.filter(isTiled).map((w) => w.id)));
  const bounds = bsp.computeBounds(placed, tilingArea(state), windowGap(state));

  let moved = false;
  const windows = state.windows.map((original) => {
    if (original.ws !== workspace) return original;
    let w = original;
    // Back in a slot: what it was hidden out of no longer matters.
    if (w.stackGroup && inTree(w)) {
      w = { ...w };
      delete w.stackGroup;
      moved = true;
    }
    if (!isTiled(w)) return w;
    const b = bounds.get(w.id);
    if (!b) return w;
    if (w.b && w.b.x === b.x && w.b.y === b.y && w.b.w === b.w && w.b.h === b.h) return w;
    moved = true;
    return { ...w, b, sn: SN.NONE };
  });

  if (!moved && tree === stored) return state;
  return {
    ...state,
    windows: moved ? windows : state.windows,
    layouts: tree === stored ? state.layouts : { ...state.layouts, [workspace]: tree },
  };
}

/** Replace a workspace's tree and lay it out; a no-op if the tree is unchanged. */
function withTree(state, workspace, tree) {
  if (tree === (state.layouts[workspace] || null)) return state;
  return retile({ ...state, layouts: { ...state.layouts, [workspace]: tree } }, workspace);
}

/** Change the tree of a focus view's middle; a no-op if it is unchanged. */
function withCentre(state, workspace, change) {
  const view = state.focusViews[workspace];
  const centre = change(view.centre);
  if (centre === view.centre) return state;
  const next = arrangedView(view, centre, ringOf(view));
  return { ...state, focusViews: { ...state.focusViews, [workspace]: next } };
}

/** The id a focus view knows a window's slot by. */
const slotIdOf = (state, workspace, id) => bsp.find(state.layouts[workspace] || null, id)?.id;

/** In focus view a window moves among the tiles sharing the middle. */
function moveInCentre(state, win, direction) {
  const view = state.focusViews[win.ws];
  const id = slotIdOf(state, win.ws, win.id);
  const parts = centreBounds(view.centre, viewFrame(view, state.env).centre, state.env.gap);
  const next = pickNeighbour([...parts].map(([slot, r]) => ({ id: slot, ...r })), id, direction);
  return next ? withCentre(state, win.ws, (tree) => bsp.swap(tree, id, next)) : state;
}

/** Retile every workspace that holds windows — used on viewport resize. */
function retileAll(state) {
  const touched = new Set(state.windows.map((w) => w.ws));
  let next = state;
  for (const ws of touched) next = retile(next, ws);
  return next;
}

/** Take a window out of tiling and give it a floating rectangle. */
function floatRect(state, win) {
  const { w: vw, h: vh } = viewport(state);
  const width = Math.round(Math.min(Math.max(win.b?.w ?? 760, 420), vw * 0.7));
  const height = Math.round(Math.min(Math.max(win.b?.h ?? 500, 300), (vh - TB) * 0.8));
  return {
    x: Math.round((vw - width) / 2),
    y: Math.round(TB + (vh - TB - height) / 2),
    w: width,
    h: height,
  };
}


/** Replace one window by id, dropping it when the updater returns null. */
function mapWindow(state, id, updater) {
  let changed = false;
  const windows = [];
  for (const w of state.windows) {
    if (w.id !== id) { windows.push(w); continue; }
    const next = updater(w);
    changed = true;
    if (next) windows.push(next);
  }
  return changed ? { ...state, windows } : state;
}

/*
 * Three layers, back to front: floating windows that have dropped behind the
 * tiles (`behindTiles`), the tiles, then floating and fullscreen windows.
 */
const layer = (w) => {
  if (w.sn === SN.FULL) return 2;
  if (!w.floating) return 1;
  return w.behindTiles ? 0 : 2;
};

/**
 * Renumber stacking: by layer, then recency, with `topId` newest in its layer.
 *
 * Stacking is renumbered from 1000 each time, preserving order. Counting up
 * from the previous maximum grew without bound, so after a few hundred focus
 * changes windows climbed over the start screen (1400) and the taskbar (1500).
 */
function restack(state, topId) {
  const recency = (w) => (w.id === topId ? Number.MAX_SAFE_INTEGER : w.z);
  const order = [...state.windows].sort((a, b) => layer(a) - layer(b) || recency(a) - recency(b));
  const rank = new Map(order.map((w, i) => [w.id, 1000 + i]));
  if (state.windows.every((w) => w.z === rank.get(w.id))) return state;
  return {
    ...state,
    windows: state.windows.map((w) => (w.z === rank.get(w.id) ? w : { ...w, z: rank.get(w.id) })),
  };
}

/** `behindTiles` removed from the windows `matches` picks; identity kept if none had it. */
function unbury(state, matches) {
  if (!state.windows.some((w) => w.behindTiles && matches(w))) return state;
  return {
    ...state,
    windows: state.windows.map((w) => {
      if (!w.behindTiles || !matches(w)) return w;
      const rest = { ...w };
      delete rest.behindTiles;
      return rest;
    }),
  };
}

/** Raise a window above its peers, out from behind the tiles if it was there. */
const raise = (state, id) => restack(unbury(state, (w) => w.id === id), id);

/** Drop the floating windows of a workspace behind its tiles. */
function sendFloatsBehind(state, ws) {
  const drops = (w) => w.ws === ws && w.floating && !w.m && w.sn !== SN.FULL && !w.behindTiles;
  if (!state.windows.some(drops)) return state;
  return { ...state, windows: state.windows.map((w) => (drops(w) ? { ...w, behindTiles: true } : w)) };
}

/**
 * Bring a window the user has gone to in front, with its layer: going to a
 * tile puts the tiles over the floating windows, going to a floating window
 * raises that one and leaves the rest where they are.
 */
function bringForward(state, id) {
  const target = state.windows.find((w) => w.id === id);
  if (!target) return state;
  return raise(target.floating ? state : sendFloatsBehind(state, target.ws), id);
}

/** Only a floating window on show, on a workspace with tiles, can be behind them. */
function dropStaleBehind(state) {
  if (!state.windows.some((w) => w.behindTiles)) return state;
  const tiled = new Set(state.windows.filter((w) => !w.floating && !w.m).map((w) => w.ws));
  return unbury(state, (w) => !w.floating || w.m || w.sn === SN.FULL || !tiled.has(w.ws));
}

/** Take a window out of fullscreen. Returns it unchanged if it was not. */
function leaveFullscreen(state, win) {
  const stepped = step(win, WA.LEAVE_FULLSCREEN);
  if (!stepped) return win;
  if (!stepped.floating) return stepped;
  // Snapped windows are re-derived: the screen may have changed since.
  const b = snappedBounds(state, stepped)
    // Back to where it was, over an edge or not.
    ?? (win.prevB ? keepReachable(win.prevB, viewport(state)) : clampToView({ ...B0 }, viewport(state)));
  return { ...stepped, b };
}

/** A window's children, grandchildren and so on. */
function descendants(windows, id) {
  const found = new Set();
  // A child is always appended after its parent, so one pass is enough.
  for (const w of windows) {
    if (w.parentId === id || found.has(w.parentId)) found.add(w.id);
  }
  return found;
}

/** Is there anything to look at on this workspace? */
const hasVisibleWindows = (windows, ws) => windows.some((w) => w.ws === ws && !w.m);

/**
 * After any change to the window set, make sure the active window is one that
 * is actually visible on the current workspace.
 *
 * `successor` is the window taking over the departed one's stack slot, if any.
 */
function reconcileActive(state, successor = null) {
  const visible = state.windows.filter(
    (w) => !w.m && w.ws === state.workspaces.current
  );
  if (visible.length === 0) {
    return state.activeId === null ? state : { ...state, activeId: null };
  }
  if (visible.some((w) => w.id === state.activeId)) return state;
  const behind = new Set(bsp.buried(state.layouts[state.workspaces.current] || null));
  const showing = visible.filter((w) => !behind.has(w.id));
  const next = visible.find((w) => w.id === successor)
    ?? (showing.length ? showing : visible).reduce((hi, w) => (w.z > hi.z ? w : hi));
  return { ...state, activeId: next.id };
}

// ---------- rules that hold after every action ----------

/** Child windows hide, show and change workspace with their parent. */
function followParents(prev, next) {
  if (!next.windows.some((w) => w.parentId)) return next;
  const before = new Map(prev.windows.map((w) => [w.id, w]));
  const now = new Map(next.windows.map((w) => [w.id, w]));
  const touched = new Set();

  const windows = next.windows.map((w, i) => {
    const parent = now.get(w.parentId);
    const was = before.get(w.parentId);
    if (!parent || !was) return w;
    let child = w;
    if (parent.ws !== was.ws && child.ws !== parent.ws) child = { ...child, ws: parent.ws };
    if (parent.m && !was.m && !child.m) {
      child = step(child, WA.MINIMIZE, { hiddenWithParent: true }) || child;
    } else if (!parent.m && was.m && child.m && child.hiddenWithParent) {
      // Comes back above its parent; restack() renumbers it.
      child = step(child, WA.RESTORE, { hiddenWithParent: false, z: 1e9 + i }) || child;
    }
    if (child !== w) {
      touched.add(w.ws).add(child.ws);
      now.set(w.id, child);
    }
    return child;
  });

  if (touched.size === 0) return next;
  let result = { ...next, windows };
  for (const ws of touched) result = retile(result, ws);
  return reconcileActive(result);
}

/** The focused window is never left hidden beneath a fullscreen one. */
function uncover(state) {
  const active = state.windows.find((w) => w.id === state.activeId);
  if (!active || active.m || active.sn === SN.FULL) return state;
  const covers = state.windows.filter(
    (w) => w.ws === active.ws && !w.m && w.sn === SN.FULL
  );
  if (covers.length === 0) return state;
  // A floating window only has to be on top; a tiled one needs the cover gone.
  if (active.floating) {
    return covers.some((w) => w.z > active.z) ? raise(state, active.id) : state;
  }
  const ids = new Set(covers.map((w) => w.id));
  const windows = state.windows.map((w) => (ids.has(w.id) ? leaveFullscreen(state, w) : w));
  return retile({ ...state, windows }, active.ws);
}

/** Keep minimizedOrder matching what is actually hidden. */
function trackMinimized(state) {
  const hidden = new Set(state.windows.filter((w) => w.m).map((w) => w.id));
  const kept = state.minimizedOrder.filter((id) => hidden.has(id));
  for (const id of kept) hidden.delete(id);
  if (kept.length === state.minimizedOrder.length && hidden.size === 0) return state;
  return { ...state, minimizedOrder: [...kept, ...hidden] };
}

/** Floating a window, or sending it elsewhere, takes it out of its stack for good. */
function forgetDeparted(prev, next) {
  if (!next.windows.some((w) => w.stackGroup)) return next;
  // Shrinking the workspace count moves whole stacks; that is not leaving one.
  const shrunk = prev.workspaces.count !== next.workspaces.count;
  const before = new Map(prev.windows.map((w) => [w.id, w]));
  return next.windows.reduce((state, w) => {
    const was = before.get(w.id);
    const left = was && ((w.floating && !was.floating) || (!shrunk && w.ws !== was.ws));
    return left ? forget(state, w.id) : state;
  }, next);
}

/**
 * A stack shows the window covering the screen and, above all, the focused one,
 * so focusing a buried window from anywhere brings it to the top.
 */
function surface(state) {
  let { layouts } = state;
  for (const [ws, stored] of Object.entries(state.layouts)) {
    let tree = stored;
    for (const w of state.windows) {
      if (w.sn === SN.FULL && !w.m && String(w.ws) === ws) tree = bsp.show(tree, w.id);
    }
    if (state.activeId) tree = bsp.show(tree, state.activeId);
    if (tree !== stored) layouts = { ...layouts, [ws]: tree };
  }
  return layouts === state.layouts ? state : { ...state, layouts };
}

/** Never left inside a snapshot that is gone: back to the nearest place above. */
function stranded(prev, state) {
  const { current } = state.workspaces;
  if (!isRoom(current) || tileOf(state.windows, current)) return state;
  const trail = pathTo(prev.windows, current);
  const above = [...trail].reverse()
    .find((tile) => !isRoom(tile.ws) || tileOf(state.windows, tile.ws));
  return reconcileActive({ ...state, workspaces: { ...state.workspaces, current: above?.ws ?? 1 } });
}

function settle(prev, next) {
  if (next === prev) return next;
  const windowsChanged = next.windows !== prev.windows;
  const wsChanged = next.workspaces.current !== prev.workspaces.current;

  let state = windowsChanged ? followParents(prev, next) : next;
  if (windowsChanged) state = stranded(prev, forgetDeparted(prev, state));
  if (windowsChanged || wsChanged || state.activeId !== prev.activeId) state = uncover(state);
  state = surface(state);
  state = followViews(prev, state);
  if (state.windows !== prev.windows) state = trackMinimized(restack(dropStaleBehind(state)));

  // Changing what is on screen must never leave a blank one.
  if (
    (windowsChanged || wsChanged) &&
    !state.launcherOpen &&
    !hasVisibleWindows(state.windows, state.workspaces.current)
  ) {
    state = { ...state, launcherOpen: true };
  }
  return state;
}

// ---------- reducer ----------

export function reducer(state, action) {
  return settle(state, apply(state, action));
}

function apply(state, action) {
  switch (action.type) {
    // ---------- open ----------
    case T.WINDOW_OPEN: {
      const { app, init } = action;
      if (!app) return state;

      // Each snapshot is a desktop of its own, with its own windows of an app.
      const onThisApp = state.windows.filter(
        (w) => w.appId === app.id && sameRealm(w.ws, state.workspaces.current),
      );
      // Opened from the start screen to stay there, ready for the next one.
      const launcherOpen = !!action.keepLauncher && state.launcherOpen;

      /*
       * Single-instance apps focus the window they already have — and go to it.
       *
       * This used to set activeId and stop there. If the window was on another
       * workspace you stayed where you were, reconcileActive noticed the active
       * window was not visible and quietly picked a different one, so opening
       * Settings from workspace 3 focused whatever happened to be in front. And
       * un-minimising it wrote m:false without retiling, so a window that had
       * been dropped from the BSP tree came back holding whatever stale
       * rectangle it was hiding with.
       */
      if (isSingleInstance(app.id) && onThisApp.length > 0) {
        const existing = onThisApp[0];
        // Staying on the start screen means staying on this workspace too.
        if (action.keepLauncher && existing.ws !== state.workspaces.current) return state;
        const restored = mapWindow(state, existing.id, (w) => ({ ...w, m: false }));
        const followed = {
          ...restored,
          workspaces: { ...restored.workspaces, current: existing.ws },
          activeId: existing.id,
          launcherOpen,
        };
        return reconcileActive(bringForward(retile(followed, existing.ws), existing.id));
      }

      if (onThisApp.length >= getMaxInstances(app.id)) return state;

      const id = action.id;
      const workspace = state.workspaces.current;

      const win = {
        id,
        appId: app.id,
        ws: workspace,
        t: app.title,
        icon: app.icon,
        ax: acc(app.color),
        // retile() assigns the real rectangle; this is only a starting point
        // for the open animation.
        b: tilingArea(state),
        sn: SN.NONE,
        z: 1000,
        m: false,
        floating: false,
        init,
        tilePosition: init?.tilePosition,
        instanceCount: onThisApp.length + 1,
      };

      /*
       * Split the pane that was focused when the window opened.
       *
       * activeId was being set to the new window before retile() ran, so the
       * insert target — "the focused leaf" — resolved to a window that was not
       * in the tree yet, retile() fell back to null, and BSP put every new
       * window beside its last leaf instead. The README says a new window
       * splits the focused one; now it does. Focus moves to the new window
       * after the tree has been built against the old one.
       */
      const splitTarget = state.activeId;
      const withWindow = {
        ...state,
        windows: [...state.windows, win],
        launcherOpen,
        badges: clearBadgeState(state.badges, app.id),
        splitPreference: null,
      };

      const tiled = retile(withWindow, workspace, {
        insertNextTo: splitTarget,
        dir: state.splitPreference,
      });
      // A window opened only to be floated must not disturb the other floaters.
      const show = action.keepLayers ? raise : bringForward;
      return reconcileActive(show({ ...tiled, activeId: id }, id));
    }

    // ---------- open a child window (About) ----------
    case 'window/openChild': {
      const { app, parentId, title, init } = action;
      const parent = state.windows.find((w) => w.id === parentId);
      if (!app || !parent) return state;

      const id = action.id || uid();
      const width = 400;
      const height = 300;
      const win = {
        id,
        appId: app.id,
        ws: parent.ws,
        t: title,
        icon: app.icon,
        ax: 'bg-slate-700',
        b: clampToView({
          x: parent.b.x + (parent.b.w - width) / 2,
          y: parent.b.y + (parent.b.h - height) / 2,
          w: width,
          h: height,
        }, viewport(state)),
        sn: SN.NONE,
        z: parent.z + 1,
        m: false,
        floating: true,
        init,
        parentId,
        isChildWindow: true,
      };

      return reconcileActive(
        raise({ ...state, windows: [...state.windows, win], activeId: id }, id)
      );
    }

    // ---------- close ----------
    case T.WINDOW_CLOSE: {
      const target = state.windows.find((w) => w.id === action.id);
      if (!target) return state;
      // A window's children go with it, and everything inside a snapshot tile.
      const gone = descendants(state.windows, action.id).add(action.id);
      for (const w of state.windows) {
        if (gone.has(w.id) && isSnapshot(w)) {
          for (const inner of contentsOf(state.windows, w.id)) gone.add(inner.id);
        }
      }
      const windows = state.windows.filter((w) => !gone.has(w.id));
      const inside = pathTo(state.windows, state.workspaces.current).some((t) => gone.has(t.id));
      const current = inside ? target.ws : state.workspaces.current;
      // Closing the last visible window falls back to the start screen rather
      // than leaving an empty background with no way in.
      const emptyNow = !hasVisibleWindows(windows, current);
      let next = reconcileActive(sweepRooms({
        ...state,
        windows,
        workspaces: inside ? { ...state.workspaces, current } : state.workspaces,
        launcherOpen: state.launcherOpen || emptyNow,
      }), bsp.heir(state.layouts[target.ws] || null, action.id));
      // The sibling of a closed window reclaims its space.
      for (const ws of new Set(state.windows.filter((w) => gone.has(w.id)).map((w) => w.ws))) {
        next = retile(next, ws);
      }
      return next;
    }

    // ---------- focus ----------
    case T.WINDOW_FOCUS: {
      if (!action.id) return state.activeId === null ? state : { ...state, activeId: null };
      const target = state.windows.find((w) => w.id === action.id);
      if (!target) return state;

      /*
       * `keepLayers` is focus moving without anything coming forward: the
       * pointer passing over, or a tile's own controls. A floater behind the
       * tiles is out of sight, so it cannot be focused that way, and a
       * fullscreen window is not lifted over the floaters above it.
       */
      if (action.keepLayers && target.behindTiles) return state;
      // Nor does passing over something lead in or out of a snapshot.
      if (action.keepLayers && !sameRealm(target.ws, state.workspaces.current)) return state;
      const show = !action.keepLayers
        ? bringForward
        : target.sn === SN.FULL ? (s) => s : restack;

      // Focusing a window on another workspace follows it there.
      const base =
        target.ws === state.workspaces.current
          ? state
          : { ...state, workspaces: { ...state.workspaces, current: target.ws } };

      /*
       * Focusing a hidden window shows it.
       *
       * Without this, activeId could point at a minimized window: the keyboard
       * would then be aimed at something not on the screen, so $mod+X closed a
       * window the user could not see. Focus means "this is the window I am
       * working in", which a hidden window cannot be — so it comes back, and
       * the layout takes it in again.
       */
      if (!target.m) return show({ ...base, activeId: action.id }, action.id);

      const restored = step(target, WA.RESTORE);
      if (!restored) return show({ ...base, activeId: action.id }, action.id);
      const shown = mapWindow(base, action.id, () => restored);
      return retile(show({ ...shown, activeId: action.id }, action.id), target.ws);
    }

    /*
     * Bring every floating window on this workspace back in front of the tiles,
     * oldest first so they keep their order. The keyboard goes to the top one:
     * the focused one if it is already floating.
     */
    case T.WINDOW_RAISE_FLOATING: {
      const last = (w) => (w.id === state.activeId ? Number.MAX_SAFE_INTEGER : w.z);
      const floats = state.windows
        .filter((w) => w.ws === state.workspaces.current && w.floating && !w.m && w.sn !== SN.FULL)
        .sort((a, b) => last(a) - last(b));
      if (floats.length === 0) return state;
      const next = floats.reduce((s, w) => raise(s, w.id), state);
      const top = floats[floats.length - 1].id;
      // Raising one at a time can end where it began; that is no change.
      const unchanged = state.activeId === top
        && next.windows.every((w, i) => w.z === state.windows[i].z
          && w.behindTiles === state.windows[i].behindTiles);
      return unchanged ? state : { ...next, activeId: top };
    }

    // ---------- focus view ----------
    case T.FOCUS_VIEW_SET: {
      const ws = state.workspaces.current;
      const open = !!state.focusViews[ws];
      const on = action.on ?? !open;
      if (on === open) return state;
      if (!on) {
        const focusViews = { ...state.focusViews };
        delete focusViews[ws];
        return { ...state, focusViews, focusMemory: { ...state.focusMemory, [ws]: state.focusViews[ws] } };
      }
      const view = enterView(state, ws);
      if (!view) return state;
      // Going to the tiles: the middle one takes focus, over any floaters.
      const id = view.at;
      return bringForward({ ...state, focusViews: { ...state.focusViews, [ws]: view }, activeId: id }, id);
    }

    case T.FOCUS_VIEW_PLACE: {
      const ws = state.workspaces.current;
      const view = state.focusViews[ws];
      const id = slotIdOf(state, ws, action.id);
      const target = action.targetId == null ? view?.at : slotIdOf(state, ws, action.targetId);
      if (!view || !id || !target || !bsp.has(view.centre, target)) return state;
      let { side } = action;
      if (!side) {
        // Asked for by name: beside the one in use, halving its longer side as it
        // will be once the ring has a tile fewer.
        if (bsp.has(view.centre, id)) return state;
        const { centre } = viewFrame(placeInCentre(view, id, target, 'right'), state.env);
        const r = centreBounds(view.centre, centre, state.env.gap).get(target);
        side = r.w >= r.h ? 'right' : 'bottom';
      }
      const placed = placeInCentre(view, id, target, side);
      if (placed === view) return state;
      return bringForward({ ...state, focusViews: { ...state.focusViews, [ws]: placed }, activeId: id }, id);
    }

    case T.FOCUS_VIEW_SIDE: {
      const ws = state.workspaces.current;
      const view = state.focusViews[ws];
      if (!view) return state;
      const placed = placeOnSide(view, viewFrame(view, state.env), state.env, state.layouts[ws], action);
      return placed === view ? state : { ...state, focusViews: { ...state.focusViews, [ws]: placed } };
    }

    case T.FOCUS_VIEW_REMOVE: {
      const ws = state.workspaces.current;
      const view = state.focusViews[ws];
      const id = slotIdOf(state, ws, action.id);
      if (!view || !id) return state;
      let sent = sendToRing(view, id, action.seat);
      if (sent === view) return state;
      if (view.at === id) {
        // The middle tile used most lately takes over.
        const z = new Map(state.windows.map((w) => [w.id, w.z]));
        const at = bsp.ids(sent.centre).reduce((top, other) => (z.get(other) > z.get(top) ? other : top));
        sent = { ...sent, at };
      }
      const next = { ...state, focusViews: { ...state.focusViews, [ws]: sent } };
      const held = bsp.members(bsp.find(state.layouts[ws], id)).includes(state.activeId);
      return held ? bringForward({ ...next, activeId: sent.at }, sent.at) : next;
    }

    // ---------- display state ----------
    case T.WINDOW_MINIMIZE: {
      const target = state.windows.find((w) => w.id === action.id);
      if (!target) return state;
      // Already hidden: a repeat request changes nothing, and says nothing.
      if (!step(target, WA.MINIMIZE)) return state;
      const next = mapWindow(state, action.id, (w) => {
        const hidden = step(w, WA.MINIMIZE);
        if (!hidden) return w;
        const stackGroup = groupOf(state, w);
        return stackGroup ? { ...hidden, stackGroup } : hidden;
      });
      // A minimized window releases its share of the tiling area.
      // (settle() opens the launcher if nothing is left to look at.)
      const successor = bsp.heir(state.layouts[target.ws] || null, action.id);
      return retile(reconcileActive(next, successor), target.ws);
    }

    case T.WINDOW_RESTORE: {
      const target = state.windows.find((w) => w.id === action.id);
      if (!target) return state;
      // Restore is also the "unhide" path, so it accepts a window that is not
      // minimized and simply focuses it — following it to its workspace.
      const next = mapWindow(state, action.id, (w) => step(w, WA.RESTORE) || w);
      const followed = {
        ...next,
        workspaces: { ...next.workspaces, current: target.ws },
        activeId: action.id,
        launcherOpen: false,
      };
      return retile(bringForward(followed, action.id), target.ws);
    }

    /** Bring back the most recently minimized window on the current workspace. */
    case T.WINDOW_RESTORE_LAST: {
      const hidden = state.minimizedOrder
        .map((id) => state.windows.find((w) => w.id === id))
        .filter((w) => w && w.ws === state.workspaces.current)
        // A child hidden along with its parent comes back with its parent.
        .filter((w) => !state.windows.some((p) => p.id === w.parentId && p.m));
      if (hidden.length === 0) return state;
      return apply(state, { type: T.WINDOW_RESTORE, id: hidden[hidden.length - 1].id });
    }

    // ---------- tiling <-> floating ----------
    case T.WINDOW_TOGGLE_FLOATING: {
      const target = state.windows.find((w) => w.id === action.id);
      if (!target) return state;
      const goingFloating = !target.floating;

      const next = mapWindow(state, action.id, (w) => {
        const moved = step(w, WA.TOGGLE_PLACEMENT);
        if (!moved) return w;
        return goingFloating
          ? { ...moved, sn: SN.NONE, b: floatRect(state, w), prevB: w.b }
          : { ...moved, sn: SN.NONE };
      });

      // Leaving the tree frees space; joining it splits the focused window.
      const layouts = goingFloating
        ? { ...next.layouts, [target.ws]: bsp.remove(next.layouts[target.ws] || null, action.id) }
        : next.layouts;

      return reconcileActive(
        raise(retile({ ...next, layouts, activeId: action.id }, target.ws), action.id)
      );
    }

    case T.WINDOW_RETILE:
      return retileAll(state);

    /*
     * ---------- maximize ----------
     *
     * These three used to set the snap field by hand, which meant the state
     * machine modelled FULLSCREEN while the reducer decided it independently —
     * two authorities for one fact. Every branch now goes through step(), and
     * a refusal (already fullscreen, minimized) leaves the state alone instead
     * of writing a contradiction.
     */
    case T.WINDOW_MAXIMIZE:
    case T.WINDOW_UNMAXIMIZE:
    case T.WINDOW_TOGGLE_MAXIMIZE: {
      const target = state.windows.find((w) => w.id === action.id);
      if (!target) return state;
      const goingFull = action.type === T.WINDOW_TOGGLE_MAXIMIZE
        ? target.sn !== SN.FULL
        : action.type === T.WINDOW_MAXIMIZE;

      const stepped = goingFull
        ? step(target, WA.FULLSCREEN, { prevB: target.b, prevSN: target.sn, b: fullBounds(state) })
        : target.sn === SN.FULL && leaveFullscreen(state, target);
      if (!stepped) return state;

      let next = mapWindow(state, action.id, () => stepped);
      // A window filling the screen is the one being worked in.
      if (goingFull && target.ws === state.workspaces.current) {
        next = raise({ ...next, activeId: action.id }, action.id);
      }
      return retile(reconcileActive(next), target.ws);
    }

    // ---------- snapping ----------
    // Snapping and dragging are floating gestures: a tiled window that gets
    // snapped or moved by hand leaves the tree and stays where it was put.
    case T.WINDOW_SNAP: {
      const bounds = halfBounds(state, action.snapType);
      const target = state.windows.find((w) => w.id === action.id);
      if (!bounds || !target) return state;
      const next = mapWindow(state, action.id, (w) => ({
        ...w,
        m: false,
        prevB: withRestorePoint(w),
        prevSN: w.sn,
        sn: action.snapType,
        b: bounds,
        floating: true,
      }));
      return retile(
        reconcileActive(raise({ ...next, activeId: action.id }, action.id)),
        target.ws
      );
    }

    /*
     * Resizing a tiled window is a change to the layout, not to the window:
     * the tree moves a divider and retile() writes the new rectangles onto
     * both neighbours. The machine refuses this for floating, minimized and
     * fullscreen windows, and a refusal leaves the tree untouched.
     */
    case T.WINDOW_RESIZE_TILE: {
      const target = state.windows.find((w) => w.id === action.id);
      if (!target || !step(target, WA.RESIZE_TILE)) return state;
      if (state.focusViews[target.ws]) {
        const slot = slotIdOf(state, target.ws, action.id);
        return withCentre(state, target.ws, (tree) => bsp.resizeDirection(tree, slot, action.direction));
      }
      const current = state.layouts[target.ws] || null;
      const tree = bsp.resizeDirection(current, action.id, action.direction);
      if (tree === current) return state;
      return retile(
        { ...state, layouts: { ...state.layouts, [target.ws]: tree } },
        target.ws
      );
    }

    /*
     * Directional focus. The neighbour is chosen geometrically rather than by
     * walking the tree, so it works the same for floating windows, which are
     * not in the tree at all, and matches the way the tile board moves its
     * selection -- both call pickNeighbour().
     */
    case T.WINDOW_FOCUS_DIRECTION: {
      // A stack is one pane: only the window it shows is a neighbour. Nor is a
      // floater behind the tiles one; it is not on screen to be pointed at.
      const behind = new Set(bsp.buried(state.layouts[state.workspaces.current] || null));
      const here = state.windows.filter(
        (w) => w.ws === state.workspaces.current && !w.m && !behind.has(w.id) && !w.behindTiles
      );
      if (here.length < 2 || !state.activeId) return state;
      const view = state.focusViews[state.workspaces.current];
      const drawn = view && viewPlaces(view, state.layouts[state.workspaces.current], state.env);
      const next = pickNeighbour(
        here.map((w) => ({ id: w.id, ...(w.sn !== SN.FULL && drawn?.get(w.id)?.slot || w.b) })),
        state.activeId,
        action.direction
      );
      if (!next || next === state.activeId) return state;
      return reconcileActive(bringForward({ ...state, activeId: next }, next));
    }

    /*
     * Move a tiled window: it trades places with its neighbour. Only the leaf
     * ids move, so the layout keeps its shape and the two windows swap slots
     * rather than the tree being rebuilt around them.
     */
    case T.WINDOW_MOVE_DIRECTION: {
      const target = state.windows.find((w) => w.id === action.id);
      if (!target || !isTiled(target)) return state;
      if (state.focusViews[target.ws]) return moveInCentre(state, target, action.direction);
      const behind = new Set(bsp.buried(state.layouts[target.ws] || null));
      const here = state.windows.filter(
        (w) => w.ws === target.ws && isTiled(w) && !behind.has(w.id)
      );
      if (here.length < 2) return state;
      const partner = pickNeighbour(
        here.map((w) => ({ id: w.id, ...w.b })),
        action.id,
        action.direction
      );
      if (!partner) return state;
      const tree = bsp.swap(state.layouts[target.ws] || null, action.id, partner);
      return retile(
        { ...state, layouts: { ...state.layouts, [target.ws]: tree } },
        target.ws
      );
    }

    /*
     * A tiled window dragged to one side of another. The drag preview runs this
     * same case on a throwaway copy of the state, so keep it pure.
     */
    case T.WINDOW_DOCK: {
      const source = state.windows.find((w) => w.id === action.id);
      const target = state.windows.find((w) => w.id === action.targetId);
      if (!source || !target || source.ws !== target.ws || state.focusViews[source.ws]) return state;
      if (!isTiled(source) || !isTiled(target)) return state;
      const tree = state.layouts[source.ws] || null;
      const docked = dock(tree, source.id, target.id, action.side);
      if (docked === tree) return state;
      // Placed by hand, so no longer part of any stack it came out of.
      const placed = withTree(forget(state, source.id), source.ws, docked);
      if (source.ws !== state.workspaces.current) return placed;
      return raise({ ...placed, activeId: source.id }, source.id);
    }

    /*
     * The environment the layout is measured against. The shell dispatches
     * this on boot, on resize and when the theme's window gap changes.
     */
    case T.ENV_SET: {
      const viewport = action.viewport || state.env.viewport;
      const gap = Number.isFinite(action.gap) ? action.gap : state.env.gap;
      if (
        viewport.w === state.env.viewport.w &&
        viewport.h === state.env.viewport.h &&
        gap === state.env.gap
      ) return state;
      const next = { ...state, env: { viewport, gap } };
      if (viewport.w === state.env.viewport.w && viewport.h === state.env.viewport.h) {
        return retileAll(next);
      }
      // retile() only places tiled windows; the rest are brought along here.
      const move = (b) => refit(b, b, state.env.viewport, viewport);
      const windows = state.windows.map((w) => {
        if (!w.floating) return w.sn === SN.FULL ? { ...w, b: fullBounds(next) } : w;
        // Where it will go back to follows the same rule as where it is.
        const back = w.prevB ? { prevB: move(w.prevB) } : null;
        const b = w.sn === SN.FULL ? fullBounds(next) : snappedBounds(next, w) ?? move(w.b);
        return { ...w, ...back, b };
      });
      return retileAll({ ...next, windows });
    }

    case T.WINDOW_RESIZE_FLOATING: {
      const target = state.windows.find((w) => w.id === action.id);
      if (!target || target.sn === SN.FULL || !step(target, WA.RESIZE)) return state;
      const { b } = target;
      let { w, h } = b;
      switch (action.direction) {
        case 'right': w += RESIZE_STEP; break;
        case 'left': w = Math.max(Math.min(MIN_W, w), w - RESIZE_STEP); break;
        case 'down': h += RESIZE_STEP; break;
        case 'up': h = Math.max(Math.min(MIN_H, h), h - RESIZE_STEP); break;
        default: return state;
      }
      const view = viewport(state);
      // Never grown past the size of the screen, though one already bigger is not cut down.
      const size = {
        w: Math.min(Math.max(MIN_W, w), Math.max(view.w, b.w)),
        h: Math.min(Math.max(MIN_H, h), Math.max(view.h - TB, b.h)),
      };
      const bounds = refit({ x: b.x, y: b.y, ...size }, b, view, view);
      if (bounds.x === b.x && bounds.y === b.y && bounds.w === b.w && bounds.h === b.h) return state;
      return mapWindow(state, action.id, (win) => ({ ...win, b: bounds, sn: SN.NONE }));
    }

    // ---------- tiling layout ----------
    case T.LAYOUT_TOGGLE_SPLIT: {
      const target = state.windows.find((w) => w.id === action.id);
      if (!target || !isTiled(target)) return state;
      if (state.focusViews[target.ws]) {
        const slot = slotIdOf(state, target.ws, action.id);
        return withCentre(state, target.ws, (tree) => bsp.toggleDir(tree, slot));
      }
      return withTree(state, target.ws, bsp.toggleDir(state.layouts[target.ws] || null, action.id));
    }

    case T.LAYOUT_ROTATE:
    case T.LAYOUT_EQUALIZE: {
      const ws = state.workspaces.current;
      const change = action.type === T.LAYOUT_ROTATE ? bsp.rotate : bsp.equalize;
      if (state.focusViews[ws]) return withCentre(state, ws, change);
      return withTree(state, ws, change(state.layouts[ws] || null));
    }

    case T.LAYOUT_SET_RATIO: {
      const { workspace, path, ratio } = action;
      if (typeof path !== 'string' || !Number.isFinite(ratio)) return state;
      if (state.focusViews[workspace]) {
        return withCentre(state, workspace, (tree) => bsp.setRatio(tree, path, ratio));
      }
      return withTree(state, workspace, bsp.setRatio(state.layouts[workspace] || null, path, ratio));
    }

    case T.LAYOUT_SET_PREFERENCE: {
      const preference = action.preference === 'v' || action.preference === 'h'
        ? action.preference
        : null;
      return preference === state.splitPreference
        ? state
        : { ...state, splitPreference: preference };
    }

    case T.RESIZE_MODE_SET:
      return state.resizeMode === !!action.on
        ? state
        : { ...state, resizeMode: !!action.on };

    case T.WINDOW_SNAP_QUAD: {
      const target = state.windows.find((w) => w.id === action.id);
      if (!target) return state;
      const next = mapWindow(state, action.id, (w) => ({
        ...w,
        m: false,
        prevB: withRestorePoint(w),
        prevSN: w.sn,
        sn: SN.QUAD,
        quad: action.quadIndex,
        b: qb(action.quadIndex, viewport(state)),
        floating: true,
      }));
      return retile(
        reconcileActive(raise({ ...next, activeId: action.id }, action.id)),
        target.ws
      );
    }

    case T.WINDOW_SET_BOUNDS: {
      const { bounds, snapped } = action;
      const target = state.windows.find((w) => w.id === action.id);
      if (!bounds || !target) return state;

      /*
       * The layout owns a tiled window's geometry.
       *
       * A plain SET_BOUNDS on a tiled window used to be accepted, which wrote a
       * rectangle the BSP tree knew nothing about — the next retile silently
       * threw it away, and until then the window sat somewhere the tree did not
       * think it was. Snapping is different: it is a hand gesture, so it floats
       * the window first and the machine agrees that it may.
       */
      if (!snapped && !target.floating) return state;

      const next = mapWindow(state, action.id, (w) =>
        snapped
          ? { ...w, prevB: withRestorePoint(w), prevSN: w.sn, sn: SN.NONE, b: bounds, floating: true }
          // Resized by hand: no longer a snap to be re-derived later.
          : { ...w, b: bounds, sn: w.sn === SN.FULL ? w.sn : SN.NONE }
      );
      return snapped
        ? retile(reconcileActive(raise({ ...next, activeId: action.id }, action.id)), target.ws)
        : next;
    }

    case T.WINDOW_MOVE_TO: {
      const target = state.windows.find((w) => w.id === action.id);
      if (!target) return state;
      const next = mapWindow(state, action.id, (w) => {
        const ghost = ghostFromPoint(w, { x: action.x, y: action.y }, viewport(state));
        return { ...w, sn: SN.NONE, floating: true, b: { ...w.b, x: ghost.x, y: ghost.y } };
      });
      return retile(
        reconcileActive(raise({ ...next, activeId: action.id }, action.id)),
        target.ws
      );
    }

    /* The way back for a window put where it cannot easily be dragged from. */
    case T.WINDOW_CENTER: {
      const target = state.windows.find((w) => w.id === action.id);
      // The layout places tiles, and a maximized window already fills the screen.
      if (!target || !target.floating || target.sn === SN.FULL) return state;
      const b = centerInView(target.b, viewport(state));
      const moved = mapWindow(state, action.id, (w) => ({ ...w, b, sn: SN.NONE }));
      // Focusing unhides it, follows it to its workspace and raises it.
      const shown = apply(moved, { type: T.WINDOW_FOCUS, id: action.id });
      return apply(shown, { type: T.LAUNCHER_CLOSE });
    }

    // ---------- workspaces ----------
    case T.WORKSPACE_SWITCH: {
      const { count } = state.workspaces;
      const wanted = action.workspace;
      if (isRoom(wanted) && !tileOf(state.windows, wanted)) return state;
      const target = isRoom(wanted) ? wanted : Math.min(Math.max(1, wanted), count);
      const occupied = hasVisibleWindows(state.windows, target);
      // Picking the workspace you are already on means "back to my windows".
      if (target === state.workspaces.current) {
        return state.launcherOpen && occupied
          ? { ...state, launcherOpen: false, tiles: { ...state.tiles, editMode: false } }
          : !state.launcherOpen && !occupied
            ? { ...state, launcherOpen: true }
            : state;
      }
      // Coming out of a snapshot, the tile gone in by has the focus.
      const through = pathTo(state.windows, state.workspaces.current).find((t) => t.ws === target);
      // An empty workspace shows the start screen rather than a blank void.
      return reconcileActive({
        ...state,
        ...(through && { activeId: through.id }),
        workspaces: { ...state.workspaces, current: target },
        launcherOpen: !occupied,
        tiles: occupied ? { ...state.tiles, editMode: false } : state.tiles,
      });
    }

    case T.WORKSPACE_SET_COUNT: {
      const count = Math.max(1, action.count);
      // Windows on workspaces that no longer exist come back to the last one.
      const windows = state.windows.map(
        (w) => (!isRoom(w.ws) && w.ws > count ? { ...w, ws: count } : w),
      );
      const current = isRoom(state.workspaces.current)
        ? state.workspaces.current
        : Math.min(state.workspaces.current, count);

      /*
       * The trees have to move with them. Shrinking 5 to 2 used to leave the
       * windows on workspace 2 holding rectangles computed for the workspace
       * they came from, and left the trees for 3, 4 and 5 in state forever —
       * so growing back to 5 restored a layout for windows that were no longer
       * there.
       */
      const layouts = {};
      const orphaned = [];
      for (const [ws, tree] of Object.entries(state.layouts)) {
        if (isRoom(workspaceKey(ws)) || Number(ws) <= count) layouts[ws] = tree;
        else orphaned.push(...bsp.leaves(tree).filter((l) => l.stack));
      }

      const moved = reconcileActive({ ...state, windows, layouts, workspaces: { current, count } });
      const touched = new Set(moved.windows.map((w) => w.ws));
      let next = moved;
      for (const ws of touched) next = retile(next, ws);
      // Stacks from the removed workspaces are put back together where they land.
      for (const { id, stack } of orphaned) {
        let tree = next.layouts[count];
        for (const member of stack.slice(1)) tree = bsp.stackOnto(tree, member, stack[0]);
        next = withTree(next, count, bsp.show(tree, id));
      }
      return next;
    }

    case T.WINDOW_MOVE_TO_WORKSPACE: {
      const { count } = state.workspaces;
      const wanted = action.workspace;
      if (isRoom(wanted) && !tileOf(state.windows, wanted)) return state;
      const target = isRoom(wanted) ? wanted : Math.min(Math.max(1, wanted), count);
      const origin = state.windows.find((w) => w.id === action.id);
      // Moving to where it already is must not cost the window its slot.
      if (!origin || origin.ws === target) return state;
      // Never into itself, too deep, or past what that desktop may have open.
      if (refusal(state.windows, origin, target)) return state;
      const moved = mapWindow(state, action.id, (w) => ({ ...w, ws: target }));

      // The window leaves the old workspace's tree and joins the new one's.
      const withLayouts = {
        ...moved,
        layouts: {
          ...moved.layouts,
          [origin.ws]: bsp.remove(moved.layouts[origin.ws] || null, action.id),
        },
      };

      // A window sent somewhere arrives in front, not lost behind the tiles there.
      const placed = unbury(retile(retile(withLayouts, origin.ws), target), (w) => w.id === action.id);

      const next = action.follow
        ? bringForward({
          ...placed,
          workspaces: { ...placed.workspaces, current: target },
          activeId: action.id,
          launcherOpen: origin.m && placed.launcherOpen,
        }, action.id)
        : placed;
      // Sending away the last visible window must not leave a blank screen.
      const emptied = !hasVisibleWindows(next.windows, next.workspaces.current);
      return reconcileActive(
        emptied ? { ...next, launcherOpen: true } : next,
        bsp.heir(state.layouts[origin.ws] || null, action.id),
      );
    }

    // ---------- stacks ----------
    case T.WINDOW_STACK: {
      const source = state.windows.find((w) => w.id === action.id);
      const target = state.windows.find((w) => w.id === action.targetId);
      if (!source || !target || source.ws !== target.ws) return state;
      if (!isTiled(source) || !isTiled(target)) return state;
      const tree = state.layouts[source.ws] || null;
      const stacked = bsp.stackOnto(tree, source.id, target.id);
      if (stacked === tree) return state;
      // Dropped by hand into a new slot, so no longer part of its old stack.
      const merged = withTree(forget(state, source.id), source.ws, stacked);
      if (source.ws !== state.workspaces.current) return merged;
      return raise({ ...merged, activeId: source.id }, source.id);
    }

    case T.WINDOW_UNSTACK: {
      const target = state.windows.find((w) => w.id === action.id);
      if (!target || !isTiled(target)) return state;
      const tree = state.layouts[target.ws] || null;
      // Split the slot along its longer axis, as opening a window does.
      const apart = bsp.unstack(tree, target.id, target.b.w >= target.b.h ? 'v' : 'h');
      if (apart === tree) return state;
      const next = withTree(forget(state, target.id), target.ws, apart);
      if (target.ws !== state.workspaces.current) return next;
      return raise({ ...next, activeId: target.id }, target.id);
    }

    case T.WINDOW_STACK_CYCLE: {
      const target = state.windows.find((w) => w.id === action.id);
      if (!target) return state;
      const node = bsp.find(state.layouts[target.ws] || null, target.id);
      if (!node?.stack) return state;
      const count = node.stack.length;
      const index = node.stack.indexOf(node.id) + (action.step ?? 1);
      const id = node.stack[((index % count) + count) % count];
      return apply(state, { type: T.WINDOW_FOCUS, id });
    }

    // ---------- snapshots ----------
    case T.SNAPSHOT_ADD: {
      const { app, id, room, origin, contents } = action;
      const ws = action.workspace ?? state.workspaces.current;
      const there = isRoom(ws)
        ? !!tileOf(state.windows, ws)
        : Number.isInteger(ws) && ws >= 1 && ws <= state.workspaces.count;
      if (!app || !id || !isRoom(room) || !there) return state;

      const win = {
        id,
        appId: app.id,
        ws,
        room,
        t: String(action.name ?? '').trim().slice(0, 80) || app.title,
        icon: app.icon,
        ax: acc(app.color),
        b: tilingArea(state),
        sn: SN.NONE,
        z: 1000,
        m: false,
        floating: false,
        instanceCount: 1,
        ...(origin && { origin }),
      };
      const windows = [...state.windows, win, ...(contents?.windows ?? [])];
      const tiles = state.windows.filter((w) => isSnapshot(w) && sameRealm(w.ws, ws));
      if (tiles.length >= getMaxInstances(app.id) || refusal(windows, win, ws)) return state;

      const at = state.windows.find((w) => w.id === action.targetId && w.ws === ws && isTiled(w));
      let tiled = retile(
        {
          ...state,
          windows,
          layouts: { ...state.layouts, ...contents?.layouts },
          focusViews: { ...state.focusViews, ...contents?.focusViews },
          focusMemory: { ...state.focusMemory, ...contents?.focusMemory },
          minimizedOrder: [...state.minimizedOrder, ...(contents?.hidden ?? [])],
          splitPreference: null,
        },
        ws,
        { insertNextTo: at?.id ?? state.activeId, dir: at ? undefined : state.splitPreference },
      );
      // Given a spot: one side of that tile, or stacked on it.
      if (at && action.side && !state.focusViews[ws]) {
        const tree = tiled.layouts[ws];
        tiled = withTree(tiled, ws, action.side === 'center'
          ? bsp.stackOnto(tree, id, at.id)
          : dock(tree, id, at.id, action.side));
      }
      for (const key of Object.keys(contents?.layouts ?? {})) tiled = retile(tiled, workspaceKey(key));
      if (ws !== state.workspaces.current) return tiled;
      return reconcileActive(bringForward({ ...tiled, activeId: id, launcherOpen: false }, id));
    }

    case T.SNAPSHOT_ENTER: {
      const tile = state.windows.find((w) => w.id === action.id);
      if (!isSnapshot(tile) || state.workspaces.current === tile.room) return state;
      const occupied = hasVisibleWindows(state.windows, tile.room);
      return reconcileActive({
        ...state,
        workspaces: { ...state.workspaces, current: tile.room },
        // The one last used in there has the highest z.
        activeId: null,
        launcherOpen: !occupied,
        splitPreference: null,
        tiles: { ...state.tiles, editMode: false },
      });
    }

    case T.SNAPSHOT_LEAVE: {
      const path = pathTo(state.windows, state.workspaces.current);
      const to = action.to ?? path[path.length - 1]?.ws;
      const through = path.find((t) => t.ws === to);
      if (!through) return state;
      return reconcileActive({
        ...state,
        workspaces: { ...state.workspaces, current: to },
        activeId: through.id,
        launcherOpen: false,
        splitPreference: null,
        tiles: { ...state.tiles, editMode: false },
      });
    }

    case T.SNAPSHOT_RENAME: {
      const tile = state.windows.find((w) => w.id === action.id);
      const name = String(action.name ?? '').trim().slice(0, 80);
      if (!isSnapshot(tile) || !name || tile.t === name) return state;
      return mapWindow(state, action.id, (w) => ({ ...w, t: name }));
    }

    // ---------- launcher ----------
    case T.LAUNCHER_OPEN:
      return state.launcherOpen ? state : { ...state, launcherOpen: true };
    case T.LAUNCHER_CLOSE:
      return state.launcherOpen ? { ...state, launcherOpen: false, tiles: { ...state.tiles, editMode: false } } : state;
    case T.LAUNCHER_TOGGLE:
      return state.launcherOpen
        ? { ...state, launcherOpen: false, tiles: { ...state.tiles, editMode: false } }
        : { ...state, launcherOpen: true };

    // ---------- tiles ----------
    case T.TILE_SET_SIZE:
      return {
        ...state,
        tiles: { ...state.tiles, sizes: { ...state.tiles.sizes, [action.appId]: action.size } },
      };

    case T.TILE_EDIT_MODE:
      return { ...state, tiles: { ...state.tiles, editMode: !!action.enabled } };

    // ---------- badges ----------
    case T.BADGE_SET:
      return { ...state, badges: { ...state.badges, [action.appId]: action.count } };

    case T.BADGE_CLEAR:
      return { ...state, badges: clearBadgeState(state.badges, action.appId) };

    case T.PREFS_SET:
      return { ...state, prefs: { ...state.prefs, [action.key]: action.value } };

    case T.BADGE_ANIMATE:
      return { ...state, animatingBadge: action.appId };

    default:
      return state;
  }
}
