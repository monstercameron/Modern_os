/**
 * Focus view: the focused tile large in the middle, the others as miniatures
 * around it. Several can share the middle.
 *
 * It is only a way of drawing a workspace. The BSP tree is left alone, so
 * leaving puts every tile back where it was. What it holds is which slot of the
 * tree sits where:
 *
 *   state.focusViews[workspace] = { order: [id, ...], centre, at }
 *
 * one id per slot (a stack is one slot). `centre` is a tree over the slots in
 * the middle (focusCentre.js), `order` lists those first and then the ring, and
 * `at` is the middle slot last in use. A view that is left is kept in
 * state.focusMemory[workspace] for the next time.
 */

import { TB } from '../utils/constants.js';
import * as bsp from './layout/bsp.js';
import { ring } from './layout/ring.js';
import { relabel, handOver, heldCount, ringOf } from './focusCentre.js';
import { sideFrame, keepSides, resume } from './focusArrange.js';

const tilingArea = ({ viewport }) => ({ x: 0, y: TB, w: viewport.w, h: viewport.h - TB });

const centreOf = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

const holds = (tree, slotId, id) => {
  const leaf = bsp.find(tree, slotId);
  return !!leaf && bsp.members(leaf).includes(id);
};

/** The view's geometry: the middle, the ring's slots, and how many share the middle. */
export function viewFrame(view, env) {
  const held = heldCount(view);
  // Sides the user chose (focusArrange.js), else the ring arranges itself.
  if (view.sides) return { held, ...sideFrame(view, env, ringOf(view)) };
  return { held, ...ring(tilingArea(env), env.gap, view.order.length - held) };
}

/** A rectangle grown by a gap, so that a tree laid in it ends up filling it. */
export const around = (r, gap) => ({ x: r.x - gap, y: r.y - gap, w: r.w + gap * 2, h: r.h + gap * 2 });

/** Where a tree of middle slots puts each of them within the middle. */
export const centreBounds = (tree, middle, gap) => bsp.computeBounds(tree, around(middle, gap), gap);

/** What is left of a view as it was last time, or null. */
function recall(kept, tree) {
  if (!kept) return null;
  const now = new Map();
  const taken = new Set();
  for (const id of bsp.ids(kept.centre)) {
    const leaf = bsp.find(tree, id);
    if (!leaf || taken.has(leaf)) continue;
    taken.add(leaf);
    now.set(id, leaf.id);
  }
  const centre = relabel(kept.centre, now);
  return centre && { ...kept, centre, at: now.get(kept.at) ?? bsp.ids(centre)[0] };
}

/**
 * A view of a workspace as it stands, or null if it has no tiles. The focused
 * slot takes the middle and each other one the miniature nearest to where its
 * tile was, so that little has to cross the screen. A middle shared before is
 * shared again.
 */
export function enterView(state, workspace) {
  const tree = state.layouts[workspace] || null;
  const leaves = bsp.leaves(tree);
  if (!leaves.length) return null;

  const byId = new Map(state.windows.map((w) => [w.id, w]));
  const depth = (leaf) => Math.max(...bsp.members(leaf).map((id) => byId.get(id).z));
  const inUse = leaves.find((leaf) => bsp.members(leaf).includes(state.activeId));
  const kept = recall(state.focusMemory[workspace], tree);
  let centre = kept?.centre;
  let at = kept?.at;
  if (!kept) {
    at = (inUse ?? leaves.reduce((top, leaf) => (depth(leaf) > depth(top) ? leaf : top))).id;
    centre = bsp.leaf(at);
  } else if (inUse) {
    // The tile in use comes in, in place of the one last used there.
    if (!bsp.has(centre, inUse.id)) centre = handOver(centre, at, inUse.id);
    at = inUse.id;
  }
  const others = leaves.filter((leaf) => !bsp.has(centre, leaf.id));
  // Sides the user chose outlast the middle they were chosen round.
  const left = state.focusMemory[workspace];
  if (left?.sides) {
    return resume(left, { ...left, ...kept, at }, centre, others.map((leaf) => leaf.id));
  }

  const { slots } = ring(tilingArea(state.env), state.env.gap, others.length);
  const pairs = others.flatMap((leaf) => slots.map((slot, at) => {
    const from = centreOf(byId.get(leaf.id).b);
    const to = centreOf(slot);
    return { leaf, at, far: Math.hypot(to.x - from.x, to.y - from.y) };
  })).sort((a, b) => a.far - b.far);

  const seats = [];
  const seated = new Set();
  for (const { leaf, at } of pairs) {
    if (seats[at] || seated.has(leaf)) continue;
    seats[at] = leaf.id;
    seated.add(leaf);
  }
  return { ...kept, order: [...bsp.ids(centre), ...seats], centre, at };
}

/**
 * One view brought up to date with the tree and the focus; null once empty.
 * Returned with it: a window focus should go to instead, when the tile in use
 * has left a shared middle and focus was handed to one in the ring.
 */
function follow(view, prev, next, workspace) {
  const tree = next.layouts[workspace] || null;
  const before = prev.layouts[workspace] || null;
  const now = new Map(); // slot id as it was -> as it is
  const taken = new Set();

  for (const id of view.order) {
    // A slot outlives the window it was known by while a stack mate is in it.
    const was = bsp.find(before, id);
    const leaf = [id, ...(was ? bsp.members(was) : [])]
      .map((member) => bsp.find(tree, member))
      .find((found) => found && !taken.has(found));
    if (!leaf) continue;
    taken.add(leaf);
    now.set(id, leaf.id);
  }
  let centre = relabel(view.centre, now);
  const ringed = view.order.slice(heldCount(view)).filter((id) => now.has(id)).map((id) => now.get(id));
  for (const leaf of bsp.leaves(tree)) {
    if (!taken.has(leaf)) ringed.push(leaf.id);
  }
  if (!centre && !ringed.length) return [null];

  const focused = [...bsp.ids(centre), ...ringed].find((id) => holds(tree, id, next.activeId));
  const z = new Map(next.windows.map((w) => [w.id, w.z]));
  const latest = (ids) => ids.reduce((top, id) => (z.get(id) > z.get(top) ? id : top));
  let at = now.get(view.at);
  let take = null;

  if (!centre) {
    // The middle has emptied. Bring up the tile in use, else the one in front,
    // and leave the others where they are.
    at = focused ?? latest(ringed);
    centre = bsp.leaf(at);
    ringed.splice(ringed.indexOf(at), 1);
  } else {
    if (!bsp.has(centre, at)) at = undefined;
    const left = !now.has(view.at) && holds(before, view.at, prev.activeId);
    if (ringed.includes(focused) && left) {
      // The tile in use has gone and others share the middle: focus stays there.
      at = latest(bsp.ids(centre));
      take = at;
    } else if (ringed.includes(focused)) {
      // Focus brings a window to the middle; the one in use there takes its place.
      const out = at ?? latest(bsp.ids(centre));
      centre = handOver(centre, out, focused);
      ringed[ringed.indexOf(focused)] = out;
      at = focused;
    } else {
      at = focused ?? at ?? latest(bsp.ids(centre));
    }
  }

  const order = [...bsp.ids(centre), ...ringed];
  const same = centre === view.centre && at === view.at
    && order.length === view.order.length && order.every((id, i) => id === view.order[i]);
  return [same ? view : { ...view, order, centre, at }, take];
}

/** The rule that holds after every action. State identity kept if nothing moved. */
export function followViews(prev, next) {
  let views = next.focusViews;
  let { activeId } = next;
  for (const [workspace, view] of Object.entries(next.focusViews)) {
    const [followed, take] = follow(view, prev, next, workspace);
    if (take) activeId = take;
    // A tile out of the middle takes the side of the one that went in.
    const kept = followed && keepSides(prev.focusViews[workspace], followed);
    if (kept === view) continue;
    views = { ...views };
    if (kept) views[workspace] = kept;
    else delete views[workspace];
  }
  return views === next.focusViews ? next : { ...next, focusViews: views, activeId };
}

/**
 * The size a tile of the ring is laid out at: the tile's own shape, with as much
 * room as the middle has. It is then shown by scaling alone, so it fills its
 * tile with nothing stretched or cut off.
 */
function laidOut(slot, middle) {
  const k = Math.sqrt((middle.w * middle.h) / (slot.w * slot.h));
  // Whole pixels: a browser snaps a box before it scales it.
  const w = Math.round(slot.w * k);
  const h = Math.round(slot.h * k);
  return {
    x: middle.x + Math.round((middle.w - w) / 2),
    y: middle.y + Math.round((middle.h - h) / 2),
    w,
    h,
  };
}

/**
 * Where each window of a view is drawn: id -> { index, box, slot, shared }.
 * `box` is the size it is laid out at and `slot` where it shows. A window in the
 * middle has index 0 and shows at its own size; `shared` says it has company
 * there. One in the ring is laid out at its tile's shape (laidOut).
 */
export function viewPlaces(view, tree, env) {
  const { held, centre, slots } = viewFrame(view, env);
  const parts = held > 1 ? centreBounds(view.centre, centre, env.gap) : null;
  const places = new Map();
  view.order.forEach((id, i) => {
    const leaf = bsp.find(tree, id);
    if (!leaf) return;
    const index = i < held ? 0 : i - held + 1;
    const part = (!index && parts?.get(id)) || centre;
    const slot = index ? slots[index - 1] : part;
    const box = index ? laidOut(slot, centre) : part;
    const place = { index, box, slot, shared: !index && held > 1 };
    for (const member of bsp.members(leaf)) places.set(member, place);
  });
  return places;
}
