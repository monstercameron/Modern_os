/**
 * "Float" on a tile: the app in a floating window, focused.
 *
 * An app that already has a window gets that one floated. Only an app with no
 * window at all opens a new one, so this never spawns a duplicate.
 */

import { SN } from '../../utils/constants.js';
import { store, dispatch, actions } from '../../kernel/index.js';

/**
 * The window a Float request acts on: the topmost of the app's windows,
 * preferring this workspace and then what is not hidden.
 */
export function windowToFloat(state, appId) {
  const rank = (w) => (w.ws === state.workspaces.current ? 2 : 0) + (w.m ? 0 : 1);
  return state.windows
    .filter((w) => w.appId === appId && !w.parentId)
    .sort((a, b) => rank(b) - rank(a) || b.z - a.z)[0] ?? null;
}

/** The window named, if it is still the app's; otherwise the one Float picks. */
const floatTarget = (state, appId, windowId) =>
  state.windows.find((w) => w.id === windowId && w.appId === appId) ?? windowToFloat(state, appId);

/** What Float will find: 'none', 'tiled' (or maximized), or 'floating'. */
export function floatState(state, appId, windowId) {
  const win = floatTarget(state, appId, windowId);
  if (!win) return 'none';
  return win.floating && win.sn !== SN.FULL ? 'floating' : 'tiled';
}

/**
 * @param {object} app - APPS entry
 * @param {object} init - data for a new window; `windowId` names one to float
 */
export function floatApp(app, init) {
  const existing = floatTarget(store.getState(), app.id, init?.windowId);

  if (!existing) {
    const open = actions.openWindow(app, init, { keepLayers: true });
    // The second action finds nothing to float if the first was refused.
    dispatch([open, actions.toggleFloating(open.id)]);
    return;
  }

  // Focus follows the window to its workspace and unhides it. A tile on its way
  // to floating leaves the other floating windows where they are.
  dispatch([
    actions.focusWindow(existing.id, { keepLayers: !existing.floating }),
    actions.closeLauncher(),
  ]);
  if (existing.sn === SN.FULL) dispatch(actions.unmaximizeWindow(existing.id));
  if (!store.getState().windows.find((w) => w.id === existing.id).floating) {
    dispatch(actions.toggleFloating(existing.id));
  }
}
