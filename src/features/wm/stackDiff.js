/**
 * What happened to the stacked slots between two kernel states.
 *
 * Pure, so the transitions can be chosen from the change itself: whatever
 * cycled, stacked or unstacked a window (the pill, keyboard, taskbar, a drop) looks
 * the same here.
 */

import * as bsp from '../../kernel/layout/bsp.js';

const slotOf = (leaves, id) => leaves.find((leaf) => bsp.members(leaf).includes(id));

/** Is `b` within `outer`, give or take rounding? */
const inside = (b, outer) => !!b && !!outer
  && b.x >= outer.x - 2 && b.y >= outer.y - 2
  && b.x + b.w <= outer.x + outer.w + 2 && b.y + b.h <= outer.y + outer.h + 2;

/** The slot that carries an old stack on: where most of its members went. */
function heirSlot(now, ids, activeId, shownBefore) {
  const groups = new Map();
  for (const id of ids) {
    const slot = slotOf(now, id);
    groups.set(slot, [...(groups.get(slot) || []), id]);
  }
  // On a tie the one the user acted on is the one that left.
  const weight = ([, members]) => members.length * 4
    + (members.includes(activeId) ? 0 : 2)
    + (members.includes(shownBefore) ? 0 : 1);
  return [...groups].sort((a, b) => weight(b) - weight(a))[0]?.[0] ?? null;
}

/**
 * @param {number} [hint] - 1 or -1 when the caller was stepping forward or back
 * @returns {Array<object>} effects, each one of:
 *   cycle   {from, to, dir, fromIndex, toIndex} another member came up
 *   stack   {top, under, fromIndex, toIndex}    `top` was stacked onto `under`
 *   unstack {out, stays}                        `out` split off its old slot
 *   heir    {id}                                took over from one that left
 *   pillIn  {on}                                the pill of a new stack appeared
 *   pillOut {from, on}                          the pill of `from` went away
 */
export function diffStacks(prev, next, hint = 0) {
  const ws = next.workspaces.current;
  if (prev === next || ws !== prev.workspaces.current
    || prev.workspaces.count !== next.workspaces.count) return [];

  const was = bsp.leaves(prev.layouts[ws] || null);
  const now = bsp.leaves(next.layouts[ws] || null);
  const before = new Map(prev.windows.map((w) => [w.id, w]));
  const after = new Map(next.windows.map((w) => [w.id, w]));
  const full = (map, id) => map.get(id)?.sn === 'FULL';
  const effects = [];

  // Slots that held a stack: who left, and who shows now.
  for (const old of was) {
    if (!old.stack) continue;
    const kept = old.stack.filter((id) => slotOf(now, id));
    const home = heirSlot(now, kept, next.activeId, old.id);
    if (!home || full(after, home.id)) continue;
    const departed = kept.filter((id) => !bsp.members(home).includes(id));
    const area = before.get(old.id)?.b;
    const out = departed[0];

    if (departed.length === 1 && !slotOf(now, out).stack
      && inside(after.get(out)?.b, area) && inside(after.get(home.id)?.b, area)) {
      effects.push({ kind: 'unstack', out, stays: home.id });
      // The old pill goes with whichever half kept its edge.
      const b = after.get(out).b;
      const on = Math.abs((b.x + b.w) - (area.x + area.w)) <= 2 ? out : home.id;
      effects.push({ kind: 'pillOut', from: old.id, on });
      if (home.stack) effects.push({ kind: 'pillIn', on: home.id });
      continue;
    }

    // Closed, hidden or floated — not merely dragged elsewhere.
    const gone = !kept.includes(old.id);
    if (gone) effects.push({ kind: 'heir', id: home.id });
    if (!home.stack) effects.push({ kind: 'pillOut', from: old.id, on: home.id });
  }

  // Slots that hold a stack now: who came up, or joined.
  for (const slot of now) {
    if (!slot.stack || full(after, slot.id)) continue;
    const top = slot.id;
    const others = slot.stack.filter((id) => id !== top);
    const old = was.find((l) => l.stack && l.stack.includes(top) && slot.stack.includes(l.id));

    if (old) {
      if (old.id !== top) {
        const fromIndex = slot.stack.indexOf(old.id);
        const toIndex = slot.stack.indexOf(top);
        const dir = hint || Math.sign(toIndex - fromIndex) || 1;
        effects.push({ kind: 'cycle', from: old.id, to: top, dir, fromIndex, toIndex });
      } else if (full(before, top)) {
        effects.push({ kind: 'pillIn', on: top });
      }
      continue;
    }

    const mine = slotOf(was, top);
    if (mine && others.some((id) => bsp.members(mine).includes(id))) continue;
    const target = others.map((id) => slotOf(was, id)).find(Boolean);
    if (!target) continue;
    // A window coming back from hiding has its own entrance; only the pill is new.
    if (mine) {
      effects.push({
        kind: 'stack', top, under: target.id,
        fromIndex: slot.stack.indexOf(target.id), toIndex: slot.stack.indexOf(top),
      });
    }
    if (!target.stack) effects.push({ kind: 'pillIn', on: top });
  }

  return effects;
}
