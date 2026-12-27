/**
 * What the shell can do with snapshot tiles. The tile, the menus, the keymap
 * and the drags all call these; SnapshotsHost.jsx draws what they ask for.
 */

import eventBus from '../../utils/eventBus.js';
import { store, dispatch, actions } from '../../kernel/index.js';
import { loadInside } from '../../kernel/session.js';
import { embedInDesktop, embedRefusal, savedOrigins } from '../../kernel/embed.js';
import {
  MAX_NEST, isRoom, isSnapshot, tileOf, pathTo, originsAround, refusal, placeLabel,
} from '../../kernel/rooms.js';
import { APPS } from '../../config/apps.js';
import { SNAPSHOT_APP } from '../../config/snapshotApp.js';
import { unpackAppState } from '../session/appState.js';
import { getLayout, updateLayout, putBack } from '../layouts/savedLayouts.js';
import { notice } from '../layouts/layoutCommands.js';
import { MAX_LAYOUT } from '../layouts/layoutSnapshot.js';
import { MENU_ACTIONS } from '../../utils/contextMenuStateMachine.js';

export const SNAPSHOT_ADD_ASK = 'snapshots.add';
export const SNAPSHOT_RENAME_ASK = 'snapshots.rename';

/**
 * Why a saved layout (null for an empty snapshot) cannot go on `ws`, in words,
 * or null when it can.
 */
export function cannotPlace(state, entry, ws = state.workspaces.current) {
  if (pathTo(state.windows, ws).length >= MAX_NEST) return `Snapshots only go ${MAX_NEST} deep.`;
  if (!entry) return null;
  const around = originsAround(state.windows, ws);
  if (around.has(entry.id)) return `“${entry.name}” can’t go inside itself.`;
  const held = [...savedOrigins(entry.desktop)].find((origin) => around.has(origin));
  if (!held) return null;
  const inner = getLayout(held)?.name ?? 'this snapshot';
  return `“${entry.name}” holds “${inner}”, so it can’t go inside it.`;
}

/** "Snapshot", "Snapshot 2", ... */
function freeName(state) {
  const taken = new Set(state.windows.filter(isSnapshot).map((w) => w.t));
  let name = SNAPSHOT_APP.title;
  for (let n = 2; taken.has(name); n += 1) name = `${SNAPSHOT_APP.title} ${n}`;
  return name;
}

/**
 * Put a snapshot on a desktop as a tile: a copy of a saved layout, or an empty
 * one.
 *
 * @param {string|null} layoutId - the saved layout; null for an empty snapshot
 * @param {object} [spot]
 * @param {number|string} [spot.workspace] where, if not the desktop on screen
 * @param {string} [spot.targetId] a tiled window there to place it by
 * @param {'left'|'right'|'top'|'bottom'|'center'} [spot.side] which side of that
 *   window, or 'center' to stack on it
 * @returns {string|null} the new tile's window id; null when it could not be
 *   placed, and a notice has said why
 */
export function placeSnapshot(layoutId, { workspace, targetId, side } = {}) {
  const state = store.getState();
  const ws = workspace ?? state.workspaces.current;
  const entry = layoutId ? getLayout(layoutId) : null;
  if (layoutId && !entry) return null;

  const why = cannotPlace(state, entry, ws);
  if (why) {
    notice(why);
    return null;
  }
  const contents = entry
    ? loadInside(state, entry.desktop, { apps: APPS, workspace: ws, origin: entry.id })
    : null;
  if (entry && !contents) {
    notice(`“${entry.name}” can no longer be opened.`);
    return null;
  }

  const name = entry?.name ?? freeName(state);
  const action = actions.addSnapshot(SNAPSHOT_APP, name, {
    origin: entry?.id, workspace: ws, targetId, side, contents,
  });
  // In place before anything mounts and asks for it.
  if (contents) unpackAppState(entry.desktop.apps, contents.ids);
  dispatch(action);
  if (!store.getState().windows.some((w) => w.id === action.id)) {
    notice(`There is no room for “${name}” there.`);
    return null;
  }
  return action.id;
}

export const enterSnapshot = (tileId) => dispatch(actions.enterSnapshot(tileId));

/** Up one layer, or all the way up to `to`. */
export const goUp = (to) => dispatch(actions.leaveSnapshot(to));

/**
 * Send a window to another desktop, saying why if it cannot go. The one on
 * screen stays.
 */
function send(windowId, ws) {
  const state = store.getState();
  const win = state.windows.find((w) => w.id === windowId);
  if (!win || win.ws === ws) return false;
  const why = refusal(state.windows, win, ws);
  if (why) {
    const words = {
      self: `“${win.t}” can’t go inside itself.`,
      deep: `Snapshots only go ${MAX_NEST} deep.`,
      full: `${placeLabel(state.windows, ws)} already has as many ${win.t} windows as it may.`,
    };
    notice(words[why].replace(/^./, (c) => c.toUpperCase()));
    return false;
  }
  dispatch(actions.moveWindowToWorkspace(windowId, ws, { follow: false }));
  return true;
}

/** Drop a window into a snapshot tile. */
export function moveInto(windowId, tileId) {
  const tile = store.getState().windows.find((w) => w.id === tileId);
  return isSnapshot(tile) ? send(windowId, tile.room) : false;
}

/** Take a window out of the snapshot it is in, onto the layer above. */
export function moveUp(windowId) {
  const { windows } = store.getState();
  const win = windows.find((w) => w.id === windowId);
  const tile = win && tileOf(windows, win.ws);
  return tile ? send(windowId, tile.ws) : false;
}

/** The snapshot tiles on the same desktop that a window could go into. */
export function tilesFor(state, windowId) {
  const win = state.windows.find((w) => w.id === windowId);
  if (!win || win.parentId) return [];
  return state.windows.filter(
    (w) => isSnapshot(w) && w.ws === win.ws && w.id !== windowId && !refusal(state.windows, win, w.room),
  );
}

/**
 * A window menu's items for crossing layers. Each carries `run`, which the menu
 * calls for MENU_ACTIONS.MOVE_LAYER.
 */
export function layerMenu(state, windowId) {
  const win = state.windows.find((w) => w.id === windowId);
  if (!win || win.parentId) return [];
  const item = (id, label, icon, run) => ({ id, label, icon, run, action: MENU_ACTIONS.MOVE_LAYER });
  const items = isRoom(win.ws)
    ? [item('move-up', 'Move up a layer', '⤴', () => moveUp(windowId))]
    : [];
  for (const tile of tilesFor(state, windowId)) {
    items.push(item(`move-into-${tile.id}`, `Move into ${tile.t}`, '⤵', () => moveInto(windowId, tile.id)));
  }
  return items;
}

/** Why one saved layout cannot go inside another, in words, or null. */
export function cannotEmbed(sourceId, targetId) {
  const source = getLayout(sourceId);
  const target = getLayout(targetId);
  if (!source || !target) return 'That layout has been deleted.';
  return words(embedRefusal(target, source), source, target);
}

function words(why, source, target) {
  if (!why) return null;
  return {
    self: source.id === target.id
      ? `“${source.name}” can’t go inside itself.`
      : `“${source.name}” holds “${target.name}”, so it can’t go inside it.`,
    deep: `Snapshots only go ${MAX_NEST} deep.`,
    full: `There is no room for another snapshot in “${target.name}”.`,
    unreadable: `“${source.name}” or “${target.name}” can no longer be opened.`,
  }[why];
}

/**
 * Put a copy of one saved layout inside another, as a snapshot tile in its first
 * position. Neither has to be open. A notice says what happened, with Undo.
 *
 * @returns {boolean} whether it was put there
 */
export function embedLayout(sourceId, targetId) {
  const source = getLayout(sourceId);
  const target = getLayout(targetId);
  if (!source || !target) return false;
  const { desktop, error } = embedInDesktop(target, source, { apps: APPS, app: SNAPSHOT_APP });
  if (error) {
    notice(words(error, source, target));
    return false;
  }
  // Too much to keep: the arrangement matters more than what was typed in it.
  if (JSON.stringify(desktop).length > MAX_LAYOUT) delete desktop.apps;
  const was = updateLayout(targetId, JSON.parse(JSON.stringify(desktop)));
  if (!was) return false;
  notice(`Put “${source.name}” in “${target.name}”.`, () => putBack(was));
  return true;
}

/** Ask which snapshot to add here (SnapshotsHost.jsx). */
export const askAdd = (spot = {}) => eventBus.publish(SNAPSHOT_ADD_ASK, spot);

export const askRename = (tileId) => eventBus.publish(SNAPSHOT_RENAME_ASK, { id: tileId });
