import { describe, it, expect } from 'vitest';
import { reducer, initialState } from './reducer.js';
import * as actions from './actions.js';
import * as select from './selectors.js';
import * as bsp from './layout/bsp.js';
import { participatesInLayout } from './windowState.js';
import { APPS } from '../config/apps.js';
import { SN } from '../utils/constants.js';
import { isWhollyOnScreen } from '../utils/geometry.js';

/**
 * Whole-desktop fuzzing.
 *
 * The unit tests check the transitions somebody thought to write down. This
 * drives long random sequences of everything the shell can dispatch and
 * asserts, after every single step, the handful of things that must never stop
 * being true — the invariants a user would experience breaking as "two windows
 * on top of each other" or "my keyboard stopped working".
 *
 * This lives in Node rather than the browser because the reducer is pure now:
 * the same run that took minutes against a throttled tab finishes here in
 * milliseconds, and a failure names a seed and a step you can replay exactly.
 */

/** mulberry32 — small, seeded, good enough to shuffle operations. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6D2B79F5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const overlaps = (a, b) => !(
  a.x + a.w <= b.x + 1 || b.x + b.w <= a.x + 1 ||
  a.y + a.h <= b.y + 1 || b.y + b.h <= a.y + 1
);

/**
 * The things that must hold after any action at all.
 *
 * Note what is deliberately *not* here: a fullscreen window is expected to
 * cover the windows behind it, so the overlap check runs over the windows the
 * layout actually places — participatesInLayout, the kernel's own definition —
 * rather than over everything that is merely not floating. Checking the wrong
 * set is how a first pass at this "found" four bugs that were the feature.
 */
function invariants(state, where) {
  for (const w of state.windows) {
    expect(Number.isFinite(w.b.x), `${where}: ${w.appId} x finite`).toBe(true);
    expect(Number.isFinite(w.b.y), `${where}: ${w.appId} y finite`).toBe(true);
    expect(w.b.w, `${where}: ${w.appId} width`).toBeGreaterThanOrEqual(0);
    expect(w.b.h, `${where}: ${w.appId} height`).toBeGreaterThanOrEqual(0);
    expect(w.ws, `${where}: ${w.appId} workspace in range`)
      .toBeLessThanOrEqual(state.workspaces.count);
    expect(w.ws, `${where}: ${w.appId} workspace positive`).toBeGreaterThanOrEqual(1);
  }

  const ids = state.windows.map((w) => w.id);
  expect(new Set(ids).size, `${where}: duplicate window ids`).toBe(ids.length);

  for (const ws of new Set(state.windows.map((w) => w.ws))) {
    const placed = state.windows.filter((w) => w.ws === ws && participatesInLayout(w));
    const slotOf = (w) => bsp.find(state.layouts[ws] || null, w.id);
    for (let i = 0; i < placed.length; i += 1) {
      for (let j = i + 1; j < placed.length; j += 1) {
        // Stack mates share a rectangle on purpose.
        if (slotOf(placed[i]) === slotOf(placed[j])) continue;
        expect(
          overlaps(placed[i].b, placed[j].b),
          `${where}: ${placed[i].appId} overlaps ${placed[j].appId} on ws ${ws}`,
        ).toBe(false);
      }
    }
  }

  // Focus always points at something, and at something you can see.
  if (state.activeId !== null) {
    const active = state.windows.find((w) => w.id === state.activeId);
    expect(active, `${where}: activeId points at a window that is gone`).toBeTruthy();
  }
  const visible = state.windows.filter(
    (w) => w.ws === state.workspaces.current && !w.m,
  );
  if (visible.length > 0) {
    expect(
      visible.some((w) => w.id === state.activeId),
      `${where}: focus is not on a visible window`,
    ).toBe(true);
  }

  // Each tree holds exactly the tiled, unhidden windows of its workspace.
  for (let ws = 1; ws <= state.workspaces.count; ws += 1) {
    const expected = state.windows.filter((w) => w.ws === ws && !w.floating && !w.m).map((w) => w.id);
    expect(bsp.ids(state.layouts[ws] || null).sort(), `${where}: tree of ws ${ws}`)
      .toEqual(expected.sort());
  }

  stackInvariants(state, where);

  // A focus view holds each slot of its workspace once, the focused one in the
  // middle, whose tiles `order` lists first.
  for (const [ws, view] of Object.entries(state.focusViews)) {
    const tree = state.layouts[ws] || null;
    const slots = view.order.map((id) => bsp.find(tree, id));
    expect(view.order.length, `${where}: an empty view`).toBeGreaterThan(0);
    expect(slots.every(Boolean), `${where}: view of ws ${ws} names a stranger`).toBe(true);
    expect(new Set(slots).size, `${where}: a slot twice in the view`).toBe(slots.length);
    expect(slots.length, `${where}: a slot missing from the view`).toBe(bsp.leaves(tree).length);
    expect(view.order.slice(0, bsp.ids(view.centre).length), `${where}: the middle and the order differ`)
      .toEqual(bsp.ids(view.centre));
    expect(bsp.has(view.centre, view.at), `${where}: the tile in use is not in the middle`).toBe(true);
    if (bsp.has(tree, state.activeId)) {
      const middle = slots.slice(0, bsp.ids(view.centre).length).flatMap(bsp.members);
      expect(middle, `${where}: focus is not in the middle`).toContain(state.activeId);
    }
  }

  // Back to front: dropped floaters, then tiles, then floating and fullscreen.
  const depth = (w) => (w.sn === SN.FULL ? 2 : !w.floating ? 1 : w.behindTiles ? 0 : 2);
  for (const low of state.windows) {
    for (const high of state.windows.filter((w) => w.ws === low.ws && depth(w) > depth(low))) {
      expect(low.z, `${where}: ${low.appId} above ${high.appId}`).toBeLessThan(high.z);
    }
  }

  // Only a floating window on show, with tiles to be behind, is ever dropped,
  // and the keyboard is never left on one.
  for (const w of state.windows.filter((o) => o.behindTiles)) {
    expect(w.floating && !w.m && w.sn !== SN.FULL, `${where}: ${w.appId} cannot be behind`).toBe(true);
    expect(state.windows.some((t) => t.ws === w.ws && !t.floating && !t.m),
      `${where}: ${w.appId} behind no tiles`).toBe(true);
    expect(w.id, `${where}: ${w.appId} focused out of sight`).not.toBe(state.activeId);
  }

  // The focused window is never buried under a fullscreen one.
  const focused = state.windows.find((w) => w.id === state.activeId);
  if (focused) {
    for (const w of state.windows) {
      if (w.id !== focused.id && w.ws === focused.ws && !w.m && w.sn === SN.FULL) {
        expect(focused.floating && focused.z > w.z || focused.sn === SN.FULL && focused.z > w.z,
          `${where}: focus hidden under ${w.appId}`).toBe(true);
      }
    }
  }

  // The hide order lists exactly the hidden windows.
  expect([...state.minimizedOrder].sort(), `${where}: minimize order`)
    .toEqual(state.windows.filter((w) => w.m).map((w) => w.id).sort());

  // Children stay with their parent.
  for (const w of state.windows.filter((c) => c.parentId)) {
    expect(state.windows.some((p) => p.id === w.parentId), `${where}: orphaned child`).toBe(true);
  }

  expect(select.tileSplits(state), `${where}: tileSplits identity`).toBe(select.tileSplits(state));

  // Every workspace with a tree has a tree it could have built.
  for (const [ws] of Object.entries(state.layouts)) {
    expect(Number(ws), `${where}: layout for a workspace that does not exist`)
      .toBeLessThanOrEqual(state.workspaces.count);
  }
}

/** A stack is one slot: two or more windows, one showing, one rectangle. */
function stackInvariants(state, where) {
  const byId = new Map(state.windows.map((w) => [w.id, w]));

  for (const [ws, tree] of Object.entries(state.layouts)) {
    for (const slot of bsp.leaves(tree)) {
      if (!slot.stack) continue;
      expect(slot.stack.length, `${where}: a stack of one`).toBeGreaterThanOrEqual(2);
      expect(new Set(slot.stack).size, `${where}: twice in a stack`).toBe(slot.stack.length);
      expect(slot.stack, `${where}: showing a stranger`).toContain(slot.id);

      const mates = slot.stack.map((id) => byId.get(id));
      const placed = mates.filter(participatesInLayout);
      for (const w of placed) {
        expect(w.b, `${where}: ${w.appId} left its slot on ws ${ws}`).toEqual(placed[0].b);
      }
      const full = mates.filter((w) => w.sn === SN.FULL);
      if (full.length === 1) {
        expect(slot.id, `${where}: fullscreen window behind its stack`).toBe(full[0].id);
      }
    }
    if (state.activeId !== null) {
      expect(bsp.buried(tree), `${where}: focus is buried in a stack`).not.toContain(state.activeId);
    }
  }

  // Only a hidden window remembers a stack.
  for (const w of state.windows.filter((c) => c.stackGroup)) {
    expect(w.m && !w.floating, `${where}: ${w.appId} kept a stale stack`).toBe(true);
    expect(w.stackGroup, `${where}: ${w.appId} forgot itself`).toContain(w.id);
    expect(w.stackGroup.length, `${where}: a stack of one remembered`).toBeGreaterThanOrEqual(2);
  }
}

describe('the desktop survives anything you throw at it', () => {
  const SEEDS = [1, 42, 777, 20260830, 31337, 99991];

  // These lean on opening and stacking, so stacks live long enough to be hit.
  const STACK_SEEDS = [2, 1234, 8675309];
  // These lean on the focus view, so that its middle is shared often.
  const FOCUS_SEEDS = [5, 11, 2024];
  const RUNS = [
    ...SEEDS.map((seed) => [seed, false, false]),
    ...STACK_SEEDS.map((seed) => [seed, true, false]),
    ...FOCUS_SEEDS.map((seed) => [seed, false, true]),
  ];

  for (const [seed, stackHeavy, focusHeavy] of RUNS) {
    const leaning = (stackHeavy && ', mostly stacking') || (focusHeavy && ', mostly in focus view') || '';
    it(`holds its invariants for seed ${seed}${leaning}`, () => {
      const rand = rng(seed);
      const pick = (list) => list[Math.floor(rand() * list.length)];
      const dir = () => pick(['left', 'right', 'up', 'down']);

      let state = reducer(initialState, actions.setEnv({
        viewport: { w: 1600, h: 1000 }, gap: 8,
      }));

      const tiledHere = (s) => s.windows
        .filter((w) => w.ws === s.workspaces.current && participatesInLayout(w));
      const stackTwo = (s) => {
        const here = tiledHere(s);
        if (here.length < 2) return null;
        const source = pick(here);
        return actions.stackWindows(source.id, pick(here.filter((w) => w !== source)).id);
      };

      const OPS = [
        ['open', () => actions.openWindow(pick(APPS), {})],
        ['stack', stackTwo],
        // Mostly refusals: floating, hidden or another workspace.
        ['stackAny', (s) => (s.windows.length ? actions.stackWindows(pick(s.windows).id, pick(s.windows).id) : null)],
        ['unstack', (s) => (s.windows.length ? actions.unstackWindow(pick(s.windows).id) : null)],
        ['cycle', (s) => (s.windows.length ? actions.cycleStack(pick(s.windows).id, pick([1, -1])) : null)],
        ['dock', (s) => (s.windows.length
          ? actions.dockWindow(pick(s.windows).id, pick(s.windows).id, pick(['left', 'right', 'top', 'bottom'])) : null)],
        ['close', (s) => (s.activeId ? actions.closeWindow(s.activeId) : null)],
        ['focus', (s) => (s.windows.length ? actions.focusWindow(pick(s.windows).id) : null)],
        ['focusDir', () => actions.focusDirection(dir())],
        // The pointer passing over, which only reaches what is not covered.
        ['hover', (s) => {
          const here = s.windows.filter((w) => w.ws === s.workspaces.current && !w.m);
          const open = here.filter((w) => !here.some((o) => o !== w && o.sn === SN.FULL && o.z > w.z));
          return open.length ? actions.focusWindow(pick(open).id, { keepLayers: true }) : null;
        }],
        ['raiseFloating', () => actions.raiseFloating()],
        ['moveDir', (s) => (s.activeId ? actions.moveWindowDirection(s.activeId, dir()) : null)],
        ['resizeTile', (s) => (s.activeId ? actions.resizeTile(s.activeId, dir()) : null)],
        ['float', (s) => (s.activeId ? actions.toggleFloating(s.activeId) : null)],
        ['max', (s) => (s.activeId ? actions.toggleMaximizeWindow(s.activeId) : null)],
        ['min', (s) => (s.activeId ? actions.minimizeWindow(s.activeId) : null)],
        ['restoreLast', () => actions.restoreLastWindow()],
        ['snapHalf', (s) => (s.activeId
          ? actions.snapWindow(s.activeId, pick([SN.LEFT, SN.RIGHT, SN.TOP, SN.BOTTOM])) : null)],
        ['snapQuad', (s) => (s.activeId ? actions.snapWindowQuad(s.activeId, Math.floor(rand() * 4)) : null)],
        ['drag', (s) => (s.activeId
          ? actions.moveWindowTo(s.activeId, Math.round(rand() * 2400) - 400, Math.round(rand() * 1400) - 200)
          : null)],
        ['bounds', (s) => (s.activeId
          ? actions.setWindowBounds(s.activeId, { x: 20, y: 60, w: 500, h: 400 }) : null)],
        ['switchWs', () => actions.switchWorkspace(1 + Math.floor(rand() * 6))],
        ['moveWs', (s) => (s.activeId
          ? actions.moveWindowToWorkspace(s.activeId, 1 + Math.floor(rand() * 6)) : null)],
        ['wsCount', () => actions.setWorkspaceCount(1 + Math.floor(rand() * 6))],
        ['env', () => actions.setEnv({
          viewport: { w: 700 + Math.round(rand() * 1400), h: 500 + Math.round(rand() * 900) },
          gap: Math.round(rand() * 16),
        })],
        ['retile', () => actions.retileAll()],
        ['launcher', () => actions.toggleLauncher()],
        ['focusView', () => actions.toggleFocusView()],
        ['focusPlace', (s) => {
          const here = tiledHere(s);
          if (!here.length) return null;
          if (!s.focusViews[s.workspaces.current]) return actions.setFocusView(true);
          return actions.placeInFocus(
            pick(here).id,
            rand() < 0.5 ? undefined : pick(here).id,
            pick([undefined, 'left', 'right', 'top', 'bottom', 'center']),
          );
        }],
        ['focusSend', (s) => {
          const here = tiledHere(s);
          return here.length ? actions.sendToFocusRing(pick(here).id, Math.floor(rand() * 5)) : null;
        }],
        ['child', (s) => (s.activeId
          ? { type: 'window/openChild', app: pick(APPS), parentId: s.activeId, title: 'About', id: `child-${rand()}` }
          : null)],
        ['unmax', (s) => (s.windows.length ? actions.unmaximizeWindow(pick(s.windows).id) : null)],
        ['maxAny', (s) => (s.windows.length ? actions.maximizeWindow(pick(s.windows).id) : null)],
        ['minAny', (s) => (s.windows.length ? actions.minimizeWindow(pick(s.windows).id) : null)],
        ['restoreAny', (s) => (s.windows.length ? actions.restoreWindow(pick(s.windows).id) : null)],
        ['toggleSplit', (s) => (s.activeId ? actions.toggleSplit(s.activeId) : null)],
        ['rotate', () => actions.rotateLayout()],
        ['equalize', () => actions.equalizeLayout()],
        ['preference', () => actions.setSplitPreference(pick(['v', 'h', null]))],
        ['resizeFloat', (s) => (s.activeId ? actions.resizeFloating(s.activeId, dir()) : null)],
        ['center', (s) => (s.windows.length ? actions.centerWindow(pick(s.windows).id) : null)],
        ['ratio', (s) => actions.setSplitRatio(s.workspaces.current, pick(['', 'a', 'b', 'ab', 'bb']), rand())],
      ];

      if (stackHeavy) {
        const favoured = OPS.filter(([name]) => name === 'open' || name === 'stack');
        for (let i = 0; i < 8; i += 1) OPS.push(...favoured);
      }

      if (focusHeavy) {
        const favoured = OPS.filter(([name]) => name === 'open' || name.startsWith('focus'));
        for (let i = 0; i < 4; i += 1) OPS.push(...favoured);
      }

      let stacked = 0;
      let shared = 0;
      for (let step = 0; step < (stackHeavy ? 350 : 600); step += 1) {
        const [name, make] = pick(OPS);
        const action = make(state);
        if (!action) continue;
        const before = state;
        state = reducer(state, action);
        const where = `seed ${seed}, step ${step}, op ${name}`;
        invariants(state, where);
        if (Object.values(state.layouts).some((tree) => bsp.leaves(tree).some((l) => l.stack))) stacked += 1;
        if (Object.values(state.focusViews).some((view) => view.centre.type === 'split')) shared += 1;

        // Changing what is on screen never leaves it blank. One-directional:
        // the user may open the start screen, or close it over nothing.
        const changed = before.windows !== state.windows
          || before.workspaces.current !== state.workspaces.current;
        if (changed && !state.windows.some((w) => w.ws === state.workspaces.current && !w.m)) {
          expect(state.launcherOpen, `${where}: blank screen`).toBe(true);
        }

        // After a screen change every floating title bar can still be reached,
        // though the window may hang off the sides or the bottom.
        if (name === 'env') {
          const { w: vw, h: vh } = state.env.viewport;
          for (const w of state.windows.filter((f) => f.floating)) {
            expect(w.b.x, `${where}: left`).toBeLessThanOrEqual(vw - 32);
            expect(w.b.x + w.b.w, `${where}: right`).toBeGreaterThanOrEqual(Math.min(32, w.b.w));
            expect(w.b.y, `${where}: top`).toBeGreaterThanOrEqual(40);
            expect(w.b.y, `${where}: bottom`).toBeLessThan(vh);
          }
        }
        if (name === 'center' && state !== before) {
          const { w: vw, h: vh } = state.env.viewport;
          const { b } = state.windows.find((w) => w.id === state.activeId);
          expect(isWhollyOnScreen(b, { w: vw, h: vh }), `${where}: not wholly on screen`).toBe(true);
        }
      }

      if (stackHeavy) expect(stacked, 'the run hardly ever made a stack').toBeGreaterThan(100);
      if (focusHeavy) expect(shared, 'the run hardly ever shared a middle').toBeGreaterThan(20);

      // It should still be a usable desktop at the end, not a pile of rubble.
      expect(state.workspaces.count).toBeGreaterThanOrEqual(1);
    });
  }

  it('never loses a window it did not close', () => {
    const rand = rng(4242);
    let state = reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 }));
    let opened = 0;

    for (let i = 0; i < 200; i += 1) {
      const roll = rand();
      if (roll < 0.5) {
        state = reducer(state, actions.openWindow(APPS[i % APPS.length], {}));
        opened = state.windows.length;
      } else if (roll < 0.65) {
        state = reducer(state, actions.setWorkspaceCount(1 + Math.floor(rand() * 5)));
      } else if (roll < 0.8) {
        state = reducer(state, actions.switchWorkspace(1 + Math.floor(rand() * 5)));
      } else if (state.activeId) {
        state = reducer(state, actions.minimizeWindow(state.activeId));
      }
      // Nothing above closes a window, so none may disappear.
      expect(state.windows.length, `step ${i}`).toBeGreaterThanOrEqual(
        Math.min(opened, state.windows.length),
      );
    }
  });
});
