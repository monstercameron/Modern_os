/**
 * Context Menu State Machine
 * 
 * Manages context menu visibility, positioning, and behavior based on context type.
 * Implements a finite state machine with states: IDLE, VISIBLE, HIDDEN
 * 
 * Usage:
 *   import { createContextMenuState, getMenuItems, transitionState } from './utils/contextMenuStateMachine';
 *   
 *   const state = createContextMenuState('window');
 *   const items = getMenuItems(state);
 *   const newState = transitionState(state, 'SHOW', { x: 100, y: 200 });
 */

import { debug, info } from './errorHandler.js';

// Context menu states
export const CONTEXT_MENU_STATES = {
  IDLE: 'IDLE',           // No menu visible
  VISIBLE: 'VISIBLE',     // Menu is being displayed
  HIDDEN: 'HIDDEN',       // Menu was just hidden (for animations)
};

// Context types
export const CONTEXT_TYPES = {
  DESKTOP: 'desktop',           // Right-click on desktop background
  TASKBAR: 'taskbar',           // Right-click on taskbar background
  TASKBAR_ITEM: 'taskbar-item', // Right-click on taskbar window button
  TILE: 'tile',                 // Right-click on a tile
  WINDOW: 'window',             // Right-click on window titlebar/chrome
  BROWSER: 'browser',           // Right-click on browser content area
  BROWSER_LINK: 'browser-link', // Right-click on a link in browser
};

// Menu item actions
export const MENU_ACTIONS = {
  // Desktop context
  REFRESH: 'refresh',
  NEW_FOLDER: 'newFolder',
  SETTINGS: 'settings',
  
  // Taskbar context
  CLOSE_ALL: 'closeAll',
  TILE_VIEW: 'tileView',
  CASCADE_WINDOWS: 'cascadeWindows',
  
  // Window context
  MINIMIZE: 'minimize',
  MAXIMIZE: 'maximize',
  RESTORE: 'restore',
  CLOSE: 'close',
  SNAP_LEFT: 'snapLeft',
  SNAP_RIGHT: 'snapRight',
  SNAP_TOP: 'snapTop',
  SNAP_BOTTOM: 'snapBottom',
  CENTER: 'centerOnScreen',
  MOVE: 'move',
  RESIZE: 'resize',
  ABOUT: 'about',
  
  // Taskbar item context
  ACTIVATE: 'activate',
  UNMINIMIZE: 'unminimize',
  
  // Tile context
  OPEN: 'open',
  FLOAT: 'float',
  PIN: 'pin',
  UNPIN: 'unpin',
  PROPERTIES: 'properties',
  UNINSTALL: 'uninstall',
  RESIZE_TILE: 'resizeTile',
  SET_TILE_SIZE: 'setTileSize',
  CONFIGURE_TILE: 'configureTile',
  CLEAR_BADGE: 'clearBadge',
  /** Something done to the app's windows; the item's `run` says what. */
  WINDOW: 'tileWindow',
  
  // Browser context
  BACK: 'back',
  FORWARD: 'forward',
  RELOAD: 'reload',
  VIEW_SOURCE: 'viewSource',
  INSPECT: 'inspect',
  PRINT: 'print',
  SAVE_PAGE: 'savePage',
  
  // Browser link context
  OPEN_LINK: 'openLink',
  OPEN_LINK_NEW_TAB: 'openLinkNewTab',
  COPY_LINK: 'copyLink',
};

const TILE_SIZE_PRESETS = [
  [1, 1, 'Small'],
  [2, 1, 'Wide'],
  [2, 2, 'Large'],
  [3, 2, 'Extra Wide'],
].map(([cols, rows, name]) => ({
  id: `size-${cols}x${rows}`,
  label: `${name} ${cols}×${rows}`,
  action: MENU_ACTIONS.SET_TILE_SIZE,
  icon: '▦',
  cols,
  rows,
}));

/** The way back for a window hung off the screen; the taskbar has it too. */
const CENTER_ITEM = {
  id: 'center', label: 'Center on screen', action: MENU_ACTIONS.CENTER, icon: '◎', condition: 'centerable',
};

/** Says what Float will do, by the app's window (see features/wm/floatApp). */
const FLOAT_LABELS = {
  none: 'Open Floating',
  tiled: 'Float Window',
  floating: 'Focus Floating Window',
};

/**
 * Define menu items for each context
 */
const CONTEXT_MENU_DEFINITIONS = {
  [CONTEXT_TYPES.DESKTOP]: [
    { id: 'refresh', label: 'Refresh', action: MENU_ACTIONS.REFRESH, icon: '🔄' },
    { id: 'separator-1', type: 'separator' },
    { id: 'newFolder', label: 'New Folder', action: MENU_ACTIONS.NEW_FOLDER, icon: '📁' },
    { id: 'separator-2', type: 'separator' },
    { id: 'settings', label: 'Settings', action: MENU_ACTIONS.SETTINGS, icon: '⚙️' },
  ],
  
  [CONTEXT_TYPES.TASKBAR]: [
    { id: 'closeAll', label: 'Close All Windows', action: MENU_ACTIONS.CLOSE_ALL, icon: '✕' },
    { id: 'separator-1', type: 'separator' },
    { id: 'tileView', label: 'Tile Windows Horizontally', action: MENU_ACTIONS.TILE_VIEW, icon: '⊞' },
    { id: 'cascade', label: 'Cascade Windows', action: MENU_ACTIONS.CASCADE_WINDOWS, icon: '↘️' },
    { id: 'separator-2', type: 'separator' },
    { id: 'settings', label: 'Taskbar Settings', action: MENU_ACTIONS.SETTINGS, icon: '⚙️' },
  ],
  
  [CONTEXT_TYPES.TASKBAR_ITEM]: [
    { id: 'minimize', label: 'Minimize', action: MENU_ACTIONS.MINIMIZE, icon: '−' },
    { id: 'maximize', label: 'Maximize', action: MENU_ACTIONS.MAXIMIZE, icon: '□' },
    CENTER_ITEM,
    { id: 'separator-1', type: 'separator' },
    { id: 'close', label: 'Close', action: MENU_ACTIONS.CLOSE, icon: '✕' },
  ],
  
  [CONTEXT_TYPES.WINDOW]: [
    { id: 'minimize', label: 'Minimize', action: MENU_ACTIONS.MINIMIZE, icon: '−', condition: 'notMinimized' },
    { id: 'maximize', label: 'Maximize', action: MENU_ACTIONS.MAXIMIZE, icon: '□', condition: 'notMaximized' },
    { id: 'restore', label: 'Restore', action: MENU_ACTIONS.RESTORE, icon: '🔻', condition: 'maximized' },
    { id: 'separator-1', type: 'separator' },
    { id: 'snapLeft', label: 'Snap Left', action: MENU_ACTIONS.SNAP_LEFT, icon: '◀' },
    { id: 'snapRight', label: 'Snap Right', action: MENU_ACTIONS.SNAP_RIGHT, icon: '▶' },
    { id: 'snapTop', label: 'Snap Top', action: MENU_ACTIONS.SNAP_TOP, icon: '▲' },
    { id: 'snapBottom', label: 'Snap Bottom', action: MENU_ACTIONS.SNAP_BOTTOM, icon: '▼' },
    CENTER_ITEM,
    { id: 'separator-2', type: 'separator' },
    { id: 'move', label: 'Move', action: MENU_ACTIONS.MOVE, icon: '✥', condition: 'notFullscreen' },
    { id: 'resize', label: 'Resize', action: MENU_ACTIONS.RESIZE, icon: '⤡', condition: 'notFullscreen' },
    { id: 'separator-3', type: 'separator' },
    { id: 'about', label: 'About', action: MENU_ACTIONS.ABOUT, icon: 'ℹ️' },
    { id: 'close', label: 'Close', action: MENU_ACTIONS.CLOSE, icon: '✕' },
  ],
  
  [CONTEXT_TYPES.TILE]: [
    { id: 'open', label: 'Open', action: MENU_ACTIONS.OPEN, icon: '▶' },
    { id: 'float', label: FLOAT_LABELS.none, action: MENU_ACTIONS.FLOAT, icon: '❐' },
    { id: 'separator-1', type: 'separator' },
    {
      id: 'resize-menu',
      label: 'Resize',
      icon: '⤡',
      submenu: [
        ...TILE_SIZE_PRESETS,
        { id: 'separator-resize', type: 'separator' },
        { id: 'resize', label: 'Enter Resize Mode', action: MENU_ACTIONS.RESIZE_TILE, icon: '⤡' },
      ],
    },
    // Filled from metadata.windowMenu (features/wm/tileWindows).
    { id: 'window-slot', slot: 'windowMenu' },
    { id: 'separator-2', type: 'separator' },
    { id: 'configure', label: 'Configure Tile', action: MENU_ACTIONS.CONFIGURE_TILE, icon: '✎' },
    { id: 'clearBadge', label: 'Clear Notifications', action: MENU_ACTIONS.CLEAR_BADGE, icon: '🔕', condition: 'hasBadge' },
  ],
  
  [CONTEXT_TYPES.BROWSER]: [
    { id: 'back', label: 'Back', action: MENU_ACTIONS.BACK, icon: '◀' },
    { id: 'forward', label: 'Forward', action: MENU_ACTIONS.FORWARD, icon: '▶' },
    { id: 'reload', label: 'Reload', action: MENU_ACTIONS.RELOAD, icon: '🔄' },
    { id: 'separator-1', type: 'separator' },
    { id: 'viewSource', label: 'View Page Source', action: MENU_ACTIONS.VIEW_SOURCE, icon: '📄' },
    { id: 'inspect', label: 'Inspect', action: MENU_ACTIONS.INSPECT, icon: '🔍' },
    { id: 'separator-2', type: 'separator' },
    { id: 'print', label: 'Print', action: MENU_ACTIONS.PRINT, icon: '🖨️' },
    { id: 'savePage', label: 'Save Page', action: MENU_ACTIONS.SAVE_PAGE, icon: '💾' },
  ],
  
  [CONTEXT_TYPES.BROWSER_LINK]: [
    { id: 'openLink', label: 'Open Link', action: MENU_ACTIONS.OPEN_LINK, icon: '▶' },
    { id: 'openLinkNewTab', label: 'Open in New Tab', action: MENU_ACTIONS.OPEN_LINK_NEW_TAB, icon: '📑' },
    { id: 'separator-1', type: 'separator' },
    { id: 'copyLink', label: 'Copy Link', action: MENU_ACTIONS.COPY_LINK, icon: '📋' },
  ],
};

/**
 * Create initial context menu state
 * @param {string} contextType - One of CONTEXT_TYPES
 * @param {Object} metadata - Additional metadata (windowId, appId, etc)
 * @returns {Object} Initial state object
 */
export function createContextMenuState(contextType, metadata = {}) {
  if (!Object.values(CONTEXT_TYPES).includes(contextType)) {
    console.warn(`Unknown context type: ${contextType}`);
  }
  
  return {
    state: CONTEXT_MENU_STATES.IDLE,
    contextType,
    x: 0,
    y: 0,
    metadata,
    selectedItemIndex: -1,
    timestamp: null,
  };
}

/**
 * Get menu items for a given context state
 * Filters items based on conditions if provided
 * 
 * @param {Object} contextState - Current context state
 * @returns {Array} Array of menu items
 */
export function getMenuItems(contextState) {
  const definitions = CONTEXT_MENU_DEFINITIONS[contextState.contextType] || [];
  
  return resolveItems(definitions, contextState.metadata);
}

/** Apply the metadata to a list of items, and to their submenus. */
function resolveItems(definitions, metadata) {
  const { size, floatState, floatTarget } = metadata;
  const filled = definitions.flatMap(item => (item.slot ? metadata[item.slot] ?? [] : [item]));
  const marked = filled.map(item => {
    if (item.submenu) return { ...item, submenu: resolveItems(item.submenu, metadata) };
    if (item.action === MENU_ACTIONS.FLOAT) {
      // With several windows, the number says which one.
      const label = FLOAT_LABELS[floatState] ?? item.label;
      return { ...item, label: floatTarget ? `${label} ${floatTarget}` : label };
    }
    // Mark the preset matching the tile's current size.
    if (item.action === MENU_ACTIONS.SET_TILE_SIZE && size !== undefined) {
      return { ...item, checked: item.cols === Number(/col-span-(\d+)/.exec(size)?.[1] || 1)
        && item.rows === Number(/row-span-(\d+)/.exec(size)?.[1] || 1) };
    }
    return item;
  });

  return marked.filter(item => {
    // If no condition, include the item
    if (!item.condition) return true;
    
    // Check conditions based on metadata
    const { condition } = item;
    const { isMinimized, isMaximized, isFullscreen } = metadata;
    
    switch (condition) {
      case 'notMinimized':
        return !isMinimized;
      case 'minimized':
        return isMinimized;
      case 'notMaximized':
        return !isMaximized;
      case 'maximized':
        return isMaximized;
      case 'hasBadge':
        return metadata.badge > 0;
      case 'notFullscreen':
        return !isFullscreen;
      // Tiles are the layout's to place, and a maximized window fills the screen.
      case 'centerable':
        return !!metadata.isFloating && !isMaximized;
      default:
        return true;
    }
  });
}

/**
 * Transition state based on action
 * 
 * @param {Object} currentState - Current context state
 * @param {string} action - Transition action (SHOW, HIDE, CLOSE, SELECT)
 * @param {Object} data - Data for the transition (e.g., { x, y })
 * @returns {Object} New state
 */
export function transitionState(currentState, action, data = {}) {
  const newState = { ...currentState };
  
  switch (action) {
    case 'SHOW':
      newState.state = CONTEXT_MENU_STATES.VISIBLE;
      newState.x = data.x ?? currentState.x;
      newState.y = data.y ?? currentState.y;
      newState.selectedItemIndex = -1;
      newState.timestamp = Date.now();
      debug(`Context menu SHOW at (${newState.x}, ${newState.y})`, 'ContextMenuSM');
      break;
      
    case 'HIDE':
      newState.state = CONTEXT_MENU_STATES.HIDDEN;
      newState.selectedItemIndex = -1;
      debug(`Context menu HIDE`, 'ContextMenuSM');
      break;
      
    case 'CLOSE':
      newState.state = CONTEXT_MENU_STATES.IDLE;
      newState.selectedItemIndex = -1;
      debug(`Context menu CLOSE`, 'ContextMenuSM');
      break;
      
    case 'SELECT':
      newState.selectedItemIndex = data.index ?? -1;
      debug(`Context menu SELECT item index ${newState.selectedItemIndex}`, 'ContextMenuSM');
      break;
      
    case 'SELECT_NEXT':
      const items = getMenuItems(currentState);
      const nonSeparatorItems = items.filter(item => item.type !== 'separator');
      if (nonSeparatorItems.length > 0) {
        const currentIdx = currentState.selectedItemIndex;
        const nextIdx = currentIdx + 1;
        newState.selectedItemIndex = nextIdx < nonSeparatorItems.length ? nextIdx : 0;
      }
      debug(`Context menu SELECT_NEXT, now at ${newState.selectedItemIndex}`, 'ContextMenuSM');
      break;
      
    case 'SELECT_PREV':
      const itemsPrev = getMenuItems(currentState);
      const nonSeparatorItemsPrev = itemsPrev.filter(item => item.type !== 'separator');
      if (nonSeparatorItemsPrev.length > 0) {
        const currentIdxPrev = currentState.selectedItemIndex;
        const prevIdx = currentIdxPrev - 1;
        newState.selectedItemIndex = prevIdx >= 0 ? prevIdx : nonSeparatorItemsPrev.length - 1;
      }
      debug(`Context menu SELECT_PREV, now at ${newState.selectedItemIndex}`, 'ContextMenuSM');
      break;
      
    case 'UPDATE_METADATA':
      newState.metadata = { ...currentState.metadata, ...data };
      debug(`Context menu UPDATE_METADATA:`, 'ContextMenuSM', newState.metadata);
      break;
      
    default:
      console.warn(`Unknown transition action: ${action}`);
  }
  
  return newState;
}

/**
 * Get the currently selected menu item
 * 
 * @param {Object} contextState - Current context state
 * @returns {Object|null} Selected item or null
 */
export function getSelectedItem(contextState) {
  const items = getMenuItems(contextState);
  if (contextState.selectedItemIndex >= 0 && contextState.selectedItemIndex < items.length) {
    return items[contextState.selectedItemIndex];
  }
  return null;
}

/**
 * Check if menu is visible
 * 
 * @param {Object} contextState - Current context state
 * @returns {boolean}
 */
export function isMenuVisible(contextState) {
  return contextState.state === CONTEXT_MENU_STATES.VISIBLE;
}

/**
 * Get position constraints to keep menu on screen
 * 
 * @param {number} x - Raw X position
 * @param {number} y - Raw Y position
 * @param {number} width - Menu width
 * @param {number} height - Menu height
 * @returns {Object} Adjusted { x, y } position
 */
export function constrainPosition(x, y, width = 240, height = 300) {
  const padding = 8;
  const screenWidth = window.innerWidth;
  const screenHeight = window.innerHeight;
  
  let adjustedX = x;
  let adjustedY = y;
  
  // Check right edge
  if (x + width + padding > screenWidth) {
    adjustedX = screenWidth - width - padding;
  }
  
  // Check left edge
  if (adjustedX < padding) {
    adjustedX = padding;
  }
  
  // Check bottom edge
  if (y + height + padding > screenHeight) {
    adjustedY = screenHeight - height - padding;
  }
  
  // Check top edge
  if (adjustedY < padding) {
    adjustedY = padding;
  }
  
  return { x: adjustedX, y: adjustedY };
}

/**
 * Export default
 */
export default {
  CONTEXT_MENU_STATES,
  CONTEXT_TYPES,
  MENU_ACTIONS,
  createContextMenuState,
  getMenuItems,
  transitionState,
  getSelectedItem,
  isMenuVisible,
  constrainPosition,
};
