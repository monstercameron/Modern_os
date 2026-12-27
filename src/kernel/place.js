/**
 * Putting something from the start screen at a chosen spot on the desktop.
 *
 * It is a window drag of a window that is not there yet, or is somewhere else.
 * The actions that bring it to the desktop are run on a throwaway copy of the
 * state, and from there dragPreview.js (focusDrag.js in focus view) judges the
 * pointer, so a placement lands where a dragged window would. Pure; the gesture
 * is features/wm/placeDrag.js.
 *
 * A placement answers:
 *   aim(previous, point)  -> the choice under the pointer, or null
 *   first()               -> where the keyboard starts
 *   step(choice, dir)     -> the keyboard's next choice; dir 'left'|'right'|'up'|'down'|'center'
 *   keep(choice, point)   -> a choice made before the state changed, made again
 *   picture(choice)       -> what tileDrag.js draws
 *   describe(choice)      -> what a release does, in words
 *   commit(choice)        -> the actions a release dispatches, or null to cancel
 */

import { reducer } from './reducer.js';
import * as A from './actions.js';
import { liftedPanes, aim, previewDrag, arrival, dropAction, dropAt } from './dragPreview.js';
import { focusDrag, focusAim, focusShow, focusCommit } from './focusDrag.js';
import { viewPlaces } from './focusView.js';
import * as bsp from './layout/bsp.js';
import { sameRealm } from './rooms.js';
import { isSingleInstance, getMaxInstances } from '../config/manifests.js';
import { SNAPSHOT_APP } from '../config/snapshotApp.js';
import { SN, TB } from '../utils/constants.js';
import { pickNeighbour } from '../utils/spatialNav.js';

const SIDE_OF = { left: 'left', right: 'right', up: 'top', down: 'bottom' };
const WORDS = { left: 'Left of', right: 'Right of', top: 'Above', bottom: 'Below' };
const NONE = new Map();

/**
 * What it takes to make an app's window a tile on the desktop on screen: its
 * own window if it may only have one and that is open, else a new one.
 *
 * @returns {{id: string, actions: object[], from?: number|string} | {refused: string}}
 */
export function bringApp(state, app, init = {}) {
  const here = state.workspaces.current;
  const mine = state.windows.filter(
    (w) => w.appId === app.id && !w.parentId && sameRealm(w.ws, here),
  );
  if (isSingleInstance(app.id) && mine.length) {
    const [win] = mine;
    const actions = [];
    if (win.ws !== here) actions.push(A.moveWindowToWorkspace(win.id, here, { follow: false }));
    if (win.m) actions.push(A.restoreWindow(win.id));
    if (win.sn === SN.FULL) actions.push(A.unmaximizeWindow(win.id));
    if (win.floating) actions.push(A.toggleFloating(win.id));
    return { id: win.id, actions, ...(win.ws !== here && { from: win.ws }) };
  }
  const most = getMaxInstances(app.id);
  if (mine.length >= most) return { refused: `${app.title}: ${most} windows is the limit.` };
  const open = A.openWindow(app, init);
  return { id: open.id, actions: [open] };
}

/** An empty snapshot standing in for the one a release will make. */
export function bringSnapshot(name, origin) {
  const add = A.addSnapshot(SNAPSHOT_APP, name, { origin });
  return { id: add.id, actions: [add] };
}

/**
 * @param {{id: string, actions: object[]}} brought - from bringApp/bringSnapshot
 * @returns the placement, or null when the desktop cannot take it
 */
export function openPlacement(state, { id, actions }) {
  const here = state.workspaces.current;
  const view = state.focusViews[here];
  const covered = state.windows.some(
    (w) => w.ws === here && !w.m && w.sn === SN.FULL && w.id !== id,
  );
  const bring = [...actions];
  // Going to a tile takes a fullscreen window out of the way. In focus view a
  // tile that arrives takes the middle, so the one that had it takes it back,
  // and the new one is placed from the ring.
  if (!view) bring.push(A.focusWindow(id));
  else if (bring.length || covered) bring.push(A.focusWindow(view.at));

  const staged = [A.closeLauncher(), ...bring].reduce(reducer, state);
  if (!staged.windows.some((w) => w.id === id && w.ws === here && !w.m)) return null;
  const place = view
    ? inFocusView(staged, id, bring, !bsp.has(state.layouts[here], id))
    : inTiles(state, staged, id, bring);
  return place && { id, ...place };
}

const titleIn = (state, id) => state.windows.find((w) => w.id === id)?.t ?? 'it';

function inTiles(before, staged, id, bring) {
  const lifted = liftedPanes(staged, id);
  // No other tile to aim at: anywhere on the desktop takes it.
  const bare = lifted.shown.size === 0;
  const { w, h } = staged.env.viewport;
  const onDesk = (p) => p.x >= 0 && p.x <= w && p.y >= TB && p.y <= h;

  /** A choice made by name rather than by pointing. */
  const named = (drop) => ({
    drop,
    byKey: true,
    ...(drop.zone === 'only' ? arrival(staged, id) : previewDrag(staged, id, lifted, drop)),
  });
  const panes = () => [...lifted.shown].map(([pane, r]) => ({ id: pane, ...r }));

  const first = () => {
    if (bare) return named({ zone: 'only' });
    const [top] = panes().sort((a, b) => a.y - b.y || a.x - b.x);
    const targetId = lifted.shown.has(before.activeId) ? before.activeId : top.id;
    const r = lifted.shown.get(targetId);
    return named({ targetId, zone: r.w >= r.h ? 'right' : 'bottom' });
  };

  const self = {
    mode: 'tiles',
    aim(previous, point) {
      if (!onDesk(point)) return null;
      if (bare) return { ...named({ zone: 'only' }), byKey: false };
      return aim(staged, id, lifted, previous?.byKey ? null : previous, point);
    },
    first,
    step(choice, dir) {
      if (bare) return first();
      const drop = choice?.drop ?? first().drop;
      if (dir === 'center') {
        // As the pointer would read it: onto a snapshot tile is into it.
        const r = lifted.shown.get(drop.targetId);
        const there = dropAt(staged, id, lifted, { x: r.x + r.w / 2, y: r.y + r.h / 2 });
        return named(there ?? { targetId: drop.targetId, zone: 'center' });
      }
      const zone = SIDE_OF[dir];
      // The side asked for; asked for again, the same side of the pane beyond.
      if (drop.zone !== zone) return named({ targetId: drop.targetId, zone });
      const next = pickNeighbour(panes(), drop.targetId, dir);
      return next ? named({ targetId: next, zone }) : choice ?? named(drop);
    },
    keep(choice, point) {
      if (!choice?.byKey) return point ? self.aim(choice, point) : first();
      const { drop } = choice;
      return drop.zone !== 'only' && lifted.shown.has(drop.targetId) ? named(drop) : first();
    },
    picture(choice) {
      const shown = choice?.drop ? choice : { rects: lifted.rects, slot: null, onto: null };
      const into = choice?.drop?.zone === 'into'
        ? { label: `Move into ${titleIn(staged, choice.drop.targetId)}` } : null;
      return { rects: shown.rects, slot: shown.slot, onto: shown.onto, reveal: lifted.heir, ...into };
    },
    describe(choice) {
      const drop = choice?.drop;
      if (!drop) return null;
      if (drop.zone === 'only') return 'Onto the empty desktop';
      const title = titleIn(staged, drop.targetId);
      if (drop.zone === 'into') return `Into ${title}`;
      return drop.zone === 'center' ? `Stack on ${title}` : `${WORDS[drop.zone]} ${title}`;
    },
    /** Where addSnapshot() should put the real one. */
    spot(choice) {
      const drop = choice?.drop;
      if (!drop || drop.zone === 'only') return {};
      return drop.zone === 'into' ? { workspace: drop.room } : { targetId: drop.targetId, side: drop.zone };
    },
    commit(choice) {
      const drop = choice?.drop;
      if (!drop) return null;
      const move = drop.zone === 'only' ? [] : [dropAction(id, drop)];
      // Gone inside a snapshot, its tile is what there is to see and work with.
      if (drop.zone === 'into') move.push(A.focusWindow(drop.targetId));
      return [...bring, ...move, A.closeLauncher()];
    },
  };
  return self;
}

function inFocusView(staged, id, bring, arriving) {
  const drag = focusDrag(staged, id);
  if (!drag) return null;
  const { w, h } = staged.env.viewport;
  // A tile on its way in has a seat in the ring kept for it, so the view is
  // drawn that way throughout: what is aimed at is what is judged.
  const seated = arriving ? viewPlaces(drag.view, drag.tree, drag.env) : null;
  const middle = () => [...drag.tiles].map(([slot, r]) => ({ id: slot, ...r }));

  /** A point on a middle tile, or at a side of the screen. */
  const pointFor = ({ targetId, side }) => {
    if (side) {
      return {
        left: { x: 4, y: (TB + h) / 2 },
        right: { x: w - 4, y: (TB + h) / 2 },
        top: { x: w / 2, y: TB + 4 },
        bottom: { x: w / 2, y: h - 4 },
      }[side];
    }
    const r = drag.tiles.get(targetId);
    return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  };
  const named = (spec) => {
    let target = focusAim(drag, pointFor(spec));
    // Near the edge of the screen a point on a large middle tile asks for that
    // side of the screen instead, so take the kind from its centre and name the part.
    if (spec.targetId && target) target = { ...target, drop: { ...target.drop, zone: spec.zone } };
    return target ? { drop: target, spec, byKey: true } : null;
  };
  const first = () => {
    if (!drag.tiles.size) return named({ side: 'right' });
    const targetId = drag.tiles.has(drag.view.at) ? drag.view.at : middle()[0].id;
    const r = drag.tiles.get(targetId);
    return named({ targetId, zone: r.w >= r.h ? 'right' : 'bottom' });
  };

  const self = {
    mode: 'focus',
    aim(previous, point) {
      if (point.y < TB || point.x < 0 || point.x > w || point.y > h) return null;
      const target = focusAim(drag, point);
      return target ? { drop: target } : null;
    },
    first,
    step(choice, dir, shift = false) {
      if (dir !== 'center' && (shift || !drag.tiles.size)) return named({ side: SIDE_OF[dir] }) ?? choice;
      if (!drag.tiles.size) return choice;
      const spec = choice?.spec?.targetId ? choice.spec : first()?.spec;
      if (!spec) return choice;
      if (dir === 'center') return named({ targetId: spec.targetId, zone: 'center' });
      const zone = SIDE_OF[dir];
      if (spec.zone !== zone) return named({ targetId: spec.targetId, zone });
      const next = pickNeighbour(middle(), spec.targetId, dir);
      return next ? named({ targetId: next, zone }) : choice;
    },
    keep(choice, point) {
      if (!choice?.byKey) return point ? self.aim(choice, point) : first();
      return (choice.spec.side || drag.tiles.has(choice.spec.targetId)) ? named(choice.spec) : first();
    },
    picture(choice) {
      const shown = focusShow(drag, choice?.drop ?? null);
      const places = seated ? new Map([...seated, ...(shown.places ?? [])]) : shown.places;
      return { rects: NONE, slot: null, onto: null, reveal: null, ...shown, places };
    },
    describe(choice) {
      if (!choice?.drop) return null;
      const { targetId, zone } = choice.drop.drop;
      const shown = focusShow(drag, choice.drop);
      if (targetId) {
        const title = titleIn(staged, targetId);
        if (zone !== 'center') return `Share the middle: ${WORDS[zone].toLowerCase()} ${title}`;
        return shown.label === 'Swap' ? `Swap with ${title}` : `Replace ${title}`;
      }
      if (shown.label) return `${shown.label} places`;
      return shown.note ? `Send ${shown.note}` : null;
    },
    spot: () => ({}),
    /** For a tile made by other means: what moves it, judged on the state it is in. */
    follow(state, made, choice) {
      const now = focusDrag(state, made);
      return now && choice?.drop ? focusCommit(now, choice.drop) : [];
    },
    commit(choice) {
      if (!choice?.drop) return null;
      return [...bring, ...focusCommit(drag, choice.drop), A.closeLauncher()];
    },
  };
  return self;
}
