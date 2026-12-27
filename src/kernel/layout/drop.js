/**
 * Where a dragged pane can land.
 *
 * Pure geometry and tree surgery for drag-to-rearrange: which pane the pointer
 * is over, which part of it, and the tree that results. The preview and the
 * commit both go through dock(), so what is shown is what is kept.
 */

import { find, leaf, remove } from './bsp.js';

/** Share of a pane, measured in from each side, that counts as that side. */
export const EDGE = 0.3;

export const SIDES = ['left', 'right', 'top', 'bottom'];

/**
 * The pane under a point.
 *
 * @param {Map<string,{x:number,y:number,w:number,h:number}>} rects
 * @param {{x:number,y:number}} point
 * @param {number} slack - how far outside a pane still counts, so crossing the
 *        gap between two panes does not flicker back to "nowhere"
 * @returns {string|null}
 */
export function paneAt(rects, point, slack = 0) {
  let best = null;
  let nearest = Infinity;
  for (const [id, r] of rects) {
    const dx = Math.max(r.x - point.x, 0, point.x - (r.x + r.w));
    const dy = Math.max(r.y - point.y, 0, point.y - (r.y + r.h));
    const distance = Math.max(dx, dy);
    if (distance <= slack && distance < nearest) {
      best = id;
      nearest = distance;
    }
  }
  return best;
}

/** The part of a pane a point is in: one of SIDES, or 'center'. */
export function zoneAt(rect, point) {
  const x = (point.x - rect.x) / Math.max(1, rect.w);
  const y = (point.y - rect.y) / Math.max(1, rect.h);
  // In SIDES order; the nearest side wins, so the zones meet on the diagonals.
  const distances = [x, 1 - x, y, 1 - y];
  const nearest = Math.min(...distances);
  return nearest < EDGE ? SIDES[distances.indexOf(nearest)] : 'center';
}

const replaceLeaf = (tree, target, next) => {
  if (tree.type === 'leaf') return tree === target ? next : tree;
  const a = replaceLeaf(tree.a, target, next);
  const b = replaceLeaf(tree.b, target, next);
  return a === tree.a && b === tree.b ? tree : { ...tree, a, b };
};

/** Is there already a split holding exactly these two, this way round? */
const arranged = (node, dir, a, b) =>
  !!node && node.type !== 'leaf' && (
    (node.dir === dir && node.a === a && node.b === b) ||
    arranged(node.a, dir, a, b) ||
    arranged(node.b, dir, a, b)
  );

/**
 * Take a window out of its slot and give it one side of another's.
 *
 * The target's slot is halved; every other split keeps its ratio. Dropping a
 * window back where it already is returns the tree unchanged, so a divider the
 * user had sized is not reset to half.
 *
 * @param {object|null} tree
 * @param {string} id       - the window being moved
 * @param {string} targetId - a window in the slot to split
 * @param {'left'|'right'|'top'|'bottom'} side - the side of the target it takes
 * @returns {object|null}
 */
export function dock(tree, id, targetId, side) {
  if (!SIDES.includes(side) || id === targetId) return tree;
  const source = find(tree, id);
  const target = find(tree, targetId);
  if (!source || !target) return tree;

  const dir = side === 'left' || side === 'right' ? 'v' : 'h';
  const first = side === 'left' || side === 'top';

  if (!source.stack && arranged(tree, dir, first ? source : target, first ? target : source)) {
    return tree;
  }

  const rest = remove(tree, id);
  const slot = find(rest, targetId);
  const moved = leaf(id);
  return replaceLeaf(rest, slot, {
    type: 'split', dir, ratio: 0.5, a: first ? moved : slot, b: first ? slot : moved,
  });
}
