/**
 * Carrying a dragged window to another workspace.
 *
 * Resting a drag on one of the taskbar's workspace buttons brings that workspace
 * up with the window still in hand. Only the view changes then: the kernel
 * leaves the window where it was until the release, so cancelling has nothing to
 * undo. Shared by the floating drag and the tile drag; transient UI state, so
 * not in the kernel.
 */

import { useCallback, useSyncExternalStore } from 'react';
import { store, dispatch, actions } from '../../kernel/index.js';
import { TB } from '../../utils/constants.js';

/** How long a drag rests on a button before the desktop follows it there. */
export const HOVER_DELAY = 450;

/** Where the window in hand is drawn: above the others, below the start screen. */
export const CARRY_Z = 1395;

/** The drag in progress: {id, home, focus, carried, over, onArrive}. */
let hand = null;
let timer = 0;
let switching = false;
/** What the UI draws of it. */
let carried = null;
let over = null;
let atBar = false;
const listeners = new Set();

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function publish() {
  const nextCarried = hand?.carried ? hand.id : null;
  const nextOver = hand?.over ?? null;
  const nextBar = !!hand?.atBar;
  if (nextCarried === carried && nextOver === over && nextBar === atBar) return;
  carried = nextCarried;
  over = nextOver;
  atBar = nextBar;
  for (const listener of [...listeners]) listener();
}

/** The taskbar is no part of the desktop: nothing snaps or docks over it. */
export const overTaskbar = (point) => point.y < TB;

/** The workspace button under a point, or null. */
export function workspaceAt(point) {
  if (!overTaskbar(point)) return null;
  const button = document.elementFromPoint?.(point.x, point.y)
    ?.closest('[data-taskbar] [data-workspace]');
  return button ? Number(button.dataset.workspace) : null;
}

/* A release must not be overtaken by the switch it was about to cause. */
const stopWaiting = () => clearTimeout(timer);

/**
 * A window has been picked up.
 *
 * @param {string} id
 * @param {Function} [onArrive] - called each time the desktop has followed it
 *        to another workspace
 */
export function pickUp(id, onArrive) {
  letGo();
  const state = store.getState();
  hand = {
    id, onArrive, home: state.workspaces.current, focus: state.activeId,
    carried: false, over: null, atBar: false,
  };
  window.addEventListener('pointerup', stopWaiting, true);
}

/** The pointer holding it is now here. */
export function carryOver(point) {
  if (!hand) return;
  hand.atBar = overTaskbar(point);
  const workspace = workspaceAt(point);
  if (workspace === hand.over) {
    publish();
    return;
  }
  hand.over = workspace;
  stopWaiting();
  if (workspace !== null && workspace !== store.getState().workspaces.current) {
    timer = setTimeout(() => show(workspace), HOVER_DELAY);
  }
  publish();
}

function show(workspace) {
  hand.carried = true;
  // Before the switch, so the window never leaves the screen.
  publish();
  switching = true;
  dispatch([
    actions.switchWorkspace(workspace),
    // An empty workspace would bring up the start screen over the drop.
    actions.closeLauncher(),
    // Keys meant for the window in hand must not act on another one.
    actions.focusWindow(null),
  ]);
  switching = false;
  hand?.onArrive?.();
}

/**
 * True while the desktop is being switched. Listeners hear each of the actions
 * in turn, and the state between them is not one to judge a drag by.
 */
export const isSwitching = () => switching;

/**
 * Where a release at this point leaves the window.
 *
 * @returns {{to: number|undefined, onButton: boolean}} the workspace it belongs
 *          on; onButton when it was let go on the button itself, which says
 *          which workspace but not whereabouts on it
 */
export function releaseAt(point) {
  const state = store.getState();
  const button = workspaceAt(point);
  const win = state.windows.find((w) => w.id === hand?.id);
  return {
    to: button ?? (hand?.carried ? state.workspaces.current : win?.ws),
    onButton: button !== null,
  };
}

/** The drag is over and the window has been dealt with. */
export function letGo() {
  stopWaiting();
  window.removeEventListener('pointerup', stopWaiting, true);
  hand = null;
  publish();
}

/** Abandoned: back to the workspace it was picked up on, focus as it was. */
export function putBack() {
  if (hand?.carried) {
    const { home, focus } = hand;
    const focused = store.getState().windows.find((w) => w.id === focus);
    dispatch([
      actions.switchWorkspace(home),
      ...(focused?.ws === home ? [actions.focusWindow(focus, { keepLayers: true })] : []),
    ]);
  }
  letGo();
}

/** The window carried away from where it was picked up, if any. */
export const carriedId = () => carried;

export function useCarriedId() {
  return useSyncExternalStore(subscribe, carriedId);
}

export function useIsCarried(id) {
  const get = useCallback(() => carried === id, [id]);
  return useSyncExternalStore(subscribe, get);
}

/** The workspace button a drag is resting on, or null. */
export function useDropWorkspace() {
  return useSyncExternalStore(subscribe, () => over);
}

/** Whether a window in hand is over the taskbar. */
export function useCarryAtBar() {
  return useSyncExternalStore(subscribe, () => atBar);
}
