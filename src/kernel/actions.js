/**
 * Kernel Actions
 *
 * Typed action creators. These replace the stringly-typed act(id, "type", payload)
 * dispatcher — every state change in the desktop goes through one of these.
 *
 * Creators are where impurity is allowed to live: minting an id or reading the
 * clock happens here so the reducer stays a pure function of (state, action).
 */

import { uid } from '../utils/constants.js';

export const ActionTypes = {
  // Windows
  WINDOW_OPEN: 'window/open',
  WINDOW_CLOSE: 'window/close',
  WINDOW_FOCUS: 'window/focus',
  WINDOW_MINIMIZE: 'window/minimize',
  WINDOW_RESTORE: 'window/restore',
  WINDOW_RESTORE_LAST: 'window/restoreLast',
  WINDOW_MAXIMIZE: 'window/maximize',
  WINDOW_UNMAXIMIZE: 'window/unmaximize',
  WINDOW_TOGGLE_MAXIMIZE: 'window/toggleMaximize',
  WINDOW_SNAP: 'window/snap',
  WINDOW_RESIZE_TILE: 'window/resizeTile',
  WINDOW_FOCUS_DIRECTION: 'window/focusDirection',
  WINDOW_RAISE_FLOATING: 'window/raiseFloating',
  WINDOW_MOVE_DIRECTION: 'window/moveDirection',
  RESIZE_MODE_SET: 'ui/resizeMode',
  ENV_SET: 'env/set',
  WINDOW_SNAP_QUAD: 'window/snapQuad',
  WINDOW_SET_BOUNDS: 'window/setBounds',
  WINDOW_MOVE_TO: 'window/moveTo',
  WINDOW_MOVE_TO_WORKSPACE: 'window/moveToWorkspace',
  WINDOW_TOGGLE_FLOATING: 'window/toggleFloating',
  WINDOW_RETILE: 'window/retile',
  WINDOW_RESIZE_FLOATING: 'window/resizeFloating',
  WINDOW_CENTER: 'window/center',

  // Stacks: several tiled windows sharing one slot
  WINDOW_STACK: 'window/stack',
  WINDOW_UNSTACK: 'window/unstack',
  WINDOW_STACK_CYCLE: 'window/stackCycle',

  // Drag a tiled window to one side of another
  WINDOW_DOCK: 'window/dock',

  // Tiling layout
  LAYOUT_TOGGLE_SPLIT: 'layout/toggleSplit',
  LAYOUT_ROTATE: 'layout/rotate',
  LAYOUT_EQUALIZE: 'layout/equalize',
  LAYOUT_SET_PREFERENCE: 'layout/setSplitPreference',
  LAYOUT_SET_RATIO: 'layout/setSplitRatio',

  // Focus view: one tile large, the others around it
  FOCUS_VIEW_SET: 'view/focus',
  FOCUS_VIEW_PLACE: 'view/place',
  FOCUS_VIEW_REMOVE: 'view/remove',
  FOCUS_VIEW_SIDE: 'view/side',

  // Snapshots placed on a desktop as tiles
  SNAPSHOT_ADD: 'snapshot/add',
  SNAPSHOT_ENTER: 'snapshot/enter',
  SNAPSHOT_LEAVE: 'snapshot/leave',
  SNAPSHOT_RENAME: 'snapshot/rename',

  // Workspaces
  WORKSPACE_SWITCH: 'workspace/switch',
  WORKSPACE_SET_COUNT: 'workspace/setCount',

  // Launcher
  LAUNCHER_OPEN: 'launcher/open',
  LAUNCHER_CLOSE: 'launcher/close',
  LAUNCHER_TOGGLE: 'launcher/toggle',

  // Tiles
  TILE_SET_SIZE: 'tile/setSize',
  TILE_EDIT_MODE: 'tile/editMode',

  // Preferences
  PREFS_SET: 'prefs/set',

  // Badges
  BADGE_SET: 'badge/set',
  BADGE_CLEAR: 'badge/clear',
  BADGE_ANIMATE: 'badge/animate',
};

// ---------- Windows ----------

/**
 * @param {object} app - APPS entry
 * @param {object} init - initial app data
 * @param {object} [options]
 * @param {boolean} [options.keepLayers] for a window about to be floated: opening
 *   it as a tile first must not drop the floating windows behind the tiles.
 * @param {boolean} [options.keepLauncher] open behind the start screen, without
 *   leaving it or the workspace on screen.
 */
/*
 * Window ids are minted here, not in the reducer.
 *
 * uid() is the one piece of a window's identity that cannot be derived from
 * (state, action), and having the reducer call it made the same dispatch
 * produce a different state every time — untestable, and not a reducer. The
 * action carries the id; the reducer stays a pure function of its inputs.
 */
export const openWindow = (app, init = {}, { keepLayers = false, keepLauncher = false } = {}) => ({
  type: ActionTypes.WINDOW_OPEN, app, init, id: uid(),
  ...(keepLayers && { keepLayers }), ...(keepLauncher && { keepLauncher }),
});

export const closeWindow = (id) => ({ type: ActionTypes.WINDOW_CLOSE, id });
/**
 * Focusing a window brings it forward: a tile takes the tiles in front of the
 * floating windows. `keepLayers` moves only the focus, for a pointer passing
 * over or a tile's own controls.
 */
export const focusWindow = (id, { keepLayers = false } = {}) => ({
  type: ActionTypes.WINDOW_FOCUS, id, ...(keepLayers && { keepLayers }),
});

/** Bring the floating windows on this workspace back in front of the tiles. */
export const raiseFloating = () => ({ type: ActionTypes.WINDOW_RAISE_FLOATING });
export const minimizeWindow = (id) => ({ type: ActionTypes.WINDOW_MINIMIZE, id });
export const restoreWindow = (id) => ({ type: ActionTypes.WINDOW_RESTORE, id });

/** Unhide the most recently minimized window on the current workspace. */
export const restoreLastWindow = () => ({ type: ActionTypes.WINDOW_RESTORE_LAST });
export const maximizeWindow = (id) => ({ type: ActionTypes.WINDOW_MAXIMIZE, id });
export const unmaximizeWindow = (id) => ({ type: ActionTypes.WINDOW_UNMAXIMIZE, id });
export const toggleMaximizeWindow = (id) => ({ type: ActionTypes.WINDOW_TOGGLE_MAXIMIZE, id });

/** @param {string} snapType - one of SN.LEFT | RIGHT | TOP | BOTTOM | FULL */
export const snapWindow = (id, snapType) => ({ type: ActionTypes.WINDOW_SNAP, id, snapType });
export const snapWindowQuad = (id, quadIndex) => ({ type: ActionTypes.WINDOW_SNAP_QUAD, id, quadIndex });

/** Move the divider a tiled window shares. direction is left|right|up|down. */
export const resizeTile = (id, direction) => ({ type: ActionTypes.WINDOW_RESIZE_TILE, id, direction });

/** Focus the window in a direction. direction is left|right|up|down. */
export const focusDirection = (direction) => ({ type: ActionTypes.WINDOW_FOCUS_DIRECTION, direction });

/** Swap a tiled window with its neighbour in a direction. */
export const moveWindowDirection = (id, direction) => ({ type: ActionTypes.WINDOW_MOVE_DIRECTION, id, direction });

/**
 * Move a tiled window to one side of another tiled window, halving that slot.
 * side is left|right|top|bottom.
 */
export const dockWindow = (id, targetId, side) => ({ type: ActionTypes.WINDOW_DOCK, id, targetId, side });

/** Latch the keyboard into resize mode, where bare arrows size the focus. */
export const setResizeMode = (on) => ({ type: ActionTypes.RESIZE_MODE_SET, on });

/** Explicit bounds, used by snap zones and by resize. */
export const setWindowBounds = (id, bounds, { snapped = false } = {}) => ({
  type: ActionTypes.WINDOW_SET_BOUNDS, id, bounds, snapped,
});

/** Free-float a window to a point (drag drop outside any snap zone). */
export const moveWindowTo = (id, x, y) => ({ type: ActionTypes.WINDOW_MOVE_TO, id, x, y });

/** Bring a floating window wholly on screen, centred and in front. */
export const centerWindow = (id) => ({ type: ActionTypes.WINDOW_CENTER, id });

export const moveWindowToWorkspace = (id, workspace, { follow = true } = {}) => ({
  type: ActionTypes.WINDOW_MOVE_TO_WORKSPACE, id, workspace, follow,
});

/** Move a window between the tiling tree and free-floating placement. */
export const toggleFloating = (id) => ({ type: ActionTypes.WINDOW_TOGGLE_FLOATING, id });

/** Recompute every workspace's tiling — used when the viewport changes. */
export const retileAll = () => ({ type: ActionTypes.WINDOW_RETILE });

/** Grow (right/down) or shrink (left/up) a floating window by one step. */
export const resizeFloating = (id, direction) => ({ type: ActionTypes.WINDOW_RESIZE_FLOATING, id, direction });

// ---------- Stacks ----------

/*
 * A stack is one slot in the tiling tree holding several windows, one visible.
 * It lives on the BSP leaf: { type: 'leaf', id: <visible>, stack?: [ids] }.
 * bsp.ids/has see every member, bsp.swap moves whole slots, bsp.remove takes
 * out one member; bsp.buried lists the members that are not showing, which
 * hit tests must skip. focusWindow(id) brings a buried member to the top.
 */

/** Put the tiled window sourceId into targetId's slot, as the visible one. */
export const stackWindows = (sourceId, targetId) => ({
  type: ActionTypes.WINDOW_STACK, id: sourceId, targetId,
});

/** Give a stacked window a slot of its own beside the rest. */
export const unstackWindow = (id) => ({ type: ActionTypes.WINDOW_UNSTACK, id });

/** Show the next (step 1) or previous (-1) window of the stack that holds id. */
export const cycleStack = (id, step = 1) => ({ type: ActionTypes.WINDOW_STACK_CYCLE, id, step });

// ---------- Tiling layout ----------

/** Flip the split that directly owns a tiled window. */
export const toggleSplit = (id) => ({ type: ActionTypes.LAYOUT_TOGGLE_SPLIT, id });

/** Flip every split on the current workspace. */
export const rotateLayout = () => ({ type: ActionTypes.LAYOUT_ROTATE });

/** Give the panes on the current workspace a fair share each. */
export const equalizeLayout = () => ({ type: ActionTypes.LAYOUT_EQUALIZE });

/** Where the next window opens: 'v' beside, 'h' below, null to let the layout choose. */
export const setSplitPreference = (preference) => ({ type: ActionTypes.LAYOUT_SET_PREFERENCE, preference });

/** Move a divider. path is 'a'/'b' steps from the root to a split ('' = root). */
export const setSplitRatio = (workspace, path, ratio) => ({
  type: ActionTypes.LAYOUT_SET_RATIO, workspace, path, ratio,
});

// ---------- Focus view ----------

/** Turn the current workspace's focus view on or off. */
export const setFocusView = (on) => ({ type: ActionTypes.FOCUS_VIEW_SET, on });
export const toggleFocusView = () => ({ type: ActionTypes.FOCUS_VIEW_SET });

/**
 * Put a tile in the middle of the focus view, on one side of another there
 * (left|right|top|bottom), or in its place ('center'). Without a target and a
 * side, beside the one in use.
 */
export const placeInFocus = (id, targetId, side) => ({
  type: ActionTypes.FOCUS_VIEW_PLACE, id, targetId, side,
});

/** Send a middle tile back to the ring, at a seat or else the end. */
export const sendToFocusRing = (id, seat) => ({ type: ActionTypes.FOCUS_VIEW_REMOVE, id, seat });

/**
 * Put a small tile on a side of the focus view (top|right|bottom|left), at
 * `index` along it or else the end. `stepOnSide` moves it along the side it is
 * on; `arrangeRing` hands the whole ring back to the automatic arrangement.
 */
export const putOnSide = (id, side, index) => ({
  type: ActionTypes.FOCUS_VIEW_SIDE, id, side, index,
});
export const stepOnSide = (id, step) => ({ type: ActionTypes.FOCUS_VIEW_SIDE, id, step });
export const arrangeRing = () => ({ type: ActionTypes.FOCUS_VIEW_SIDE });
/** The whole ring along a row and a column, such as ['top', 'left']. */
export const arrangeSides = (preset) => ({ type: ActionTypes.FOCUS_VIEW_SIDE, preset });

// ---------- Snapshots (rooms.js) ----------

/**
 * Place a snapshot on a desktop as a tile: empty, or holding `contents`.
 *
 * The one action for putting a snapshot somewhere. To place a saved layout,
 * features/snapshots/snapshotCommands.js's placeSnapshot() loads its contents
 * and calls this.
 *
 * @param {object} app - SNAPSHOT_APP
 * @param {string} name
 * @param {object} [options]
 * @param {string} [options.origin] the saved layout it is a copy of
 * @param {number|string} [options.workspace] where, if not the desktop on screen
 * @param {string} [options.targetId] a tiled window there, to place it by
 * @param {'left'|'right'|'top'|'bottom'|'center'} [options.side] which side of
 *   the target, or 'center' to stack on it
 * @param {object} [options.contents] kernel/session.js's loadInside()
 */
export const addSnapshot = (app, name, { origin, workspace, targetId, side, contents } = {}) => ({
  type: ActionTypes.SNAPSHOT_ADD,
  app, name, origin, workspace, targetId, side, contents,
  id: uid(),
  room: contents?.room ?? `room-${uid()}`,
});
export const enterSnapshot = (id) => ({ type: ActionTypes.SNAPSHOT_ENTER, id });
/** Up one layer, or all the way up to `to`, a place above this one. */
export const leaveSnapshot = (to) => ({ type: ActionTypes.SNAPSHOT_LEAVE, to });
export const renameSnapshot = (id, name) => ({ type: ActionTypes.SNAPSHOT_RENAME, id, name });

// ---------- Workspaces ----------

export const switchWorkspace = (workspace) => ({ type: ActionTypes.WORKSPACE_SWITCH, workspace });
export const setWorkspaceCount = (count) => ({ type: ActionTypes.WORKSPACE_SET_COUNT, count });

// ---------- Launcher ----------

export const openLauncher = () => ({ type: ActionTypes.LAUNCHER_OPEN });
export const closeLauncher = () => ({ type: ActionTypes.LAUNCHER_CLOSE });
export const toggleLauncher = () => ({ type: ActionTypes.LAUNCHER_TOGGLE });

// ---------- Tiles ----------

export const setTileSize = (appId, size) => ({ type: ActionTypes.TILE_SET_SIZE, appId, size });
export const setTileEditMode = (enabled) => ({ type: ActionTypes.TILE_EDIT_MODE, enabled });

// ---------- Badges ----------

/** Set a desktop preference, e.g. focusFollowsMouse. */
export const setPref = (key, value) => ({ type: ActionTypes.PREFS_SET, key, value });

export const setBadge = (appId, count) => ({ type: ActionTypes.BADGE_SET, appId, count });
export const clearBadge = (appId) => ({ type: ActionTypes.BADGE_CLEAR, appId });
export const animateBadge = (appId) => ({ type: ActionTypes.BADGE_ANIMATE, appId });

/**
 * Tell the kernel how big the screen is and how wide the window gap is.
 *
 * The layout is computed from these, and the reducer must not measure them
 * itself: the shell owns the DOM, so the shell measures and dispatches.
 */
export const setEnv = ({ viewport, gap }) => ({ type: ActionTypes.ENV_SET, viewport, gap });
