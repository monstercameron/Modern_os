/**
 * BSP / dwindle layout
 *
 * A binary tree per workspace. Every leaf is a tiled window; every split holds
 * two children and a ratio. Opening a window splits the one it lands on, so the
 * first window owns the whole viewport, the second takes half, the third takes
 * half of that, and so on — each new window halves the one it displaced.
 *
 * The tree carries no geometry. Rectangles are derived from it on demand, which
 * keeps resizing the viewport a pure recompute rather than a state migration.
 *
 * Node shapes:
 *   leaf  { type: 'leaf', id, stack? }
 *   split { type: 'split', dir: 'v' | 'h', ratio, a, b }
 *     dir 'v' splits vertically  -> children sit side by side
 *     dir 'h' splits horizontally -> children stack
 *
 * A leaf is one slot. Usually it holds one window; a stacked one lists two or
 * more in `stack`, and `id` is the one showing. Every member shares the slot's
 * rectangle, so anything geometric or directional treats the stack as one pane.
 */

export const GAP = 8;

export const leaf = (id) => ({ type: 'leaf', id });

const split = (dir, a, b, ratio = 0.5) => ({ type: 'split', dir, ratio, a, b });

/** The windows in a leaf's slot, in stack order. */
export const members = (node) => node.stack || [node.id];

const slot = (list, shown) => (list.length > 1 ? { type: 'leaf', id: shown, stack: list } : leaf(list[0]));

/** A stacked leaf minus one window; the next one along takes over the slot. */
function without(node, id) {
  const at = node.stack.indexOf(id);
  const rest = node.stack.filter((m) => m !== id);
  return slot(rest, node.id === id ? rest[at % rest.length] : node.id);
}

/** Every window id in the tree, in layout order. */
export function ids(node) {
  if (!node) return [];
  if (node.type === 'leaf') return members(node);
  return [...ids(node.a), ...ids(node.b)];
}

export function has(node, id) {
  if (!node) return false;
  if (node.type === 'leaf') return members(node).includes(id);
  return has(node.a, id) || has(node.b, id);
}

/** Every slot, in layout order. */
export function leaves(node) {
  if (!node) return [];
  if (node.type === 'leaf') return [node];
  return [...leaves(node.a), ...leaves(node.b)];
}

/** The leaf holding a window, or null. */
export function find(node, id) {
  return leaves(node).find((l) => members(l).includes(id)) || null;
}

/** Ids that have a slot but are behind another window in it. */
export function buried(node) {
  return leaves(node).flatMap((l) => (l.stack ? l.stack.filter((m) => m !== l.id) : []));
}

/** Who takes over the slot if `id` leaves it; null when it has no company. */
export function heir(tree, id) {
  const node = find(tree, id);
  return node?.stack ? without(node, id).id : null;
}

/** Replace one leaf, sharing every branch that did not change. */
function replaceLeaf(tree, target, next) {
  if (tree.type === 'leaf') return tree === target ? next : tree;
  const a = replaceLeaf(tree.a, target, next);
  const b = replaceLeaf(tree.b, target, next);
  return a === tree.a && b === tree.b ? tree : { ...tree, a, b };
}

/** Make `id` the window its slot shows. */
export function show(tree, id) {
  const node = find(tree, id);
  if (!node || node.id === id) return tree;
  return replaceLeaf(tree, node, { ...node, id });
}

/**
 * Put `id` into the slot holding `targetId` and show it. `id` may come from
 * elsewhere in this tree or be new to it.
 *
 * @param {number} [at] - position in the stack; the end by default
 */
export function stackOnto(tree, id, targetId, at) {
  const current = find(tree, targetId);
  if (!current || id === targetId) return tree;
  if (members(current).includes(id)) return show(tree, id);
  const rest = remove(tree, id);
  const target = find(rest, targetId);
  const list = [...members(target)];
  list.splice(at ?? list.length, 0, id);
  return replaceLeaf(rest, target, slot(list, id));
}

/** Give a stacked window its own slot, after the ones it leaves behind. */
export function unstack(tree, id, dir) {
  const node = find(tree, id);
  if (!node?.stack) return tree;
  return replaceLeaf(tree, node, split(dir, without(node, id), leaf(id)));
}

/** The last leaf in layout order — the fallback split target. */
function lastLeaf(node) {
  if (!node) return null;
  if (node.type === 'leaf') return node;
  return lastLeaf(node.b) || lastLeaf(node.a);
}

/**
 * Insert a window by splitting an existing one.
 *
 * @param {object|null} tree
 * @param {string} id        - the window being added
 * @param {string|null} targetId - the window to split; defaults to the last leaf
 * @param {Map<string,{w:number,h:number}>} rects - current geometry, used to
 *        pick the split direction so the result stays close to square
 * @param {'v'|'h'|null} forcedDir - the direction the user asked for, if any
 */
export function insert(tree, id, targetId = null, rects = new Map(), forcedDir = null) {
  if (!tree) return leaf(id);
  if (has(tree, id)) return tree;

  const target = (targetId && has(tree, targetId))
    ? targetId
    : lastLeaf(tree)?.id;

  if (!target) return leaf(id);

  // Split along the longer axis so panes trend toward square.
  const rect = rects.get(target);
  const dir = forcedDir || (!rect || rect.w >= rect.h ? 'v' : 'h');

  const replace = (node) => {
    if (!node) return node;
    if (node.type === 'leaf') {
      return members(node).includes(target) ? split(dir, node, leaf(id)) : node;
    }
    return { ...node, a: replace(node.a), b: replace(node.b) };
  };

  return replace(tree);
}

/** Remove a window; its sibling takes over the space. */
export function remove(tree, id) {
  if (!tree) return null;
  if (tree.type === 'leaf') {
    if (!members(tree).includes(id)) return tree;
    return tree.stack ? without(tree, id) : null;
  }

  const a = remove(tree.a, id);
  const b = remove(tree.b, id);
  if (!a) return b;
  if (!b) return a;
  if (a === tree.a && b === tree.b) return tree;
  return { ...tree, a, b };
}

/** Change the ratio of the split that owns this window. */
export function resize(tree, id, ratio) {
  if (!tree || tree.type === 'leaf') return tree;
  const clamped = Math.min(0.85, Math.max(0.15, ratio));
  if (tree.a.type === 'leaf' && has(tree.a, id)) return { ...tree, ratio: clamped };
  if (tree.b.type === 'leaf' && has(tree.b, id)) return { ...tree, ratio: 1 - clamped };
  return { ...tree, a: resize(tree.a, id, ratio), b: resize(tree.b, id, ratio) };
}

/**
 * Exchange two windows' places in the tree.
 *
 * Only the leaves move, so every split and ratio stays put: the layout keeps
 * its shape and the two windows trade the slots they occupy. A stacked slot
 * moves whole.
 *
 * @param {object|null} tree
 * @param {string} a
 * @param {string} b
 * @returns {object|null}
 */
export function swap(tree, a, b) {
  if (!tree || a === b) return tree;
  const first = find(tree, a);
  const second = find(tree, b);
  if (first && first === second) return tree;
  const walk = (n) => {
    if (!n) return n;
    if (n.type === 'leaf') {
      if (n === first) return second || leaf(b);
      if (n === second) return first || leaf(a);
      return n;
    }
    return { ...n, a: walk(n.a), b: walk(n.b) };
  };
  return walk(tree);
}

/**
 * Move the divider a window shares along one axis.
 *
 * Left/Right change the pane's width and Up/Down its height -- i3's semantics,
 * where the direction names the dimension to grow rather than the way the
 * window travels. The sign depends on which side of the split the window sits
 * on: the `a` branch grows as the ratio rises, the `b` branch as it falls, so
 * the same key produces the same visible result from either side.
 *
 * Splits on the other axis are skipped, so pressing Right from inside a stack
 * of horizontal splits walks up to the nearest vertical one instead of doing
 * nothing.
 *
 * @param {object|null} tree
 * @param {string} id
 * @param {'left'|'right'|'up'|'down'} direction
 * @param {number} step - fraction of the split to move
 * @returns {object|null} the tree, returned unchanged when there is no divider
 *                        to move or it is already at its limit
 */
export function resizeDirection(tree, id, direction, step = 0.05) {
  const axis = direction === 'left' || direction === 'right' ? 'v' : 'h';
  const grow = direction === 'right' || direction === 'down';

  // Path from the root down to the leaf, so the *nearest* matching split wins.
  const path = [];
  const find = (node, trail) => {
    if (!node) return false;
    if (node.type === 'leaf') {
      if (!members(node).includes(id)) return false;
      path.push(...trail);
      return true;
    }
    return (
      find(node.a, [...trail, { node, branch: 'a' }]) ||
      find(node.b, [...trail, { node, branch: 'b' }])
    );
  };
  if (!find(tree, [])) return tree;

  const hit = [...path].reverse().find((entry) => entry.node.dir === axis);
  if (!hit) return tree;

  const delta = (hit.branch === 'a' ? 1 : -1) * (grow ? step : -step);
  const ratio = Math.min(0.85, Math.max(0.15, hit.node.ratio + delta));
  if (ratio === hit.node.ratio) return tree;

  // Rebuild only the spine down to the split that changed; the rest is shared,
  // so React sees new objects exactly where something actually moved.
  const rebuild = (node, depth) => {
    if (node === hit.node) return { ...node, ratio };
    const down = path[depth];
    if (!down) return node;
    return down.branch === 'a'
      ? { ...node, a: rebuild(node.a, depth + 1) }
      : { ...node, b: rebuild(node.b, depth + 1) };
  };
  return rebuild(tree, 0);
}

const clampRatio = (ratio) => Math.min(0.85, Math.max(0.15, ratio));

const flip = (dir) => (dir === 'v' ? 'h' : 'v');

/** Flip the direction of the split that directly owns this window. */
export function toggleDir(tree, id) {
  if (!tree || tree.type === 'leaf') return tree;
  const owns = (n) => n.type === 'leaf' && has(n, id);
  if (owns(tree.a) || owns(tree.b)) return { ...tree, dir: flip(tree.dir) };
  const a = toggleDir(tree.a, id);
  const b = toggleDir(tree.b, id);
  return a === tree.a && b === tree.b ? tree : { ...tree, a, b };
}

/** Flip every split: columns become rows and rows become columns. */
export function rotate(tree) {
  if (!tree || tree.type === 'leaf') return tree;
  return { ...tree, dir: flip(tree.dir), a: rotate(tree.a), b: rotate(tree.b) };
}

/** How many panes sit side by side along an axis. */
function span(node, dir) {
  if (node.type === 'leaf') return 1;
  const a = span(node.a, dir);
  const b = span(node.b, dir);
  return node.dir === dir ? a + b : Math.max(a, b);
}

/**
 * Share the space fairly.
 *
 * Each split is weighted by how many panes each side holds *along its own
 * axis*, so three columns come out as thirds rather than a half and two
 * quarters, while a stack inside a column still counts as one column.
 */
export function equalize(tree) {
  if (!tree || tree.type === 'leaf') return tree;
  const wa = span(tree.a, tree.dir);
  const wb = span(tree.b, tree.dir);
  const ratio = clampRatio(wa / (wa + wb));
  const a = equalize(tree.a);
  const b = equalize(tree.b);
  if (ratio === tree.ratio && a === tree.a && b === tree.b) return tree;
  return { ...tree, ratio, a, b };
}

/**
 * Set the ratio of the split at `path`, a string of 'a'/'b' steps from the
 * root ('' is the root). Unchanged when the path does not name a split.
 */
export function setRatio(tree, path, ratio) {
  if (!tree || tree.type === 'leaf') return tree;
  if (path === '') {
    const next = clampRatio(ratio);
    return next === tree.ratio ? tree : { ...tree, ratio: next };
  }
  const branch = path[0];
  if (branch !== 'a' && branch !== 'b') return tree;
  const child = setRatio(tree[branch], path.slice(1), ratio);
  return child === tree[branch] ? tree : { ...tree, [branch]: child };
}

/** Divide a split's rectangle into its two children and the gap between. */
function divide(n, r, gap) {
  /*
   * The gap comes out of the space before it is divided, and a deep enough
   * tree runs out of space to take it from: nesting a dozen splits down a
   * 960px column produced panes with negative height, which React then
   * rendered as a window with a negative size. Clamping here keeps every
   * rectangle valid however deep the tree goes — the pane can be tiny, but it
   * is never nonsense.
   */
  if (n.dir === 'v') {
    // The gap can never be wider than the space it divides: clamping only the
    // width left b offset by a full gap it did not have room for, so the pane
    // started past its parent's right edge. Shrink the gap instead, and the
    // two children always add back up to exactly what they were given.
    const g = Math.min(gap, Math.max(0, r.w));
    const usable = r.w - g;
    const aw = usable * n.ratio;
    return {
      a: { x: r.x, y: r.y, w: aw, h: r.h },
      handle: { x: r.x + aw, y: r.y, w: g, h: r.h },
      b: { x: r.x + aw + g, y: r.y, w: usable - aw, h: r.h },
    };
  }
  const g = Math.min(gap, Math.max(0, r.h));
  const usable = r.h - g;
  const ah = usable * n.ratio;
  return {
    a: { x: r.x, y: r.y, w: r.w, h: ah },
    handle: { x: r.x, y: r.y + ah, w: r.w, h: g },
    b: { x: r.x, y: r.y + ah + g, w: r.w, h: usable - ah },
  };
}

const snapRect = (r) => ({
  x: Math.round(r.x),
  y: Math.round(r.y),
  w: Math.max(0, Math.round(r.w)),
  h: Math.max(0, Math.round(r.h)),
});

/** Inset the whole area by one gap so tiled windows do not touch the edges. */
const inset = (rect, gap) => ({
  x: rect.x + gap,
  y: rect.y + gap,
  w: rect.w - gap * 2,
  h: rect.h - gap * 2,
});

/**
 * Every split in the tree with the rectangle it owns and the gap strip between
 * its two children — what a draggable divider needs.
 *
 * @returns {Array<{path:string, dir:'v'|'h', ratio:number, area:object, handle:object}>}
 */
export function splits(node, rect, gap = GAP) {
  const out = [];
  const walk = (n, r, path) => {
    if (!n || n.type === 'leaf') return;
    const parts = divide(n, r, gap);
    out.push({ path, dir: n.dir, ratio: n.ratio, area: snapRect(r), handle: snapRect(parts.handle) });
    walk(n.a, parts.a, `${path}a`);
    walk(n.b, parts.b, `${path}b`);
  };
  walk(node, inset(rect, gap), '');
  return out;
}

/**
 * Derive a rectangle for every leaf.
 *
 * @param {object|null} node
 * @param {{x:number,y:number,w:number,h:number}} rect - the area to fill
 * @param {number} gap - space between panes and around the edge
 * @returns {Map<string, {x:number,y:number,w:number,h:number}>}
 */
export function computeBounds(node, rect, gap = GAP) {
  const out = new Map();
  if (!node) return out;

  const walk = (n, r) => {
    if (n.type === 'leaf') {
      for (const id of members(n)) out.set(id, snapRect(r));
      return;
    }
    const parts = divide(n, r, gap);
    walk(n.a, parts.a);
    walk(n.b, parts.b);
  };

  walk(node, inset(rect, gap));

  return out;
}

/** Drop ids that no longer correspond to a tiled window. */
export function prune(tree, keepIds) {
  let next = tree;
  for (const id of ids(tree)) {
    if (!keepIds.has(id)) next = remove(next, id);
  }
  return next;
}
