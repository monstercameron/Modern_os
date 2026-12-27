/**
 * What a start screen tile knows about its app's windows, and what it can do
 * to them. The controls on the tile and the tile's menu both go through here.
 */

import { SN } from '../../utils/constants.js';
import { MENU_ACTIONS } from '../../utils/contextMenuStateMachine.js';
import { isSingleInstance, getMaxInstances } from '../../config/manifests.js';
import { store, dispatch, actions } from '../../kernel/index.js';
import { placeLabel, sameRealm } from '../../kernel/rooms.js';
import { floatApp, windowToFloat } from './floatApp.js';

/** Oldest first, so a window keeps its number while others are used. */
export const appWindows = (state, appId) =>
  state.windows.filter((w) => w.appId === appId && !w.parentId);

/** The window a control acts on: the picked one, else the one Float would take. */
export const targetWindow = (state, appId, picked) =>
  appWindows(state, appId).find((w) => w.id === picked) ?? windowToFloat(state, appId);

const windowMode = (w) => {
  if (w.m) return 'minimized';
  if (w.sn === SN.FULL) return 'maximized';
  return w.floating ? 'floating' : 'tiled';
};

export const describeWindow = (w) => `${placeLabel(store.getState().windows, w.ws)}, ${windowMode(w)}`;

/** Whether "New Window" would make one: the app allows it and has one already. */
export function canOpenAnother(state, appId) {
  const open = state.windows.filter((w) => w.appId === appId);
  // The limit is for each desktop: a snapshot's windows are its own.
  const here = open.filter((w) => sameRealm(w.ws, state.workspaces.current)).length;
  return open.length > 0 && !isSingleInstance(appId) && here < getMaxInstances(appId);
}

/** Changes when anything a tile shows about its windows does, and only then. */
export function windowSignature(state, appId) {
  const list = appWindows(state, appId);
  if (list.length === 0) return '';
  const each = list.map((w) => `${w.id},${w.ws},${Number(w.m)},${Number(w.floating)},${w.sn}`);
  return `${windowToFloat(state, appId).id}|${each.join(';')}`;
}

/**
 * Do one thing to the app's windows. Showing a window goes to it; putting one
 * away or sending it elsewhere leaves the start screen up.
 *
 * @param {object} app - APPS entry
 * @param {{op: string, id?: string, workspace?: number}} spec
 */
export function runWindowAction(app, { op, id, workspace }) {
  const find = () => store.getState().windows.find((w) => w.id === id);
  // Focus follows the window to its workspace and unhides it.
  const goTo = (options) => dispatch([actions.focusWindow(id, options), actions.closeLauncher()]);

  if (op === 'new') return void dispatch(actions.openWindow(app));
  if (op === 'openOn') {
    return void dispatch([actions.switchWorkspace(workspace), actions.openWindow(app)]);
  }
  if (op === 'closeAll') {
    return void dispatch(appWindows(store.getState(), app.id).map((w) => actions.closeWindow(w.id)));
  }
  if (!find()) return undefined;

  switch (op) {
    case 'focus':
      goTo();
      break;
    case 'float':
      floatApp(app, { windowId: id });
      break;
    case 'tile':
      goTo();
      if (find().sn === SN.FULL) dispatch(actions.unmaximizeWindow(id));
      if (find().floating) dispatch(actions.toggleFloating(id));
      break;
    case 'maximize':
      goTo();
      dispatch(actions.maximizeWindow(id));
      break;
    case 'unmaximize':
      goTo();
      dispatch(actions.unmaximizeWindow(id));
      break;
    case 'snapLeft':
    case 'snapRight':
      // Snapping floats a tile, which should not drop the other floaters.
      goTo({ keepLayers: !find().floating });
      dispatch(actions.snapWindow(id, op === 'snapLeft' ? SN.LEFT : SN.RIGHT));
      break;
    case 'minimize':
      dispatch(actions.minimizeWindow(id));
      break;
    case 'restore':
      dispatch(actions.restoreWindow(id));
      break;
    case 'close':
      dispatch(actions.closeWindow(id));
      break;
    case 'move':
      dispatch(actions.moveWindowToWorkspace(id, workspace, { follow: false }));
      break;
    default:
      break;
  }
  return undefined;
}

// ---------- the tile menu ----------

const entry = (id, label, icon, run, extra) => ({
  id, label, icon, run, action: MENU_ACTIONS.WINDOW, ...extra,
});
const separator = (id) => ({ id, type: 'separator' });
const workspaces = (state) => Array.from({ length: state.workspaces.count }, (_, i) => i + 1);
const closeEntry = (w) => entry(`win-${w.id}-close`, 'Close', '✕', { op: 'close', id: w.id });

/** Everything but Close that can be done to one window. */
function windowItems(state, w) {
  const key = (name) => `win-${w.id}-${name}`;
  const item = (name, label, icon, op) => entry(key(name), label, icon, { op, id: w.id });
  const max = w.sn === SN.FULL;
  // As in the window's own menu: no snapping a tile of a focus view.
  const snaps = state.focusViews[w.ws] && !w.floating ? [] : [
    item('left', 'Snap Left', '◀', 'snapLeft'),
    item('right', 'Snap Right', '▶', 'snapRight'),
  ];

  return [
    item('focus', 'Focus', '◎', 'focus'),
    w.floating && !max ? item('float', 'Tile', '⊞', 'tile') : item('float', 'Float', '❐', 'float'),
    max ? item('max', 'Restore Size', '❒', 'unmaximize') : item('max', 'Maximize', '□', 'maximize'),
    w.m ? item('min', 'Restore', '▲', 'restore') : item('min', 'Minimize', '−', 'minimize'),
    separator(key('sep-snap')),
    ...snaps,
    {
      id: key('move'),
      label: 'Move to Workspace',
      icon: '⇥',
      submenu: workspaces(state).map((n) => entry(
        key(`ws-${n}`), `Workspace ${n}`, '', { op: 'move', id: w.id, workspace: n }, { checked: n === w.ws },
      )),
    },
  ];
}

/**
 * The window part of a tile's menu: a single submenu, however many windows.
 * With none, the one thing Open and Open Floating above it do not cover.
 */
export function tileWindowMenu(state, app, picked) {
  const list = appWindows(state, app.id);
  const openOn = {
    id: 'open-on',
    label: 'Open on Workspace',
    icon: '↗',
    submenu: workspaces(state)
      .filter((n) => n !== state.workspaces.current)
      .map((n) => entry(`open-on-${n}`, `Workspace ${n}`, '', { op: 'openOn', workspace: n })),
  };
  if (list.length === 0) return [openOn];

  const more = canOpenAnother(state, app.id)
    ? [entry('new-window', 'New Window', '＋', { op: 'new' }), openOn]
    : [];

  if (list.length === 1) {
    const [only] = list;
    return [{
      id: 'window-menu',
      label: 'Window',
      icon: '❐',
      submenu: [
        ...windowItems(state, only),
        separator('sep-window'),
        ...more,
        closeEntry(only),
      ],
    }];
  }

  const target = targetWindow(state, app.id, picked);
  return [{
    id: 'window-menu',
    label: `Windows (${list.length})`,
    icon: '❐',
    submenu: [
      ...list.map((w, i) => ({
        id: `win-${w.id}`,
        label: `Window ${i + 1} · ${describeWindow(w)}`,
        // The one the tile's own controls are aimed at.
        icon: w.id === target.id ? '●' : '○',
        submenu: [...windowItems(state, w), separator(`win-${w.id}-sep-close`), closeEntry(w)],
      })),
      separator('sep-window'),
      ...more,
      entry('close-all', 'Close All Windows', '✕', { op: 'closeAll' }),
    ],
  }];
}
