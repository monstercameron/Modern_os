var __defProp = Object.defineProperty;
var __defProps = Object.defineProperties;
var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
var __getOwnPropSymbols = Object.getOwnPropertySymbols;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __propIsEnum = Object.prototype.propertyIsEnumerable;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __spreadValues = (a, b) => {
  for (var prop in b || (b = {}))
    if (__hasOwnProp.call(b, prop))
      __defNormalProp(a, prop, b[prop]);
  if (__getOwnPropSymbols)
    for (var prop of __getOwnPropSymbols(b)) {
      if (__propIsEnum.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    }
  return a;
};
var __spreadProps = (a, b) => __defProps(a, __getOwnPropDescs(b));
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// shell/focus/polyfill.js
var add = (on, name, value) => {
  if (!on[name]) Object.defineProperty(on, name, { value, writable: true, configurable: true });
};
add(Array.prototype, "flat", function flat() {
  return [].concat(...this);
});
add(Array.prototype, "flatMap", function flatMap(fn) {
  return [].concat(...this.map(fn));
});
add(Array.prototype, "at", function at(i) {
  return this[i < 0 ? this.length + i : i];
});
add(Object, "fromEntries", (entries) => {
  const out = {};
  for (const [key, value] of entries) out[key] = value;
  return out;
});

// Modern_os/src/kernel/layout/bsp.js
var bsp_exports = {};
__export(bsp_exports, {
  GAP: () => GAP,
  buried: () => buried,
  computeBounds: () => computeBounds,
  equalize: () => equalize,
  find: () => find,
  has: () => has,
  heir: () => heir,
  ids: () => ids,
  insert: () => insert,
  leaf: () => leaf,
  leaves: () => leaves,
  members: () => members,
  prune: () => prune,
  remove: () => remove,
  resize: () => resize,
  resizeDirection: () => resizeDirection,
  rotate: () => rotate,
  setRatio: () => setRatio,
  show: () => show,
  splits: () => splits,
  stackOnto: () => stackOnto,
  swap: () => swap,
  toggleDir: () => toggleDir,
  unstack: () => unstack
});
var GAP = 8;
var leaf = (id) => ({ type: "leaf", id });
var split = (dir, a, b, ratio = 0.5) => ({ type: "split", dir, ratio, a, b });
var members = (node) => node.stack || [node.id];
var slot = (list, shown) => list.length > 1 ? { type: "leaf", id: shown, stack: list } : leaf(list[0]);
function without(node, id) {
  const at2 = node.stack.indexOf(id);
  const rest = node.stack.filter((m) => m !== id);
  return slot(rest, node.id === id ? rest[at2 % rest.length] : node.id);
}
function ids(node) {
  if (!node) return [];
  if (node.type === "leaf") return members(node);
  return [...ids(node.a), ...ids(node.b)];
}
function has(node, id) {
  if (!node) return false;
  if (node.type === "leaf") return members(node).includes(id);
  return has(node.a, id) || has(node.b, id);
}
function leaves(node) {
  if (!node) return [];
  if (node.type === "leaf") return [node];
  return [...leaves(node.a), ...leaves(node.b)];
}
function find(node, id) {
  return leaves(node).find((l) => members(l).includes(id)) || null;
}
function buried(node) {
  return leaves(node).flatMap((l) => l.stack ? l.stack.filter((m) => m !== l.id) : []);
}
function heir(tree, id) {
  const node = find(tree, id);
  return (node == null ? void 0 : node.stack) ? without(node, id).id : null;
}
function replaceLeaf(tree, target, next) {
  if (tree.type === "leaf") return tree === target ? next : tree;
  const a = replaceLeaf(tree.a, target, next);
  const b = replaceLeaf(tree.b, target, next);
  return a === tree.a && b === tree.b ? tree : __spreadProps(__spreadValues({}, tree), { a, b });
}
function show(tree, id) {
  const node = find(tree, id);
  if (!node || node.id === id) return tree;
  return replaceLeaf(tree, node, __spreadProps(__spreadValues({}, node), { id }));
}
function stackOnto(tree, id, targetId, at2) {
  const current = find(tree, targetId);
  if (!current || id === targetId) return tree;
  if (members(current).includes(id)) return show(tree, id);
  const rest = remove(tree, id);
  const target = find(rest, targetId);
  const list = [...members(target)];
  list.splice(at2 != null ? at2 : list.length, 0, id);
  return replaceLeaf(rest, target, slot(list, id));
}
function unstack(tree, id, dir) {
  const node = find(tree, id);
  if (!(node == null ? void 0 : node.stack)) return tree;
  return replaceLeaf(tree, node, split(dir, without(node, id), leaf(id)));
}
function lastLeaf(node) {
  if (!node) return null;
  if (node.type === "leaf") return node;
  return lastLeaf(node.b) || lastLeaf(node.a);
}
function insert(tree, id, targetId = null, rects = /* @__PURE__ */ new Map(), forcedDir = null) {
  var _a;
  if (!tree) return leaf(id);
  if (has(tree, id)) return tree;
  const target = targetId && has(tree, targetId) ? targetId : (_a = lastLeaf(tree)) == null ? void 0 : _a.id;
  if (!target) return leaf(id);
  const rect = rects.get(target);
  const dir = forcedDir || (!rect || rect.w >= rect.h ? "v" : "h");
  const replace = (node) => {
    if (!node) return node;
    if (node.type === "leaf") {
      return members(node).includes(target) ? split(dir, node, leaf(id)) : node;
    }
    return __spreadProps(__spreadValues({}, node), { a: replace(node.a), b: replace(node.b) });
  };
  return replace(tree);
}
function remove(tree, id) {
  if (!tree) return null;
  if (tree.type === "leaf") {
    if (!members(tree).includes(id)) return tree;
    return tree.stack ? without(tree, id) : null;
  }
  const a = remove(tree.a, id);
  const b = remove(tree.b, id);
  if (!a) return b;
  if (!b) return a;
  if (a === tree.a && b === tree.b) return tree;
  return __spreadProps(__spreadValues({}, tree), { a, b });
}
function resize(tree, id, ratio) {
  if (!tree || tree.type === "leaf") return tree;
  const clamped = Math.min(0.85, Math.max(0.15, ratio));
  if (tree.a.type === "leaf" && has(tree.a, id)) return __spreadProps(__spreadValues({}, tree), { ratio: clamped });
  if (tree.b.type === "leaf" && has(tree.b, id)) return __spreadProps(__spreadValues({}, tree), { ratio: 1 - clamped });
  return __spreadProps(__spreadValues({}, tree), { a: resize(tree.a, id, ratio), b: resize(tree.b, id, ratio) });
}
function swap(tree, a, b) {
  if (!tree || a === b) return tree;
  const first = find(tree, a);
  const second = find(tree, b);
  if (first && first === second) return tree;
  const walk = (n) => {
    if (!n) return n;
    if (n.type === "leaf") {
      if (n === first) return second || leaf(b);
      if (n === second) return first || leaf(a);
      return n;
    }
    return __spreadProps(__spreadValues({}, n), { a: walk(n.a), b: walk(n.b) });
  };
  return walk(tree);
}
function resizeDirection(tree, id, direction, step = 0.05) {
  const axis = direction === "left" || direction === "right" ? "v" : "h";
  const grow = direction === "right" || direction === "down";
  const path = [];
  const find2 = (node, trail) => {
    if (!node) return false;
    if (node.type === "leaf") {
      if (!members(node).includes(id)) return false;
      path.push(...trail);
      return true;
    }
    return find2(node.a, [...trail, { node, branch: "a" }]) || find2(node.b, [...trail, { node, branch: "b" }]);
  };
  if (!find2(tree, [])) return tree;
  const hit = [...path].reverse().find((entry) => entry.node.dir === axis);
  if (!hit) return tree;
  const delta = (hit.branch === "a" ? 1 : -1) * (grow ? step : -step);
  const ratio = Math.min(0.85, Math.max(0.15, hit.node.ratio + delta));
  if (ratio === hit.node.ratio) return tree;
  const rebuild = (node, depth) => {
    if (node === hit.node) return __spreadProps(__spreadValues({}, node), { ratio });
    const down = path[depth];
    if (!down) return node;
    return down.branch === "a" ? __spreadProps(__spreadValues({}, node), { a: rebuild(node.a, depth + 1) }) : __spreadProps(__spreadValues({}, node), { b: rebuild(node.b, depth + 1) });
  };
  return rebuild(tree, 0);
}
var clampRatio = (ratio) => Math.min(0.85, Math.max(0.15, ratio));
var flip = (dir) => dir === "v" ? "h" : "v";
function toggleDir(tree, id) {
  if (!tree || tree.type === "leaf") return tree;
  const owns = (n) => n.type === "leaf" && has(n, id);
  if (owns(tree.a) || owns(tree.b)) return __spreadProps(__spreadValues({}, tree), { dir: flip(tree.dir) });
  const a = toggleDir(tree.a, id);
  const b = toggleDir(tree.b, id);
  return a === tree.a && b === tree.b ? tree : __spreadProps(__spreadValues({}, tree), { a, b });
}
function rotate(tree) {
  if (!tree || tree.type === "leaf") return tree;
  return __spreadProps(__spreadValues({}, tree), { dir: flip(tree.dir), a: rotate(tree.a), b: rotate(tree.b) });
}
function span(node, dir) {
  if (node.type === "leaf") return 1;
  const a = span(node.a, dir);
  const b = span(node.b, dir);
  return node.dir === dir ? a + b : Math.max(a, b);
}
function equalize(tree) {
  if (!tree || tree.type === "leaf") return tree;
  const wa = span(tree.a, tree.dir);
  const wb = span(tree.b, tree.dir);
  const ratio = clampRatio(wa / (wa + wb));
  const a = equalize(tree.a);
  const b = equalize(tree.b);
  if (ratio === tree.ratio && a === tree.a && b === tree.b) return tree;
  return __spreadProps(__spreadValues({}, tree), { ratio, a, b });
}
function setRatio(tree, path, ratio) {
  if (!tree || tree.type === "leaf") return tree;
  if (path === "") {
    const next = clampRatio(ratio);
    return next === tree.ratio ? tree : __spreadProps(__spreadValues({}, tree), { ratio: next });
  }
  const branch = path[0];
  if (branch !== "a" && branch !== "b") return tree;
  const child = setRatio(tree[branch], path.slice(1), ratio);
  return child === tree[branch] ? tree : __spreadProps(__spreadValues({}, tree), { [branch]: child });
}
function divide(n, r, gap) {
  if (n.dir === "v") {
    const g2 = Math.min(gap, Math.max(0, r.w));
    const usable2 = r.w - g2;
    const aw = usable2 * n.ratio;
    return {
      a: { x: r.x, y: r.y, w: aw, h: r.h },
      handle: { x: r.x + aw, y: r.y, w: g2, h: r.h },
      b: { x: r.x + aw + g2, y: r.y, w: usable2 - aw, h: r.h }
    };
  }
  const g = Math.min(gap, Math.max(0, r.h));
  const usable = r.h - g;
  const ah = usable * n.ratio;
  return {
    a: { x: r.x, y: r.y, w: r.w, h: ah },
    handle: { x: r.x, y: r.y + ah, w: r.w, h: g },
    b: { x: r.x, y: r.y + ah + g, w: r.w, h: usable - ah }
  };
}
var snapRect = (r) => ({
  x: Math.round(r.x),
  y: Math.round(r.y),
  w: Math.max(0, Math.round(r.w)),
  h: Math.max(0, Math.round(r.h))
});
var inset = (rect, gap) => ({
  x: rect.x + gap,
  y: rect.y + gap,
  w: rect.w - gap * 2,
  h: rect.h - gap * 2
});
function splits(node, rect, gap = GAP) {
  const out = [];
  const walk = (n, r, path) => {
    if (!n || n.type === "leaf") return;
    const parts = divide(n, r, gap);
    out.push({ path, dir: n.dir, ratio: n.ratio, area: snapRect(r), handle: snapRect(parts.handle) });
    walk(n.a, parts.a, `${path}a`);
    walk(n.b, parts.b, `${path}b`);
  };
  walk(node, inset(rect, gap), "");
  return out;
}
function computeBounds(node, rect, gap = GAP) {
  const out = /* @__PURE__ */ new Map();
  if (!node) return out;
  const walk = (n, r) => {
    if (n.type === "leaf") {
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
function prune(tree, keepIds) {
  let next = tree;
  for (const id of ids(tree)) {
    if (!keepIds.has(id)) next = remove(next, id);
  }
  return next;
}

// Modern_os/src/utils/constants.js
var TB = 40;
var SN = { NONE: "NONE", LEFT: "LEFT", RIGHT: "RIGHT", TOP: "TOP", BOTTOM: "BOTTOM", FULL: "FULL", QUAD: "QUAD" };
var B0 = { x: 120, y: TB + 12, w: 760, h: 500 };

// Modern_os/src/kernel/layout/sides.js
var LABEL_H = 22;
var SIDES = ["top", "right", "bottom", "left"];
var SHAPE = 1.2;
var WIDEST = 1.8;
var ROW_SHARE = 0.19;
var COLUMN_SHARE = 0.2;
var MIDDLE_SHARE = 0.45;
var MIN_W = 110;
var MIN_H = 80;
var MAX_LANES = 12;
var ALIKE = 1.35;
var ROW = { along: MIN_W, across: MIN_H + LABEL_H };
var COLUMN = { along: MIN_H + LABEL_H, across: MIN_W };
var clamp = (n, low, high) => Math.min(high, Math.max(low, n));
var share = (length, n, gap) => (length - (n - 1) * gap) / n;
var edge = (i, n, length, gap) => Math.round(i * (length + gap) / n);
var part = (i, n, length, gap) => {
  const at2 = edge(i, n, length, gap);
  return { at: at2, size: Math.max(1, edge(i + 1, n, length, gap) - gap - at2) };
};
function lanesFor(count, length, budget, least, gap) {
  let lanes = 1;
  let best = -Infinity;
  for (let n = 1; n <= Math.min(count, MAX_LANES); n += 1) {
    const score = Math.min(
      1,
      share(budget, n, gap) / least.across,
      share(length, Math.ceil(count / n), gap) / least.along
    );
    if (score > best + 0.02) {
      lanes = n;
      best = score;
    }
  }
  return lanes;
}
function rowStrip(count, area, budget, gap) {
  if (!count) return null;
  const lanes = lanesFor(count, area.w, budget, ROW, gap);
  const each = Math.ceil(count / lanes);
  const most = Math.min(Math.max(area.h * ROW_SHARE, ROW.across), share(budget, lanes, gap));
  const wanted = share(area.w, each, gap) / SHAPE + LABEL_H;
  const depth = Math.floor(clamp(wanted, Math.min(ROW.across, most), most));
  return { count, lanes, each, depth: Math.max(LABEL_H + 1, depth) };
}
function columnStrip(count, area, length, budget, row, gap, fromEnd) {
  var _a;
  if (!count) return null;
  const lanes = lanesFor(count, length, budget, COLUMN, gap);
  const picture = Math.max(1, share(length, Math.ceil(count / lanes), gap) - LABEL_H);
  const most = Math.min(Math.max(area.w * COLUMN_SHARE, COLUMN.across), share(budget, lanes, gap));
  const least = Math.min(COLUMN.across, most);
  const wanted = clamp(picture * SHAPE, least, most);
  const lined = Array.from({ length: (_a = row == null ? void 0 : row.each) != null ? _a : 0 }, (_, i) => fromEnd ? area.w - edge(row.each - i - 1, row.each, area.w, gap) : edge(i + 1, row.each, area.w, gap) - gap).filter((w) => w >= least && w <= most && w <= picture * WIDEST);
  const off = (w) => Math.abs(Math.log(w / wanted));
  const depth = lined.length ? lined.reduce((best, w) => off(w) < off(best) ? w : best) : Math.floor(wanted);
  return { count, lanes, depth: Math.max(1, depth) };
}
function alike(a, b) {
  if (!a || !b) return;
  const low = Math.min(a.depth, b.depth);
  const high = Math.max(a.depth, b.depth);
  if (high - low <= 1 || high > low * ALIKE) return;
  a.depth = low;
  b.depth = low;
}
var thickness = (strip2, gap) => strip2 ? strip2.lanes * strip2.depth + (strip2.lanes - 1) * gap : 0;
function rowSlots(strip2, area, y, gap) {
  if (!strip2) return [];
  const { count, lanes, depth } = strip2;
  return Array.from({ length: lanes }, (_, lane) => {
    const held = Math.floor(count / lanes) + Number(lane < count % lanes);
    return Array.from({ length: held }, (__, i) => {
      const { at: at2, size } = part(i, held, area.w, gap);
      return { x: area.x + at2, y: y + lane * (depth + gap), w: size, h: depth - LABEL_H };
    });
  }).flat();
}
function columnSlots(strip2, level2, x, gap) {
  if (!strip2) return [];
  const { count, lanes, depth } = strip2;
  return Array.from({ length: count }, (_, i) => {
    const lane = i % lanes;
    const { at: at2, size } = part(Math.floor(i / lanes), Math.ceil((count - lane) / lanes), level2.h, gap);
    return { x: x + lane * (depth + gap), y: level2.y + at2, w: depth, h: Math.max(1, size - LABEL_H) };
  });
}
var within = (bounds, gap) => ({
  x: bounds.x + gap,
  y: bounds.y + gap,
  w: bounds.w - gap * 2,
  h: bounds.h - gap * 2
});
function strips(area, gap, counts) {
  const budget = (length, a, b) => length * (1 - MIDDLE_SHARE) / (Number(!!a) + Number(!!b) || 1) - gap;
  const inset2 = (strip2) => strip2 ? thickness(strip2, gap) + gap : 0;
  const tall = budget(area.h, counts.top, counts.bottom);
  const top = rowStrip(counts.top, area, tall, gap);
  const bottom = rowStrip(counts.bottom, area, tall, gap);
  alike(top, bottom);
  const level2 = { y: area.y + inset2(top), h: Math.max(1, area.h - inset2(top) - inset2(bottom)) };
  const wide = budget(area.w, counts.left, counts.right);
  const column = (count, fromEnd) => columnStrip(
    count,
    area,
    level2.h,
    wide,
    top != null ? top : bottom,
    gap,
    fromEnd
  );
  const left = column(counts.left, false);
  const right = column(counts.right, true);
  alike(left, right);
  return {
    centre: {
      x: area.x + inset2(left),
      y: level2.y,
      w: Math.max(1, area.w - inset2(left) - inset2(right)),
      h: level2.h
    },
    slots: {
      top: rowSlots(top, area, area.y, gap),
      right: columnSlots(right, level2, area.x + area.w - thickness(right, gap), gap),
      bottom: rowSlots(bottom, area, area.y + area.h - thickness(bottom, gap), gap),
      left: columnSlots(left, level2, area.x, gap)
    }
  };
}
function sidedRing(bounds, gap, seats) {
  const counts = Object.fromEntries(SIDES.map((side) => [side, seats.filter((s) => s === side).length]));
  const { centre, slots } = strips(within(bounds, gap), gap, counts);
  const taken = Object.fromEntries(SIDES.map((side) => [side, 0]));
  return { centre, slots: seats.map((side) => slots[side][taken[side]++]) };
}

// Modern_os/src/kernel/layout/ring.js
var MAX_SCALE = 1 / 3;
var SMALLEST_SCALE = 0.02;
var MIN_W2 = 110;
var MIN_H2 = 80;
var CRAMPED_H = 40;
var ALL_ROUND = ["top", "right", "bottom", "left"];
var isColumn = (side) => side === "left" || side === "right";
function arrangements(count, { w, h }) {
  const wide = w >= h;
  const pair = wide ? ["left", "right"] : ["top", "bottom"];
  let wanted = [pair];
  if (count === 1) wanted = wide ? [["right"], ["bottom"]] : [["bottom"], ["right"]];
  if (count >= 4) wanted = [ALL_ROUND, pair];
  const typical = (length) => length * MAX_SCALE / (1 + 2 * MAX_SCALE);
  const readable = (side) => isColumn(side) ? typical(w) >= MIN_W2 : typical(h) >= MIN_H2;
  const usable = wanted.map((sides) => sides.filter(readable)).filter((sides) => sides.length);
  return usable.length ? usable : [[wide ? "right" : "bottom"]];
}
function frame(area, gap, sides, scale) {
  const used = (side) => sides.includes(side);
  const columns = Number(used("left")) + Number(used("right"));
  const rows = Number(used("top")) + Number(used("bottom"));
  const w = Math.max(1, area.w - columns * gap) / (1 + columns * scale);
  const h = Math.max(1, area.h - rows * (LABEL_H + gap)) / (1 + rows * scale);
  const thumb = { w: w * scale, h: h * scale };
  const middle = {
    x: area.x + (used("left") ? thumb.w + gap : 0),
    y: area.y + (used("top") ? thumb.h + LABEL_H + gap : 0),
    w,
    h
  };
  const room = (side) => isColumn(side) ? Math.floor((h + gap) / (thumb.h + LABEL_H + gap)) : Math.floor((area.w + gap) / (thumb.w + gap));
  return { sides, middle, thumb, room };
}
function share2(count, sides, room) {
  const held = Object.fromEntries(sides.map((side) => [side, 0]));
  const fullness = (side) => (held[side] + 1) / room(side);
  for (let i = 0; i < count; i += 1) {
    const free = sides.filter((side) => held[side] < room(side));
    if (!free.length) return null;
    held[free.reduce((best, side) => fullness(side) < fullness(best) ? side : best)] += 1;
  }
  return held;
}
function fit(count, area, gap, sides) {
  for (let scale = MAX_SCALE; scale >= SMALLEST_SCALE; scale -= 5e-3) {
    const shape = frame(area, gap, sides, scale);
    const held = share2(count, sides, shape.room);
    if (held) return __spreadProps(__spreadValues({}, shape), { held });
  }
  return null;
}
function arrange(count, area, gap) {
  const size = ({ thumb }) => thumb.w * thumb.h;
  const biggest = (options) => options.map((sides) => fit(count, area, gap, sides)).filter(Boolean).reduce((best, next) => !best || size(next) > size(best) * 1.02 ? next : best, null);
  let chosen = biggest(arrangements(count, area));
  if (!chosen || chosen.thumb.h < CRAMPED_H) {
    chosen = biggest(chosen ? [chosen.sides, ALL_ROUND] : [ALL_ROUND]);
  }
  if (chosen) return chosen;
  const held = Object.fromEntries(ALL_ROUND.map((side, i) => [
    side,
    Math.floor(count / 4) + (i < count % 4 ? 1 : 0)
  ]));
  return __spreadProps(__spreadValues({}, frame(area, gap, ALL_ROUND, SMALLEST_SCALE)), { held });
}
function level(held) {
  const counts = __spreadValues({ top: 0, right: 0, bottom: 0, left: 0 }, held);
  for (const column of ["right", "left"]) {
    const row = counts.top >= counts.bottom ? "top" : "bottom";
    if (counts[column] === 1 && counts[row] > 2) {
      counts[row] -= 1;
      counts[column] += 1;
    }
  }
  return counts;
}
function ring(bounds, gap, count) {
  const area = within(bounds, gap);
  if (count <= 0) return { centre: area, slots: [] };
  const { sides, held } = arrange(count, area, gap);
  const { centre, slots: { top, right, bottom, left } } = strips(area, gap, level(held));
  const clockwise = sides.some(isColumn) && sides.some((side) => !isColumn(side));
  const slots = clockwise ? [...top, ...right, ...bottom.reverse(), ...left.reverse()] : [...top, ...left, ...right, ...bottom];
  return { centre, slots };
}

// Modern_os/src/kernel/layout/drop.js
var EDGE = 0.3;
var SIDES2 = ["left", "right", "top", "bottom"];
function paneAt(rects, point, slack = 0) {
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
function zoneAt(rect, point) {
  const x = (point.x - rect.x) / Math.max(1, rect.w);
  const y = (point.y - rect.y) / Math.max(1, rect.h);
  const distances = [x, 1 - x, y, 1 - y];
  const nearest = Math.min(...distances);
  return nearest < EDGE ? SIDES2[distances.indexOf(nearest)] : "center";
}
var replaceLeaf2 = (tree, target, next) => {
  if (tree.type === "leaf") return tree === target ? next : tree;
  const a = replaceLeaf2(tree.a, target, next);
  const b = replaceLeaf2(tree.b, target, next);
  return a === tree.a && b === tree.b ? tree : __spreadProps(__spreadValues({}, tree), { a, b });
};
var arranged = (node, dir, a, b) => !!node && node.type !== "leaf" && (node.dir === dir && node.a === a && node.b === b || arranged(node.a, dir, a, b) || arranged(node.b, dir, a, b));
function dock(tree, id, targetId, side) {
  if (!SIDES2.includes(side) || id === targetId) return tree;
  const source = find(tree, id);
  const target = find(tree, targetId);
  if (!source || !target) return tree;
  const dir = side === "left" || side === "right" ? "v" : "h";
  const first = side === "left" || side === "top";
  if (!source.stack && arranged(tree, dir, first ? source : target, first ? target : source)) {
    return tree;
  }
  const rest = remove(tree, id);
  const slot2 = find(rest, targetId);
  const moved = leaf(id);
  return replaceLeaf2(rest, slot2, {
    type: "split",
    dir,
    ratio: 0.5,
    a: first ? moved : slot2,
    b: first ? slot2 : moved
  });
}

// Modern_os/src/kernel/focusCentre.js
function relabel(node, now) {
  if (node.type === "leaf") {
    const id = now.get(node.id);
    if (id === void 0) return null;
    return id === node.id ? node : leaf(id);
  }
  const a = relabel(node.a, now);
  const b = relabel(node.b, now);
  if (!a) return b;
  if (!b) return a;
  return a === node.a && b === node.b ? node : __spreadProps(__spreadValues({}, node), { a, b });
}
var handOver = (tree, from, to) => relabel(tree, new Map(ids(tree).map((id) => [id, id === from ? to : id])));
var heldCount = (view) => ids(view.centre).length;
var ringOf = (view) => view.order.slice(heldCount(view));
var arranged2 = (view, centre, ring2, at2 = view.at) => __spreadProps(__spreadValues({}, view), { centre, order: [...ids(centre), ...ring2], at: at2 });
function placeInCentre(view, id, targetId, side) {
  if (id === targetId || !view.order.includes(id) || !has(view.centre, targetId)) return view;
  const inside2 = has(view.centre, id);
  const ring2 = ringOf(view);
  if (side === "center") {
    if (inside2) return arranged2(view, swap(view.centre, id, targetId), ring2, id);
    const traded = ring2.map((slot2) => slot2 === id ? targetId : slot2);
    return arranged2(view, handOver(view.centre, targetId, id), traded, id);
  }
  if (!SIDES2.includes(side)) return view;
  const centre = dock(inside2 ? view.centre : insert(view.centre, id, targetId), id, targetId, side);
  if (centre === view.centre) return view;
  return arranged2(view, centre, ring2.filter((slot2) => slot2 !== id), id);
}
function sendToRing(view, id, seat) {
  if (!has(view.centre, id) || heldCount(view) < 2) return view;
  const ring2 = ringOf(view);
  ring2.splice(Math.max(0, Math.min(seat != null ? seat : ring2.length, ring2.length)), 0, id);
  const centre = remove(view.centre, id);
  return arranged2(view, centre, ring2, view.at === id ? ids(centre)[0] : view.at);
}

// Modern_os/src/kernel/focusArrange.js
var HOLDS = { right: 3, left: 3, bottom: 5, top: 5 };
var EDGE_SHARE = 0.07;
var EDGE_MIN = 28;
var EDGE_MAX = 96;
var areaOf = ({ viewport }) => ({ x: 0, y: TB, w: viewport.w, h: viewport.h - TB });
var sideFrame = (view, env, ids2) => sidedRing(areaOf(env), env.gap, ids2.map((id) => {
  var _a;
  return (_a = view.sides[id]) != null ? _a : "right";
}));
function sideOf(slot2, centre) {
  if (slot2.y + slot2.h <= centre.y + 1) return "top";
  if (slot2.y >= centre.y + centre.h - 1) return "bottom";
  return slot2.x + slot2.w <= centre.x + 1 ? "left" : "right";
}
function bySide(view, frame2) {
  var _a, _b;
  const sides = Object.fromEntries(SIDES.map((side) => [side, []]));
  const tiles = ringOf(view).map((id, i) => ({ id, slot: frame2.slots[i] }));
  if (!view.sides) tiles.sort((a, b) => a.slot.x - b.slot.x || a.slot.y - b.slot.y);
  for (const { id, slot: slot2 } of tiles) {
    sides[(_b = (_a = view.sides) == null ? void 0 : _a[id]) != null ? _b : sideOf(slot2, frame2.centre)].push(id);
  }
  return sides;
}
function placeOf(view, frame2, id) {
  const sides = bySide(view, frame2);
  const side = SIDES.find((s) => sides[s].includes(id));
  return side ? { side, index: sides[side].indexOf(id) } : null;
}
function moveTile(view, frame2, id, side, index = Infinity) {
  const from = placeOf(view, frame2, id);
  if (!from || !SIDES.includes(side)) return view;
  const sides = bySide(view, frame2);
  const along = sides[side].filter((other) => other !== id);
  const to = Math.max(0, Math.min(index, along.length));
  if (side === from.side && to === from.index) return view;
  sides[from.side] = sides[from.side].filter((other) => other !== id);
  along.splice(to, 0, id);
  sides[side] = along;
  const ring2 = SIDES.flatMap((s) => sides[s]);
  const kept = __spreadValues({}, view.sides);
  for (const s of SIDES) for (const tile of sides[s]) kept[tile] = s;
  return __spreadProps(__spreadValues({}, view), { order: [...view.order.slice(0, -ring2.length), ...ring2], sides: kept });
}
function arrangeOn(view, frame2, env, [row, column]) {
  const sides = bySide(view, frame2);
  const others = SIDES.filter((s) => s !== row && s !== column);
  const ring2 = [row, ...others, column].flatMap((s) => sides[s]);
  if (!ring2.length) return view;
  const { w, h } = within(areaOf(env), env.gap);
  const share3 = Math.round(ring2.length * w / (w + h * 0.8));
  const inRow = Math.max(1, Math.min(ring2.length - 1, share3));
  const dealt = { [row]: ring2.slice(0, inRow), [column]: ring2.slice(inRow) };
  const kept = __spreadValues({}, view.sides);
  for (const s of [row, column]) for (const id of dealt[s]) kept[id] = s;
  const order = SIDES.flatMap((s) => {
    var _a;
    return (_a = dealt[s]) != null ? _a : [];
  });
  const unmoved = view.sides && ringOf(view).every(
    (id, i) => order[i] === id && view.sides[id] === kept[id]
  );
  if (unmoved) return view;
  return __spreadProps(__spreadValues({}, view), { order: [...view.order.slice(0, -order.length), ...order], sides: kept });
}
function resume(left, view, centre, ids2) {
  const was = ringOf(left);
  const fresh = ids2.filter((id) => !was.includes(id));
  const ring2 = was.map((id) => ids2.includes(id) ? id : fresh.shift()).filter(Boolean);
  return keepSides(left, arranged2(view, centre, [...ring2, ...fresh]));
}
function automatic(view) {
  if (!view.sides) return view;
  const rest = __spreadValues({}, view);
  delete rest.sides;
  delete rest.spare;
  return rest;
}
function placeOnSide(view, frame2, env, tree, { id, side, index, step, preset }) {
  if (preset) return arrangeOn(view, frame2, env, preset);
  if (!side && !step) return automatic(view);
  const slot2 = ringOf(view).find((s) => {
    const leaf2 = find(tree, s);
    return !!leaf2 && members(leaf2).includes(id);
  });
  if (!slot2) return view;
  if (!step) return moveTile(view, frame2, slot2, side, index);
  const at2 = placeOf(view, frame2, slot2);
  return moveTile(view, frame2, slot2, at2.side, Math.max(0, at2.index + step));
}
function emptiest(sides, ring2) {
  const count = (side) => ring2.filter((id) => sides[id] === side).length;
  const fullness = (side) => (count(side) + 1) / HOLDS[side];
  return Object.keys(HOLDS).filter(count).reduce((best, side) => !best || fullness(side) < fullness(best) ? side : best, null);
}
function keepSides(before, after) {
  var _a, _b, _c;
  if (!(before == null ? void 0 : before.sides) || !(after == null ? void 0 : after.sides)) return after;
  const was = ringOf(before);
  const now = ringOf(after);
  const gone = was.filter((id) => !now.includes(id));
  const arrived = now.filter((id) => !was.includes(id));
  if (!gone.length && !arrived.length) return after;
  const sides = {};
  for (const id of after.order) if (after.sides[id]) sides[id] = after.sides[id];
  const spare = now.length ? after.spare : before.sides[gone[0]];
  const free = [...gone];
  for (const id of arrived) {
    const same = free.findIndex((other) => was.indexOf(other) === now.indexOf(id));
    const [from] = free.splice(Math.max(0, same), 1);
    if (from !== void 0) sides[id] = before.sides[from];
    else (_c = sides[id]) != null ? _c : sides[id] = (_b = (_a = emptiest(sides, now)) != null ? _a : spare) != null ? _b : "right";
  }
  return spare ? __spreadProps(__spreadValues({}, after), { sides, spare }) : __spreadProps(__spreadValues({}, after), { sides });
}
function sideAt(point, area, centre) {
  var _a, _b;
  if (point.y < centre.y) return "top";
  if (point.y >= centre.y + centre.h) return "bottom";
  if (point.x < centre.x) return "left";
  if (point.x >= centre.x + centre.w) return "right";
  const band = (length) => Math.min(EDGE_MAX, Math.max(EDGE_MIN, length * EDGE_SHARE));
  const near = [
    ["top", (point.y - area.y) / band(area.h)],
    ["bottom", (area.y + area.h - point.y) / band(area.h)],
    ["left", (point.x - area.x) / band(area.w)],
    ["right", (area.x + area.w - point.x) / band(area.w)]
  ].filter(([, depth]) => depth < 1).sort((a, b) => a[1] - b[1]);
  return (_b = (_a = near[0]) == null ? void 0 : _a[0]) != null ? _b : null;
}
function dropAt(view, frame2, env, id, point) {
  const side = sideAt(point, areaOf(env), frame2.centre);
  if (!side) return null;
  const sides = bySide(view, frame2);
  const seats = SIDES.flatMap((s) => Array(
    sides[s].filter((other) => other !== id).length + Number(s === side)
  ).fill(s));
  const { slots } = sidedRing(areaOf(env), env.gap, seats);
  const far = (slot2) => Math.hypot(
    point.x - slot2.x - slot2.w / 2,
    point.y - slot2.y - (slot2.h + LABEL_H) / 2
  );
  const along = slots.filter((_, i) => seats[i] === side).map(far);
  return { side, index: along.indexOf(Math.min(...along)) };
}

// Modern_os/src/kernel/focusView.js
var tilingArea = ({ viewport }) => ({ x: 0, y: TB, w: viewport.w, h: viewport.h - TB });
var centreOf = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
var holds = (tree, slotId, id) => {
  const leaf2 = find(tree, slotId);
  return !!leaf2 && members(leaf2).includes(id);
};
function viewFrame(view, env) {
  const held = heldCount(view);
  if (view.sides) return __spreadValues({ held }, sideFrame(view, env, ringOf(view)));
  return __spreadValues({ held }, ring(tilingArea(env), env.gap, view.order.length - held));
}
var around = (r, gap) => ({ x: r.x - gap, y: r.y - gap, w: r.w + gap * 2, h: r.h + gap * 2 });
var centreBounds = (tree, middle, gap) => computeBounds(tree, around(middle, gap), gap);
function recall(kept, tree) {
  var _a;
  if (!kept) return null;
  const now = /* @__PURE__ */ new Map();
  const taken = /* @__PURE__ */ new Set();
  for (const id of ids(kept.centre)) {
    const leaf2 = find(tree, id);
    if (!leaf2 || taken.has(leaf2)) continue;
    taken.add(leaf2);
    now.set(id, leaf2.id);
  }
  const centre = relabel(kept.centre, now);
  return centre && __spreadProps(__spreadValues({}, kept), { centre, at: (_a = now.get(kept.at)) != null ? _a : ids(centre)[0] });
}
function enterView(state, workspace) {
  const tree = state.layouts[workspace] || null;
  const leaves2 = leaves(tree);
  if (!leaves2.length) return null;
  const byId = new Map(state.windows.map((w) => [w.id, w]));
  const depth = (leaf2) => Math.max(...members(leaf2).map((id) => byId.get(id).z));
  const inUse = leaves2.find((leaf2) => members(leaf2).includes(state.activeId));
  const kept = recall(state.focusMemory[workspace], tree);
  let centre = kept == null ? void 0 : kept.centre;
  let at2 = kept == null ? void 0 : kept.at;
  if (!kept) {
    at2 = (inUse != null ? inUse : leaves2.reduce((top, leaf2) => depth(leaf2) > depth(top) ? leaf2 : top)).id;
    centre = leaf(at2);
  } else if (inUse) {
    if (!has(centre, inUse.id)) centre = handOver(centre, at2, inUse.id);
    at2 = inUse.id;
  }
  const others = leaves2.filter((leaf2) => !has(centre, leaf2.id));
  const left = state.focusMemory[workspace];
  if (left == null ? void 0 : left.sides) {
    return resume(left, __spreadProps(__spreadValues(__spreadValues({}, left), kept), { at: at2 }), centre, others.map((leaf2) => leaf2.id));
  }
  const { slots } = ring(tilingArea(state.env), state.env.gap, others.length);
  const pairs = others.flatMap((leaf2) => slots.map((slot2, at3) => {
    const from = centreOf(byId.get(leaf2.id).b);
    const to = centreOf(slot2);
    return { leaf: leaf2, at: at3, far: Math.hypot(to.x - from.x, to.y - from.y) };
  })).sort((a, b) => a.far - b.far);
  const seats = [];
  const seated = /* @__PURE__ */ new Set();
  for (const { leaf: leaf2, at: at3 } of pairs) {
    if (seats[at3] || seated.has(leaf2)) continue;
    seats[at3] = leaf2.id;
    seated.add(leaf2);
  }
  return __spreadProps(__spreadValues({}, kept), { order: [...ids(centre), ...seats], centre, at: at2 });
}
function follow(view, prev, next, workspace) {
  var _a;
  const tree = next.layouts[workspace] || null;
  const before = prev.layouts[workspace] || null;
  const now = /* @__PURE__ */ new Map();
  const taken = /* @__PURE__ */ new Set();
  for (const id of view.order) {
    const was = find(before, id);
    const leaf2 = [id, ...was ? members(was) : []].map((member) => find(tree, member)).find((found) => found && !taken.has(found));
    if (!leaf2) continue;
    taken.add(leaf2);
    now.set(id, leaf2.id);
  }
  let centre = relabel(view.centre, now);
  const ringed = view.order.slice(heldCount(view)).filter((id) => now.has(id)).map((id) => now.get(id));
  for (const leaf2 of leaves(tree)) {
    if (!taken.has(leaf2)) ringed.push(leaf2.id);
  }
  if (!centre && !ringed.length) return [null];
  const focused = [...ids(centre), ...ringed].find((id) => holds(tree, id, next.activeId));
  const z = new Map(next.windows.map((w) => [w.id, w.z]));
  const latest = (ids2) => ids2.reduce((top, id) => z.get(id) > z.get(top) ? id : top);
  let at2 = now.get(view.at);
  let take = null;
  if (!centre) {
    at2 = focused != null ? focused : latest(ringed);
    centre = leaf(at2);
    ringed.splice(ringed.indexOf(at2), 1);
  } else {
    if (!has(centre, at2)) at2 = void 0;
    const left = !now.has(view.at) && holds(before, view.at, prev.activeId);
    if (ringed.includes(focused) && left) {
      at2 = latest(ids(centre));
      take = at2;
    } else if (ringed.includes(focused)) {
      const out = at2 != null ? at2 : latest(ids(centre));
      centre = handOver(centre, out, focused);
      ringed[ringed.indexOf(focused)] = out;
      at2 = focused;
    } else {
      at2 = (_a = focused != null ? focused : at2) != null ? _a : latest(ids(centre));
    }
  }
  const order = [...ids(centre), ...ringed];
  const same = centre === view.centre && at2 === view.at && order.length === view.order.length && order.every((id, i) => id === view.order[i]);
  return [same ? view : __spreadProps(__spreadValues({}, view), { order, centre, at: at2 }), take];
}
function followViews(prev, next) {
  let views = next.focusViews;
  let { activeId } = next;
  for (const [workspace, view] of Object.entries(next.focusViews)) {
    const [followed, take] = follow(view, prev, next, workspace);
    if (take) activeId = take;
    const kept = followed && keepSides(prev.focusViews[workspace], followed);
    if (kept === view) continue;
    views = __spreadValues({}, views);
    if (kept) views[workspace] = kept;
    else delete views[workspace];
  }
  return views === next.focusViews ? next : __spreadProps(__spreadValues({}, next), { focusViews: views, activeId });
}
function laidOut(slot2, middle) {
  const k = Math.sqrt(middle.w * middle.h / (slot2.w * slot2.h));
  const w = Math.round(slot2.w * k);
  const h = Math.round(slot2.h * k);
  return {
    x: middle.x + Math.round((middle.w - w) / 2),
    y: middle.y + Math.round((middle.h - h) / 2),
    w,
    h
  };
}
function viewPlaces(view, tree, env) {
  const { held, centre, slots } = viewFrame(view, env);
  const parts = held > 1 ? centreBounds(view.centre, centre, env.gap) : null;
  const places = /* @__PURE__ */ new Map();
  view.order.forEach((id, i) => {
    const leaf2 = find(tree, id);
    if (!leaf2) return;
    const index = i < held ? 0 : i - held + 1;
    const part2 = !index && (parts == null ? void 0 : parts.get(id)) || centre;
    const slot2 = index ? slots[index - 1] : part2;
    const box = index ? laidOut(slot2, centre) : part2;
    const place = { index, box, slot: slot2, shared: !index && held > 1 };
    for (const member of members(leaf2)) places.set(member, place);
  });
  return places;
}

// Modern_os/src/kernel/actions.js
var ActionTypes = {
  // Windows
  WINDOW_OPEN: "window/open",
  WINDOW_CLOSE: "window/close",
  WINDOW_FOCUS: "window/focus",
  WINDOW_MINIMIZE: "window/minimize",
  WINDOW_RESTORE: "window/restore",
  WINDOW_RESTORE_LAST: "window/restoreLast",
  WINDOW_MAXIMIZE: "window/maximize",
  WINDOW_UNMAXIMIZE: "window/unmaximize",
  WINDOW_TOGGLE_MAXIMIZE: "window/toggleMaximize",
  WINDOW_SNAP: "window/snap",
  WINDOW_RESIZE_TILE: "window/resizeTile",
  WINDOW_FOCUS_DIRECTION: "window/focusDirection",
  WINDOW_RAISE_FLOATING: "window/raiseFloating",
  WINDOW_MOVE_DIRECTION: "window/moveDirection",
  RESIZE_MODE_SET: "ui/resizeMode",
  ENV_SET: "env/set",
  WINDOW_SNAP_QUAD: "window/snapQuad",
  WINDOW_SET_BOUNDS: "window/setBounds",
  WINDOW_MOVE_TO: "window/moveTo",
  WINDOW_MOVE_TO_WORKSPACE: "window/moveToWorkspace",
  WINDOW_TOGGLE_FLOATING: "window/toggleFloating",
  WINDOW_RETILE: "window/retile",
  WINDOW_RESIZE_FLOATING: "window/resizeFloating",
  WINDOW_CENTER: "window/center",
  // Stacks: several tiled windows sharing one slot
  WINDOW_STACK: "window/stack",
  WINDOW_UNSTACK: "window/unstack",
  WINDOW_STACK_CYCLE: "window/stackCycle",
  // Drag a tiled window to one side of another
  WINDOW_DOCK: "window/dock",
  // Tiling layout
  LAYOUT_TOGGLE_SPLIT: "layout/toggleSplit",
  LAYOUT_ROTATE: "layout/rotate",
  LAYOUT_EQUALIZE: "layout/equalize",
  LAYOUT_SET_PREFERENCE: "layout/setSplitPreference",
  LAYOUT_SET_RATIO: "layout/setSplitRatio",
  // Focus view: one tile large, the others around it
  FOCUS_VIEW_SET: "view/focus",
  FOCUS_VIEW_PLACE: "view/place",
  FOCUS_VIEW_REMOVE: "view/remove",
  FOCUS_VIEW_SIDE: "view/side",
  // Snapshots placed on a desktop as tiles
  SNAPSHOT_ADD: "snapshot/add",
  SNAPSHOT_ENTER: "snapshot/enter",
  SNAPSHOT_LEAVE: "snapshot/leave",
  SNAPSHOT_RENAME: "snapshot/rename",
  // Workspaces
  WORKSPACE_SWITCH: "workspace/switch",
  WORKSPACE_SET_COUNT: "workspace/setCount",
  // Launcher
  LAUNCHER_OPEN: "launcher/open",
  LAUNCHER_CLOSE: "launcher/close",
  LAUNCHER_TOGGLE: "launcher/toggle",
  // Tiles
  TILE_SET_SIZE: "tile/setSize",
  TILE_EDIT_MODE: "tile/editMode",
  // Preferences
  PREFS_SET: "prefs/set",
  // Badges
  BADGE_SET: "badge/set",
  BADGE_CLEAR: "badge/clear",
  BADGE_ANIMATE: "badge/animate"
};
var placeInFocus = (id, targetId, side) => ({
  type: ActionTypes.FOCUS_VIEW_PLACE,
  id,
  targetId,
  side
});
var sendToFocusRing = (id, seat) => ({ type: ActionTypes.FOCUS_VIEW_REMOVE, id, seat });
var putOnSide = (id, side, index) => ({
  type: ActionTypes.FOCUS_VIEW_SIDE,
  id,
  side,
  index
});

// Modern_os/src/kernel/windowState.js
var FULLSCREEN_SNAP = "FULL";
var PLACEMENT = {
  TILED: "tiled",
  FLOATING: "floating"
};
var DISPLAY = {
  NORMAL: "normal",
  MINIMIZED: "minimized",
  FULLSCREEN: "fullscreen"
};
function readState(win) {
  return {
    placement: win.floating ? PLACEMENT.FLOATING : PLACEMENT.TILED,
    display: win.m ? DISPLAY.MINIMIZED : win.sn === FULLSCREEN_SNAP ? DISPLAY.FULLSCREEN : DISPLAY.NORMAL
  };
}
var participatesInLayout = (win) => {
  const { placement, display } = readState(win);
  return placement === PLACEMENT.TILED && display === DISPLAY.NORMAL;
};

// Modern_os/src/kernel/focusDrag.js
var STRIP = 96;
var inside = (r, p) => !!r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
function focusDrag(state, id) {
  var _a;
  const ws = state.workspaces.current;
  const view = state.focusViews[ws];
  const win = state.windows.find((w) => w.id === id);
  if (!view || !win || win.ws !== ws || !participatesInLayout(win) || state.launcherOpen) return null;
  if (state.windows.some((w) => w.ws === ws && !w.m && w.sn === SN.FULL)) return null;
  const tree = state.layouts[ws];
  const slot2 = (_a = find(tree, id)) == null ? void 0 : _a.id;
  if (!slot2) return null;
  const { env } = state;
  const frame2 = viewFrame(view, env);
  const inCentre = has(view.centre, slot2);
  const rest = inCentre ? remove(view.centre, slot2) : view.centre;
  const tiles = centreBounds(rest, frame2.centre, env.gap);
  return { state, id, slot: slot2, inCentre, view, tree, env, frame: frame2, tiles };
}
function middlePlaces(drag, rects, shared) {
  const places = /* @__PURE__ */ new Map();
  for (const [slot2, rect] of rects) {
    const place = { index: 0, box: rect, slot: rect, shared };
    for (const member of members(find(drag.tree, slot2))) places.set(member, place);
  }
  return places;
}
function strip({ inCentre, frame: frame2, env }) {
  if (!inCentre || frame2.held < 2 || frame2.slots.length) return null;
  const { w, h } = env.viewport;
  return w >= h - TB ? { x: w - STRIP, y: TB, w: STRIP, h: h - TB } : { x: 0, y: h - STRIP, w, h: STRIP };
}
var toStrip = {
  hit: (drag, point) => inside(strip(drag), point) ? {} : null,
  show: () => ({ stripOn: true, note: "to the ring" }),
  commit: (drag) => [sendToFocusRing(drag.id)]
};
var onCentreTile = {
  hit({ tiles, env }, point) {
    const targetId = paneAt(tiles, point, env.gap);
    return targetId ? { targetId, zone: zoneAt(tiles.get(targetId), point) } : null;
  },
  show(drag, { targetId, zone }) {
    if (zone === "center") {
      return { onto: drag.tiles.get(targetId), label: drag.inCentre ? "Swap" : "Replace" };
    }
    const next = placeInCentre(drag.view, drag.slot, targetId, zone);
    const rects = centreBounds(next.centre, drag.frame.centre, drag.env.gap);
    const slot2 = rects.get(drag.slot);
    if (!drag.inCentre) rects.delete(drag.slot);
    return { places: middlePlaces(drag, rects, true), slot: slot2 };
  },
  commit: (drag, { targetId, zone }) => [placeInFocus(drag.id, targetId, zone)]
};
var onRingTile = {
  hit(drag, point) {
    if (!drag.inCentre || drag.frame.held > 1) return null;
    const seat = drag.frame.slots.findIndex((r) => inside(r, point));
    return seat < 0 ? null : { seat };
  },
  show: (drag, { seat }) => ({ onto: drag.frame.slots[seat], label: "Swap" }),
  commit: (drag, { seat }) => [placeInFocus(ringOf(drag.view)[seat], drag.slot, "center")]
};
var toRing = {
  hit(drag, point) {
    if (!drag.inCentre || drag.frame.held < 2) return null;
    if (inside(around(drag.frame.centre, drag.env.gap), point)) return null;
    const next = sendToRing(drag.view, drag.slot);
    const frame2 = viewFrame(next, drag.env);
    const onSide = drag.view.sides && dropAt(next, frame2, drag.env, drag.slot, point);
    if (onSide) return onSide;
    const { slots } = frame2;
    const far = (r) => Math.hypot(r.x + r.w / 2 - point.x, r.y + r.h / 2 - point.y);
    return { seat: slots.reduce((best, r, i) => far(r) < far(slots[best]) ? i : best, 0) };
  },
  show: (drag, { side }) => ({ note: side ? `to the ${side}` : "to the ring" }),
  commit: (drag, { seat, side, index }) => [
    sendToFocusRing(drag.id, seat),
    ...side ? [putOnSide(drag.id, side, index)] : []
  ]
};
var toSide = {
  hit: ({ inCentre, view, frame: frame2, env, slot: slot2 }, point) => inCentre ? null : dropAt(view, frame2, env, slot2, point),
  show(drag, { side, index }) {
    const next = moveTile(drag.view, drag.frame, drag.slot, side, index);
    const places = viewPlaces(next, drag.tree, drag.env);
    return { places, slot: places.get(drag.id).slot, note: `to the ${side}` };
  },
  commit: (drag, { side, index }) => [putOnSide(drag.id, side, index)]
};
var DROP_TARGETS = [toSide, toStrip, onCentreTile, onRingTile, toRing];
function focusAim(drag, point) {
  const covered = drag.state.windows.some((w) => w.ws === drag.state.workspaces.current && !w.m && w.floating && inside(w.b, point));
  if (covered) return null;
  for (let kind = 0; kind < DROP_TARGETS.length; kind += 1) {
    const drop = DROP_TARGETS[kind].hit(drag, point);
    if (drop) return { kind, drop };
  }
  return null;
}
function focusShow(drag, aim) {
  const base = {
    places: drag.inCentre ? middlePlaces(drag, drag.tiles, drag.frame.held > 2) : null,
    strip: strip(drag)
  };
  return aim ? __spreadValues(__spreadValues({}, base), DROP_TARGETS[aim.kind].show(drag, aim.drop)) : base;
}
var focusCommit = (drag, aim) => aim ? DROP_TARGETS[aim.kind].commit(drag, aim.drop) : [];

// Modern_os/src/utils/spatialNav.js
function pickNeighbour(items, fromId, direction) {
  var _a, _b;
  const from = items.find((it) => it.id === fromId);
  if (!from) return null;
  const horizontal = direction === "left" || direction === "right";
  const sign = direction === "right" || direction === "down" ? 1 : -1;
  const centre = (it) => ({ cx: it.x + it.w / 2, cy: it.y + it.h / 2 });
  const span2 = (it) => horizontal ? { lo: it.y, hi: it.y + it.h } : { lo: it.x, hi: it.x + it.w };
  const fromC = centre(from);
  const fromSpan = span2(from);
  let overlapping = null;
  let overlappingDist = Infinity;
  let fallback = null;
  let fallbackScore = Infinity;
  for (const cand of items) {
    if (cand.id === fromId) continue;
    const c = centre(cand);
    const along = horizontal ? c.cx - fromC.cx : c.cy - fromC.cy;
    const across = horizontal ? c.cy - fromC.cy : c.cx - fromC.cx;
    if (along * sign <= 1) continue;
    const candSpan = span2(cand);
    const overlaps = candSpan.hi > fromSpan.lo + 1 && candSpan.lo < fromSpan.hi - 1;
    if (overlaps) {
      const dist = Math.abs(along);
      if (dist < overlappingDist) {
        overlappingDist = dist;
        overlapping = cand;
      }
    } else {
      const score = Math.abs(along) + Math.abs(across) * 2;
      if (score < fallbackScore) {
        fallbackScore = score;
        fallback = cand;
      }
    }
  }
  return (_b = (_a = overlapping || fallback) == null ? void 0 : _a.id) != null ? _b : null;
}

// shell/focus/entry.js
function treeOf(slots) {
  return slots.reduce((tree, list) => {
    const leaf2 = list.length > 1 ? { type: "leaf", id: list[0], stack: list } : leaf(list[0]);
    return tree ? { type: "split", dir: "v", ratio: 0.5, a: tree, b: leaf2 } : leaf2;
  }, null);
}
var slotIdOf = (state, ws, id) => {
  var _a;
  return (_a = find(state.layouts[ws] || null, id)) == null ? void 0 : _a.id;
};
var front = (state, id) => __spreadProps(__spreadValues({}, state), {
  activeId: id,
  windows: state.windows.map((w) => w.id === id ? __spreadProps(__spreadValues({}, w), { z: Math.max(0, ...state.windows.map((o) => o.z)) + 1 }) : w)
});
var withView = (state, ws, view) => __spreadProps(__spreadValues({}, state), { focusViews: __spreadProps(__spreadValues({}, state.focusViews), { [ws]: view }) });
function reduce(state, action) {
  var _a;
  const ws = state.workspaces.current;
  const view = state.focusViews[ws];
  switch (action.type) {
    case ActionTypes.FOCUS_VIEW_SET: {
      const on = (_a = action.on) != null ? _a : !view;
      if (on === !!view) return state;
      if (!on) {
        const focusViews = __spreadValues({}, state.focusViews);
        delete focusViews[ws];
        return __spreadProps(__spreadValues({}, state), { focusViews, focusMemory: __spreadProps(__spreadValues({}, state.focusMemory), { [ws]: view }) });
      }
      const entered = enterView(state, ws);
      return entered ? front(withView(state, ws, entered), entered.at) : state;
    }
    case ActionTypes.FOCUS_VIEW_PLACE: {
      const id = slotIdOf(state, ws, action.id);
      const target = action.targetId == null ? view == null ? void 0 : view.at : slotIdOf(state, ws, action.targetId);
      if (!view || !id || !target || !has(view.centre, target)) return state;
      let { side } = action;
      if (!side) {
        if (has(view.centre, id)) return state;
        const { centre } = viewFrame(placeInCentre(view, id, target, "right"), state.env);
        const r = centreBounds(view.centre, centre, state.env.gap).get(target);
        side = r.w >= r.h ? "right" : "bottom";
      }
      const placed = placeInCentre(view, id, target, side);
      return placed === view ? state : front(withView(state, ws, placed), id);
    }
    case ActionTypes.FOCUS_VIEW_SIDE: {
      if (!view) return state;
      const placed = placeOnSide(view, viewFrame(view, state.env), state.env, state.layouts[ws], action);
      return placed === view ? state : withView(state, ws, placed);
    }
    case ActionTypes.FOCUS_VIEW_REMOVE: {
      const id = slotIdOf(state, ws, action.id);
      if (!view || !id) return state;
      let sent = sendToRing(view, id, action.seat);
      if (sent === view) return state;
      if (view.at === id) {
        const z = new Map(state.windows.map((w) => [w.id, w.z]));
        const at2 = ids(sent.centre).reduce((top, other) => z.get(other) > z.get(top) ? other : top);
        sent = __spreadProps(__spreadValues({}, sent), { at: at2 });
      }
      const next = withView(state, ws, keepSides(view, sent));
      const held = members(find(state.layouts[ws], id)).includes(state.activeId);
      return held ? front(next, sent.at) : next;
    }
    default:
      return state;
  }
}
function moveInCentre(state, id, direction) {
  const ws = state.workspaces.current;
  const view = state.focusViews[ws];
  const slot2 = slotIdOf(state, ws, id);
  if (!view || !slot2 || !has(view.centre, slot2)) return state;
  const parts = centreBounds(view.centre, viewFrame(view, state.env).centre, state.env.gap);
  const next = pickNeighbour([...parts].map(([i, r]) => __spreadValues({ id: i }, r)), slot2, direction);
  return next ? withView(state, ws, __spreadProps(__spreadValues({}, view), { centre: swap(view.centre, slot2, next) })) : state;
}
function neighbour(state, id, direction) {
  var _a;
  const ws = state.workspaces.current;
  const view = state.focusViews[ws];
  if (!view) return null;
  const tree = state.layouts[ws];
  const places = viewPlaces(view, tree, state.env);
  const shown = leaves(tree).filter((leaf2) => places.has(leaf2.id)).map((leaf2) => __spreadValues({ id: leaf2.id }, places.get(leaf2.id).slot));
  return pickNeighbour(shown, (_a = slotIdOf(state, ws, id)) != null ? _a : view.at, direction);
}
function middleSplits(state) {
  const ws = state.workspaces.current;
  const view = state.focusViews[ws];
  if (!view || heldCount(view) < 2) return [];
  const { centre } = viewFrame(view, state.env);
  const gap = state.env.gap;
  return splits(view.centre, { x: centre.x - gap, y: centre.y - gap, w: centre.w + gap * 2, h: centre.h + gap * 2 }, gap);
}
function setMiddleRatio(state, path, ratio) {
  const ws = state.workspaces.current;
  const view = state.focusViews[ws];
  if (!view) return state;
  return withView(state, ws, __spreadProps(__spreadValues({}, view), { centre: setRatio(view.centre, path, ratio) }));
}
export {
  LABEL_H,
  bsp_exports as bsp,
  centreBounds,
  enterView,
  focusAim,
  focusCommit,
  focusDrag,
  focusShow,
  followViews,
  heldCount,
  middleSplits,
  moveInCentre,
  neighbour,
  pickNeighbour,
  reduce,
  ringOf,
  setMiddleRatio,
  treeOf,
  viewFrame,
  viewPlaces
};
