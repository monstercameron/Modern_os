/**
 * The middle of the focus view, which several tiles can share: a small tiling
 * tree of its own whose leaves name slots of the workspace's tree. The same
 * splits, ratios and drop sides as the desktop's.
 *
 * A view's `order` lists the middle's slots first and then the ring's.
 */

import * as bsp from './layout/bsp.js';
import { dock, SIDES } from './layout/drop.js';

/** A tree with each leaf renamed by `now`, and those it lacks closed up. */
export function relabel(node, now) {
  if (node.type === 'leaf') {
    const id = now.get(node.id);
    if (id === undefined) return null;
    return id === node.id ? node : bsp.leaf(id);
  }
  const a = relabel(node.a, now);
  const b = relabel(node.b, now);
  if (!a) return b;
  if (!b) return a;
  return a === node.a && b === node.b ? node : { ...node, a, b };
}

/** The tree with slot `from`'s place given to `to`. */
export const handOver = (tree, from, to) =>
  relabel(tree, new Map(bsp.ids(tree).map((id) => [id, id === from ? to : id])));

/** How many slots share the middle. */
export const heldCount = (view) => bsp.ids(view.centre).length;

/** The slots round the outside, in seat order. */
export const ringOf = (view) => view.order.slice(heldCount(view));

/** The view with this in the middle and these round it. */
export const arranged = (view, centre, ring, at = view.at) =>
  ({ ...view, centre, order: [...bsp.ids(centre), ...ring], at });

/**
 * A slot let go on one in the middle. On a side of it, the two share its space;
 * on its middle, they trade places. The view itself when nothing would move.
 *
 * @param {'left'|'right'|'top'|'bottom'|'center'} side
 */
export function placeInCentre(view, id, targetId, side) {
  if (id === targetId || !view.order.includes(id) || !bsp.has(view.centre, targetId)) return view;
  const inside = bsp.has(view.centre, id);
  const ring = ringOf(view);

  if (side === 'center') {
    if (inside) return arranged(view, bsp.swap(view.centre, id, targetId), ring, id);
    const traded = ring.map((slot) => (slot === id ? targetId : slot));
    return arranged(view, handOver(view.centre, targetId, id), traded, id);
  }
  if (!SIDES.includes(side)) return view;

  const centre = dock(inside ? view.centre : bsp.insert(view.centre, id, targetId), id, targetId, side);
  if (centre === view.centre) return view;
  return arranged(view, centre, ring.filter((slot) => slot !== id), id);
}

/** A middle slot goes back out to the ring, at `seat`. One always stays. */
export function sendToRing(view, id, seat) {
  if (!bsp.has(view.centre, id) || heldCount(view) < 2) return view;
  const ring = ringOf(view);
  ring.splice(Math.max(0, Math.min(seat ?? ring.length, ring.length)), 0, id);
  const centre = bsp.remove(view.centre, id);
  return arranged(view, centre, ring, view.at === id ? bsp.ids(centre)[0] : view.at);
}
