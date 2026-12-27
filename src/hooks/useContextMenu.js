import { useState, useCallback, useEffect, useId } from 'react';
import {
  createContextMenuState,
  transitionState,
  CONTEXT_MENU_STATES,
  CONTEXT_TYPES,
} from '../utils/contextMenuStateMachine.js';
import eventBus, { TOPICS } from '../utils/eventBus.js';
import { info, debug } from '../utils/errorHandler.js';

/**
 * Custom hook for managing context menu state and interactions
 * 
 * Usage:
 *   const {
 *     contextMenuState,
 *     handleContextMenu,
 *     handleCloseMenu,
 *     handleSelectItem,
 *   } = useContextMenu(CONTEXT_TYPES.WINDOW, { windowId: 'w1' });
 */
export function useContextMenu(contextType = CONTEXT_TYPES.DESKTOP, initialMetadata = {}) {
  const [contextMenuState, setContextMenuState] = useState(() =>
    createContextMenuState(contextType, initialMetadata)
  );
  // Tells this menu's own "opened" announcement from everyone else's.
  const menuId = useId();

  /**
   * Handle right-click events to open context menu
   * @param {MouseEvent} event - Right-click event
   * @param {Object} metadata - Additional metadata for the context
   */
  const handleContextMenu = useCallback((event, metadata = {}) => {
    event.preventDefault();
    event.stopPropagation();

    const { clientX: x, clientY: y } = event;
    // Published outside the state updater: subscribers set their own state.
    eventBus.publish(TOPICS.CONTEXT_MENU_OPEN, { menuId, contextType, x, y, metadata });
    info(`Context menu opened (${contextType}) at (${x}, ${y})`, 'useContextMenu');

    setContextMenuState((prevState) => ({
      ...transitionState(prevState, 'SHOW', { x, y }),
      metadata: { ...prevState.metadata, ...metadata },
    }));
  }, [contextType, menuId]);

  /**
   * Close the context menu
   */
  const handleCloseMenu = useCallback(() => {
    setContextMenuState((prevState) => transitionState(prevState, 'CLOSE'));
    eventBus.publish(TOPICS.CONTEXT_MENU_CLOSE, { contextType });
    debug(`Context menu closed (${contextType})`, 'useContextMenu');
  }, [contextType]);

  /**
   * Handle menu item selection
   * @param {Object} item - Menu item object with action
   */
  const handleSelectItem = useCallback((item) => {
    if (item.type === 'separator') return;

    info(`Context menu item selected: ${item.label} (${item.action})`, 'useContextMenu');
    eventBus.publish(TOPICS.CONTEXT_MENU_ACTION, {
      action: item.action,
      contextType,
      metadata: contextMenuState.metadata,
      itemId: item.id,
    });
    setContextMenuState((prevState) => transitionState(prevState, 'CLOSE'));
  }, [contextType, contextMenuState.metadata]);

  /**
   * Navigate to next item (arrow down)
   */
  const selectNextItem = useCallback(() => {
    setContextMenuState((prevState) => transitionState(prevState, 'SELECT_NEXT'));
  }, []);

  /**
   * Navigate to previous item (arrow up)
   */
  const selectPreviousItem = useCallback(() => {
    setContextMenuState((prevState) => transitionState(prevState, 'SELECT_PREV'));
  }, []);

  /**
   * Update context metadata without changing visibility
   */
  const updateMetadata = useCallback((newMetadata) => {
    setContextMenuState((prevState) => transitionState(prevState, 'UPDATE_METADATA', newMetadata));
  }, []);

  // Only one menu at a time: close when any other one opens.
  useEffect(() => eventBus.subscribe(TOPICS.CONTEXT_MENU_OPEN, (event) => {
    if (event.menuId === menuId) return;
    setContextMenuState((prevState) => (
      prevState.state === CONTEXT_MENU_STATES.VISIBLE
        ? transitionState(prevState, 'CLOSE')
        : prevState
    ));
  }), [menuId]);

  return {
    // State
    contextMenuState,
    isMenuVisible: contextMenuState.state === CONTEXT_MENU_STATES.VISIBLE,

    // Actions
    handleContextMenu,
    handleCloseMenu,
    handleSelectItem,
    selectNextItem,
    selectPreviousItem,
    updateMetadata,
  };
}

export default useContextMenu;
