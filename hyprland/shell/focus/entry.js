// The focus view's rules, taken from the prototype itself. tools/build-focus.sh
// bundles this into kernel.mjs for the shell; edit here, never the bundle.
import './polyfill.js';
import * as bsp from '../../../src/kernel/layout/bsp.js';
import {
  enterView, followViews, viewFrame, viewPlaces, centreBounds,
} from '../../../src/kernel/focusView.js';
import { placeOnSide, keepSides } from '../../../src/kernel/focusArrange.js';
import { placeInCentre, sendToRing, ringOf, heldCount } from '../../../src/kernel/focusCentre.js';
import { focusDrag, focusAim, focusShow, focusCommit } from '../../../src/kernel/focusDrag.js';
import { ActionTypes as T } from '../../../src/kernel/actions.js';
import { LABEL_H } from '../../../src/kernel/layout/sides.js';
import { pickNeighbour } from '../../../src/utils/spatialNav.js';

export {
  bsp, enterView, followViews, viewFrame, viewPlaces, centreBounds, ringOf, heldCount,
  focusDrag, focusAim, focusShow, focusCommit, LABEL_H, pickNeighbour,
};

/** A tree holding these slots, each a list of window ids with the one on show first. */
export function treeOf(slots) {
  return slots.reduce((tree, list) => {
    const leaf = list.length > 1 ? { type: 'leaf', id: list[0], stack: list } : bsp.leaf(list[0]);
    return tree ? { type: 'split', dir: 'v', ratio: 0.5, a: tree, b: leaf } : leaf;
  }, null);
}

const slotIdOf = (state, ws, id) => bsp.find(state.layouts[ws] || null, id)?.id;

const front = (state, id) => ({
  ...state,
  activeId: id,
  windows: state.windows.map((w) => (w.id === id
    ? { ...w, z: Math.max(0, ...state.windows.map((o) => o.z)) + 1 } : w)),
});

const withView = (state, ws, view) => ({ ...state, focusViews: { ...state.focusViews, [ws]: view } });

/** The focus view's cases of the prototype's reducer (kernel/reducer.js). */
export function reduce(state, action) {
  const ws = state.workspaces.current;
  const view = state.focusViews[ws];
  switch (action.type) {
    case T.FOCUS_VIEW_SET: {
      const on = action.on ?? !view;
      if (on === !!view) return state;
      if (!on) {
        const focusViews = { ...state.focusViews };
        delete focusViews[ws];
        return { ...state, focusViews, focusMemory: { ...state.focusMemory, [ws]: view } };
      }
      const entered = enterView(state, ws);
      return entered ? front(withView(state, ws, entered), entered.at) : state;
    }
    case T.FOCUS_VIEW_PLACE: {
      const id = slotIdOf(state, ws, action.id);
      const target = action.targetId == null ? view?.at : slotIdOf(state, ws, action.targetId);
      if (!view || !id || !target || !bsp.has(view.centre, target)) return state;
      let { side } = action;
      if (!side) {
        if (bsp.has(view.centre, id)) return state;
        const { centre } = viewFrame(placeInCentre(view, id, target, 'right'), state.env);
        const r = centreBounds(view.centre, centre, state.env.gap).get(target);
        side = r.w >= r.h ? 'right' : 'bottom';
      }
      const placed = placeInCentre(view, id, target, side);
      return placed === view ? state : front(withView(state, ws, placed), id);
    }
    case T.FOCUS_VIEW_SIDE: {
      if (!view) return state;
      const placed = placeOnSide(view, viewFrame(view, state.env), state.env, state.layouts[ws], action);
      return placed === view ? state : withView(state, ws, placed);
    }
    case T.FOCUS_VIEW_REMOVE: {
      const id = slotIdOf(state, ws, action.id);
      if (!view || !id) return state;
      let sent = sendToRing(view, id, action.seat);
      if (sent === view) return state;
      if (view.at === id) {
        const z = new Map(state.windows.map((w) => [w.id, w.z]));
        const at = bsp.ids(sent.centre).reduce((top, other) => (z.get(other) > z.get(top) ? other : top));
        sent = { ...sent, at };
      }
      const next = withView(state, ws, keepSides(view, sent));
      const held = bsp.members(bsp.find(state.layouts[ws], id)).includes(state.activeId);
      return held ? front(next, sent.at) : next;
    }
    default:
      return state;
  }
}

/** The tiles sharing the middle, moved one way (Super+Alt+arrows). */
export function moveInCentre(state, id, direction) {
  const ws = state.workspaces.current;
  const view = state.focusViews[ws];
  const slot = slotIdOf(state, ws, id);
  if (!view || !slot || !bsp.has(view.centre, slot)) return state;
  const parts = centreBounds(view.centre, viewFrame(view, state.env).centre, state.env.gap);
  const next = pickNeighbour([...parts].map(([i, r]) => ({ id: i, ...r })), slot, direction);
  return next ? withView(state, ws, { ...view, centre: bsp.swap(view.centre, slot, next) }) : state;
}

/** The nearest window as drawn, one way from this one (Super+arrows). */
export function neighbour(state, id, direction) {
  const ws = state.workspaces.current;
  const view = state.focusViews[ws];
  if (!view) return null;
  const tree = state.layouts[ws];
  const places = viewPlaces(view, tree, state.env);
  const shown = bsp.leaves(tree).filter((leaf) => places.has(leaf.id))
    .map((leaf) => ({ id: leaf.id, ...places.get(leaf.id).slot }));
  return pickNeighbour(shown, slotIdOf(state, ws, id) ?? view.at, direction);
}

/** The shared middle's dividers, for dragging: { path, dir, rect, line }. */
export function middleSplits(state) {
  const ws = state.workspaces.current;
  const view = state.focusViews[ws];
  if (!view || heldCount(view) < 2) return [];
  const { centre } = viewFrame(view, state.env);
  const gap = state.env.gap;
  return bsp.splits(view.centre, { x: centre.x - gap, y: centre.y - gap, w: centre.w + gap * 2, h: centre.h + gap * 2 }, gap);
}

export function setMiddleRatio(state, path, ratio) {
  const ws = state.workspaces.current;
  const view = state.focusViews[ws];
  if (!view) return state;
  return withView(state, ws, { ...view, centre: bsp.setRatio(view.centre, path, ratio) });
}
