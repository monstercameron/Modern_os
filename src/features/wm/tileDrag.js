/**
 * Dragging a tiled window somewhere else in the tiling.
 *
 * The gesture is transient UI state, so it lives here rather than in the
 * kernel: the window is not moved until the release. Meanwhile each window asks
 * this store where to draw itself. Resting on a workspace button brings that
 * workspace up with the window still in hand (see carry.js).
 *
 * In focus view the same gesture drags a tile into, about or out of the middle;
 * what it can be dropped on is kernel/focusDrag.js.
 */

import { useCallback, useSyncExternalStore } from 'react';
import { store, dispatch, actions, select } from '../../kernel/index.js';
import {
  canDrag, liftedPanes, aim, dropAction, previewDrag, carriedOver, arrival,
} from '../../kernel/dragPreview.js';
import { focusDrag, focusAim, focusShow, focusCommit } from '../../kernel/focusDrag.js';
import { lockCursor } from '../../utils/cursorLock.js';
import {
  pickUp, carryOver, carriedId, isSwitching, overTaskbar, releaseAt, putBack, letGo,
} from './carry.js';

/** Pointer travel before a press becomes a drag rather than a click. */
export const DRAG_THRESHOLD = 6;
/**
 * Travel before anywhere counts as a drop. Short of it the window is only
 * lifted, so the others are seen closing up and a release puts it back.
 */
export const ARM_DISTANCE = 32;
/** How long after a release the windows keep the drag's quick transition. */
const SETTLE_MS = 320;

const NONE = new Map();

/** null, or { phase: 'drag'|'settle', id, x, y, rects, slot, onto, reveal } */
let view = null;
const listeners = new Set();
let settleTimer = 0;
/** Tears down the gesture in progress. */
let abandon = null;

function publish(next) {
  view = next;
  for (const listener of [...listeners]) listener();
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The release that ends a drag must not also click what is under it. */
function swallowClick() {
  const swallow = (e) => { e.stopPropagation(); e.preventDefault(); };
  window.addEventListener('click', swallow, { capture: true, once: true });
  // No click may follow at all; do not eat a later one.
  setTimeout(() => window.removeEventListener('click', swallow, true), 0);
}

/** Draw a drag run from elsewhere: features/wm/placeDrag.js. */
export function showDragView(next) {
  clearTimeout(settleTimer);
  publish(next);
}

/** After a drag, the windows take their own places again, still quickly. */
export function settleDragView(id) {
  publish({ phase: 'settle', id, rects: NONE, slot: null, onto: null, reveal: null });
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => publish(null), SETTLE_MS);
}

/**
 * Watch a press that may become a drag. Call from the handle's pointerdown; a
 * press that does not travel is left alone, so the handle still clicks.
 */
export function startTileDrag(id, event) {
  const inFocus = select.focusViewOn(store.getState());
  const draggable = inFocus ? focusDrag : canDrag;
  if ((event.button ?? 0) !== 0 || !draggable(store.getState(), id)) return;
  abandon?.();

  const { pointerId } = event;
  const from = { x: event.clientX, y: event.clientY };
  // Holds the pointer to the handle, so focus does not follow it around.
  event.currentTarget.setPointerCapture?.(pointerId);

  let phase = 'press'; // then 'drag', and 'cancelled' or 'dropped' once it is over
  let point = from;
  let armed = false;
  let seen = null; // kernel state the geometry below was worked out from
  let world = null; // that state, or as if the window had been sent where it was carried
  let lifted = null;
  let sight = null; // what the drag has chosen, and how that is drawn
  // The focus view's counterparts of the four above.
  let focus = null;
  let target = null;
  let drawn = { key: null, picture: null };
  let releaseCursor = null;
  let unsubscribe = null;

  /** Put the screen back; the listeners stay until the button comes up. */
  const finish = () => {
    unsubscribe?.();
    releaseCursor?.();
    settleDragView(id);
  };

  const cancel = () => {
    if (phase !== 'drag') return;
    phase = 'cancelled';
    finish();
    putBack();
  };

  const updateFocus = (state) => {
    if (state !== seen) {
      seen = state;
      focus = focusDrag(state, id);
      drawn = { key: null, picture: null };
    }
    // Closed, hidden or sent away, or the view left, from the keyboard mid-drag.
    if (!focus) { cancel(); return; }
    target = armed && !overTaskbar(point) ? focusAim(focus, point) : null;
    // Worked out afresh only for a new place, so the windows are not redrawn.
    const key = JSON.stringify(target);
    if (key !== drawn.key) drawn = { key, picture: focusShow(focus, target) };
    publish({
      phase: 'drag', id, x: point.x, y: point.y, reveal: null, rects: NONE, slot: null, onto: null,
      ...drawn.picture,
    });
  };

  const update = () => {
    if (phase !== 'drag' || isSwitching()) return;
    const state = store.getState();
    armed ||= Math.hypot(point.x - from.x, point.y - from.y) >= ARM_DISTANCE;
    if (inFocus) { updateFocus(state); return; }
    if (state !== seen) {
      seen = state;
      const win = state.windows.find((w) => w.id === id);
      const abroad = carriedId() === id && win && win.ws !== state.workspaces.current;
      world = abroad ? carriedOver(state, id) : state;
      lifted = null;
    }
    // Closed, hidden, sent away or covered from the keyboard mid-drag.
    if (state.launcherOpen || !canDrag(world, id)) { cancel(); return; }
    lifted ??= liftedPanes(world, id);

    // No drop zones over the taskbar, where the pointer is after a button.
    const bar = overTaskbar(point);
    sight = armed && !bar ? aim(world, id, lifted, sight, point) : null;
    // A workspace with no tiles has nothing to aim at: show the place it gets.
    const bare = world !== state && !bar && lifted.shown.size === 0;
    const { rects, slot, onto } = bare
      ? arrival(world, id)
      : sight ?? previewDrag(world, id, lifted, null);
    // Over the middle of a snapshot tile the window goes in, and says so.
    const into = sight?.drop?.zone === 'into'
      && state.windows.find((w) => w.id === sight.drop.targetId);
    publish({
      phase: 'drag', id, x: point.x, y: point.y, reveal: lifted.heir, rects, slot, onto,
      ...(into && { label: `Move into ${into.t}` }),
    });
  };

  /** What a release here does; nothing at all means the window goes back. */
  const landing = () => {
    if (inFocus) return focusCommit(focus, target);
    const { to, onButton } = releaseAt(point);
    const win = store.getState().windows.find((w) => w.id === id);
    const move = win && win.ws !== to ? [actions.moveWindowToWorkspace(id, to)] : [];
    // Let go on a button: it is sent there and takes whatever place it is given.
    const drop = onButton ? null : dropAction(id, sight?.drop);
    return drop ? [...move, drop] : move;
  };

  const mine = (e) => e.pointerId === pointerId;

  const onMove = (e) => {
    if (!mine(e)) return;
    point = { x: e.clientX, y: e.clientY };
    // The button came up somewhere that never told us.
    if (e.buttons === 0) { abandon(); return; }
    if (phase === 'press') {
      if (Math.hypot(point.x - from.x, point.y - from.y) < DRAG_THRESHOLD) return;
      phase = 'drag';
      clearTimeout(settleTimer);
      releaseCursor = lockCursor('grabbing');
      if (!inFocus) pickUp(id, update);
      unsubscribe = store.subscribe(update);
    }
    e.preventDefault();
    update();
    if (phase === 'drag' && !inFocus) carryOver(point);
  };

  const onUp = (e) => {
    if (!mine(e)) return;
    if (phase === 'drag') {
      point = { x: e.clientX, y: e.clientY };
      update();
    }
    // A small tile that only wobbled was clicked, and the click swaps it in.
    const wobbled = phase === 'drag' && !armed && focus?.inCentre === false;
    if (phase !== 'press' && !wobbled) swallowClick();
    const commit = phase === 'drag' ? landing() : [];
    if (commit.length) {
      // Unsubscribes before dispatching, so the commit does not redraw the drag.
      phase = 'dropped';
      finish();
      dispatch(commit);
      // Only now that it belongs here, so it never leaves the screen.
      letGo();
    }
    // With nothing to commit, this is what puts the window back.
    abandon();
  };

  const onKey = (e) => {
    if (e.key !== 'Escape' || phase !== 'drag') return;
    // Cancels the drag only; nothing else hears this Escape.
    e.preventDefault();
    e.stopImmediatePropagation();
    cancel();
  };

  const onPointerCancel = (e) => { if (mine(e)) abandon(); };

  const onMenu = (e) => {
    // A finger held still asked for the menu, not for a drag.
    if (phase === 'press') { abandon(); return; }
    if (phase !== 'drag') return;
    e.preventDefault();
    e.stopPropagation();
    cancel();
  };

  // A fresh press means the old gesture is over, whatever we missed.
  const onDown = () => abandon();

  const handlers = [
    ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onPointerCancel],
    ['pointerdown', onDown], ['keydown', onKey], ['contextmenu', onMenu],
  ];
  // Capture: ahead of the keymap, and past controls that stop propagation.
  for (const [type, fn] of handlers) window.addEventListener(type, fn, true);
  window.addEventListener('blur', cancel);

  abandon = () => {
    abandon = null;
    for (const [type, fn] of handlers) window.removeEventListener(type, fn, true);
    window.removeEventListener('blur', cancel);
    cancel();
  };
}

/** The drag in progress, for the overlay. */
export function useTileDragView() {
  return useSyncExternalStore(subscribe, () => view);
}

/** A window's place in the focus view during a drag, or null to use its own. */
export function usePreviewPlace(id) {
  const get = useCallback(() => view?.places?.get(id) ?? null, [id]);
  return useSyncExternalStore(subscribe, get);
}

/** Where a window should be drawn during a drag, or null to use its own bounds. */
export function usePreviewRect(id) {
  const get = useCallback(() => view?.rects.get(id) ?? null, [id]);
  return useSyncExternalStore(subscribe, get);
}

/** Is this the window in the user's hand? */
export function useIsLifted(id) {
  const get = useCallback(() => view?.phase === 'drag' && view.id === id, [id]);
  return useSyncExternalStore(subscribe, get);
}

/** Is this a stacked window showing only because the one in front is lifted? */
export function useIsRevealed(id) {
  const get = useCallback(() => view?.reveal === id, [id]);
  return useSyncExternalStore(subscribe, get);
}

/** True from the start of a drag until the windows have settled after it. */
export function useTileDragging() {
  return useSyncExternalStore(subscribe, () => view !== null);
}
