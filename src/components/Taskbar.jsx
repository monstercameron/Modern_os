import React, { useState, useRef, memo, useCallback, useEffect } from 'react';
import { motion } from 'framer-motion';
import { 
  Wifi, 
  Battery, 
  Volume2, 
  ChevronDown, 
  Minimize2, 
  Maximize2, 
  X,
  LayoutGrid,
  Palette,
  Bot,
  WifiOff,
  Bluetooth,
  BellOff
} from 'lucide-react';
import { closeAgentOverlay, toggleAgentOverlay, useAgentOverlayOpen } from '../features/agent/overlayStore.js';
import { TB, SN, clampX } from '../utils/constants.js';
import { WorkspaceSwitcher } from '../features/workspaces/WorkspaceSwitcher.jsx';
import { NotificationCenter } from './NotificationCenter.jsx';
import { ContextMenu } from './ContextMenu.jsx';
import { WindowControlButton, WindowControlGroup, WindowHeaderBar } from './WindowControls.jsx';
import { ThemePopover } from './ThemePopover.jsx';
import { useSettings } from '../hooks/useSettings.jsx';
import { useWindowState } from '../hooks/useWindowState.js';
import { useContextMenu } from '../hooks/useContextMenu.js';
import { CONTEXT_TYPES, MENU_ACTIONS } from '../utils/contextMenuStateMachine.js';
import eventBus, { TOPICS } from '../utils/eventBus.js';
import { focusablesIn } from '../utils/focus.js';
import { store, useKernel, dispatch, actions, select } from '../kernel/index.js';
import { arrangeWindows } from '../features/wm/arrange.js';
import { FocusViewButton } from '../features/wm/FocusViewButton.jsx';
import { SaveLayoutButton } from '../features/layouts/SaveLayoutButton.jsx';
import { askSave, hasSomethingToSave } from '../features/layouts/layoutCommands.js';
import { LayerTrail } from '../features/snapshots/LayerTrail.jsx';
import { askAdd, layerMenu } from '../features/snapshots/snapshotCommands.js';
import { WindowStrip, AppGlyph } from './WindowStrip.jsx';

// Fixed: showQuickSettings error - using showNotificationCenter instead
// Refactored: Now uses event bus for window control communication

/**
 * Taskbar preview popup (shows window preview on hover)
 * Uses state machine for clean window state reasoning
 */
const TaskbarPreview = memo(function TaskbarPreview({ win, activeId, cx, onClose, onMinimize, onMinMax, onActivate, onCloseWindow, onMouseEnter, onMouseLeave }) {
  const W = 280;
  const top = TB + 1;
  const left = clampX(cx - W / 2, W);
  
  // Use state machine to understand current window state
  const windowState = useWindowState(win);

  return (
    <div 
      className="absolute z-[1600]" 
      style={{ left, top }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <motion.div 
        initial={{ opacity: 0, y: -4 }} 
        animate={{ opacity: 1, y: 0 }} 
        exit={{ opacity: 0, y: -4 }}
        transition={{ type: 'spring', stiffness: 400, damping: 30, mass: 0.8 }}
        className="mt-0.5 border w-[280px] overflow-hidden"
        style={{
          backgroundColor: 'var(--theme-surface-elevated)',
          borderColor: 'var(--theme-chrome-border)',
          borderRadius: 'var(--theme-radius)',
          boxShadow: 'var(--theme-shadow)',
        }}
      >
        <WindowHeaderBar
          as="div"
          title={win.t}
          actions={(
            <WindowControlGroup>
              {/* Minimize/Restore button - uses state machine logic */}
              <WindowControlButton
                label={windowState.isMinimized ? "Restore" : win.id === activeId && !win.behindTiles ? "Minimize" : "Activate"}
                size="sm"
                onClick={() => {
                  if (windowState.isMinimized) {
                    onActivate();
                  } else if (win.id === activeId && !win.behindTiles) {
                    onMinimize();
                  } else {
                    onActivate();
                  }
                  onClose();
                }}
              >
                <ChevronDown size={14}/>
              </WindowControlButton>
              {/* Maximize/Restore button - uses state machine logic */}
              <WindowControlButton
                label={windowState.isMaximized ? "Restore / Snap" : "Maximize / Snap"}
                size="sm"
                onClick={() => { onMinMax(); onClose(); }}
              >
                {windowState.isMaximized ? <Minimize2 size={14}/> : <Maximize2 size={14}/>}
              </WindowControlButton>
              <WindowControlButton
                label="Close"
                variant="danger"
                size="sm"
                onClick={() => { onCloseWindow(); onClose(); }}
              >
                <X size={14}/>
              </WindowControlButton>
            </WindowControlGroup>
          )}
        >
          {/* State indicator */}
          <div className="text-xs" style={{ color: 'var(--theme-text-muted)' }} title={windowState.stateDescription}>
            {windowState.stateDescription.slice(0, 3)}
          </div>
        </WindowHeaderBar>
        <div 
          className="relative cursor-pointer" 
          onClick={() => { onActivate(); onClose(); }}
        >
          <div className="h-[150px] grid place-items-center" style={{ backgroundColor: 'var(--theme-background)', color: 'var(--theme-text-muted)' }}>
            <div className="text-xs text-center px-3">
              <AppGlyph appId={win.appId} title={win.t} size={14} />
              <span className="sr-only">{win.t}</span>
              <div className="mt-2">{win.m ? 'Hidden — click to restore' : win.behindTiles ? 'Behind the tiles — click to bring it forward' : 'Click to switch to it'}</div>
            </div>
          </div>
          <div className="absolute inset-0 pointer-events-none border-2" style={{ borderColor: 'var(--theme-control-bg)' }}></div>
        </div>
      </motion.div>
    </div>
  );
});

/**
 * Top taskbar with window buttons, system tray, and clock
 * Now decoupled from App.jsx - uses event bus for window control
 */
export const Taskbar = memo(function Taskbar({ windows, activeId, clock }) {
  const [preview, setPreview] = useState({ id: null, cx: 0 });
  const [showNotificationCenter, setShowNotificationCenter] = useState(false);
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [hoveredIcon, setHoveredIcon] = useState(null);
  const previewTimer = useRef(null);
  const { settings } = useSettings();
  const launcherOpen = useKernel(select.isLauncherOpen);
  const workspace = useKernel(select.currentWorkspace);
  const agentOpen = useAgentOverlayOpen();

  // A window chord pressed over a popover moves the keyboard to another
  // window; the popover goes with it rather than being left behind.
  const seen = useRef({ activeId, workspace });
  useEffect(() => {
    if (seen.current.activeId === activeId && seen.current.workspace === workspace) return;
    seen.current = { activeId, workspace };
    setShowNotificationCenter(false);
    setShowThemePicker(false);
  }, [activeId, workspace]);

  // Hover cards can be dismissed without moving the pointer.
  useEffect(() => {
    if (!preview.id && !hoveredIcon) return undefined;
    const dismiss = (e) => {
      if (e.key !== 'Escape') return;
      setPreview({ id: null, cx: 0 });
      setHoveredIcon(null);
    };
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [preview.id, hoveredIcon]);

  // Arrows step along the bar, as they would along a toolbar. Tab still works.
  const onBarKeyDown = useCallback((e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    // The window list's scroll arrows are for pointers; step over them.
    const items = focusablesIn(e.currentTarget).filter((el) => !el.hasAttribute('data-strip-scroll'));
    const at = items.indexOf(document.activeElement);
    if (at < 0) return;
    e.preventDefault();
    const to = e.key === 'Home' ? 0
      : e.key === 'End' ? items.length - 1
        : (at + (e.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length;
    items[to].focus();
  }, []);

  // Context menu for taskbar
  const {
    contextMenuState: taskbarContextMenu,
    handleContextMenu: handleTaskbarContextMenu,
    handleCloseMenu: closeTaskbarMenu,
    handleSelectItem: handleTaskbarMenuSelect,
  } = useContextMenu(CONTEXT_TYPES.TASKBAR);

  // Context menu for taskbar items
  const {
    contextMenuState: taskbarItemContextMenu,
    handleContextMenu: handleTaskbarItemContextMenu,
    handleCloseMenu: closeTaskbarItemMenu,
    handleSelectItem: handleTaskbarItemMenuSelect,
  } = useContextMenu(CONTEXT_TYPES.TASKBAR_ITEM);

  // Handle taskbar context menu actions
  const handleTaskbarAction = useCallback((item) => {
    switch (item.action) {
      case MENU_ACTIONS.CLOSE_ALL:
        // Close all windows
        windows.forEach(w => {
          eventBus.publish(TOPICS.TASKBAR_WINDOW_ACTION, { winId: w.id, action: 'close' });
        });
        break;
      case MENU_ACTIONS.SETTINGS:
        // Open settings app
        eventBus.publish(TOPICS.APP_LAUNCH, { appId: 'settings' });
        break;
      case MENU_ACTIONS.TILE_VIEW:
        arrangeWindows('columns');
        break;
      case MENU_ACTIONS.CASCADE_WINDOWS:
        arrangeWindows('cascade');
        break;
      case MENU_ACTIONS.SAVE_LAYOUT:
        askSave();
        break;
      case MENU_ACTIONS.ADD_SNAPSHOT:
        askAdd();
        break;
      default:
        break;
    }
  }, [windows]);

  // Handle taskbar item context menu actions
  const handleTaskbarItemAction = useCallback((item) => {
    const metadata = taskbarItemContextMenu.metadata;
    switch (item.action) {
      case MENU_ACTIONS.MINIMIZE:
        eventBus.publish(TOPICS.TASKBAR_WINDOW_ACTION, { winId: metadata.winId, action: 'min' });
        break;
      case MENU_ACTIONS.MAXIMIZE:
        // Unminimize first if minimized
        if (metadata.isMinimized) {
          eventBus.publish(TOPICS.TASKBAR_WINDOW_ACTION, { winId: metadata.winId, action: 'unmin' });
        }
        eventBus.publish(TOPICS.TASKBAR_WINDOW_ACTION, { winId: metadata.winId, action: 'max' });
        break;
      case MENU_ACTIONS.CENTER:
        eventBus.publish(TOPICS.TASKBAR_WINDOW_ACTION, { winId: metadata.winId, action: 'center' });
        break;
      case MENU_ACTIONS.CLOSE:
        eventBus.publish(TOPICS.TASKBAR_WINDOW_ACTION, { winId: metadata.winId, action: 'close' });
        break;
      case MENU_ACTIONS.SAVE_LAYOUT:
        askSave();
        break;
      case MENU_ACTIONS.MOVE_LAYER:
        item.run?.();
        break;
      default:
        break;
    }
  }, [taskbarItemContextMenu.metadata]);

  // Handle window button clicks via event bus
  const handleWindowClick = useCallback((winId, isMinimized, isActive) => {
    if (showNotificationCenter) {
      setShowNotificationCenter(false);
    }
    setShowThemePicker(false);
    closeAgentOverlay({ restoreFocus: false });
    eventBus.publish(TOPICS.TASKBAR_WINDOW_CLICK, { winId, isMinimized, isActive });
  }, [showNotificationCenter]);

  // Handle window actions via event bus
  const handleWindowAction = useCallback((winId, action) => {
    eventBus.publish(TOPICS.TASKBAR_WINDOW_ACTION, { winId, action });
  }, []);

  const handleMouseEnter = useCallback((e, winId) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (previewTimer.current) {
      clearTimeout(previewTimer.current);
      previewTimer.current = null;
    }
    setPreview({ id: winId, cx: r.left + r.width / 2 });
  }, []);

  const handleTaskbarItemContextMenuWithMetadata = useCallback((e, winId) => {
    e.preventDefault();
    e.stopPropagation();
    
    // Find the window to get its state
    const win = windows.find(w => w.id === winId);
    
    // Call the context menu handler with metadata
    handleTaskbarItemContextMenu(e, {
      winId,
      name: win?.t,
      isMinimized: win?.m || false,
      isMaximized: win?.sn === SN.FULL || false,
      isFloating: !!win?.floating,
      canSaveLayout: hasSomethingToSave(store.getState()),
      layerMenu: layerMenu(store.getState(), winId),
    });
  }, [windows, handleTaskbarItemContextMenu]);

  const handleMouseLeave = useCallback(() => {
    if (previewTimer.current) clearTimeout(previewTimer.current);
    previewTimer.current = setTimeout(() => setPreview({ id: null, cx: 0 }), 250);
  }, []);

  const handlePreviewMouseEnter = useCallback(() => {
    if (previewTimer.current) {
      clearTimeout(previewTimer.current);
      previewTimer.current = null;
    }
    setPreview(p => ({ ...p }));
  }, []);

  const handlePreviewMouseLeave = useCallback(() => {
    if (previewTimer.current) clearTimeout(previewTimer.current);
    previewTimer.current = setTimeout(() => setPreview({ id: null, cx: 0 }), 200);
  }, []);

  // A preview belongs over its button, which scrolling takes away.
  const closePreview = useCallback(() => {
    clearTimeout(previewTimer.current);
    setPreview(p => (p.id ? { id: null, cx: 0 } : p));
  }, []);

  const previewWin = windows.find(w => w.id === preview.id);

  const handleSystemTrayClick = useCallback(() => {
    setShowThemePicker(false);
    closeAgentOverlay({ restoreFocus: false });
    setShowNotificationCenter(prev => !prev);
  }, []);

  const handleThemeClick = useCallback(() => {
    setShowNotificationCenter(false);
    closeAgentOverlay({ restoreFocus: false });
    setShowThemePicker(prev => !prev);
  }, []);

  const handleAgentClick = useCallback(() => {
    setShowNotificationCenter(false);
    setShowThemePicker(false);
    setPreview({ id: null, cx: 0 });
    toggleAgentOverlay();
  }, []);

  const handleCloseThemePicker = useCallback(() => setShowThemePicker(false), []);

  const handleCloseNotificationCenter = useCallback(() => {
    setShowNotificationCenter(false);
  }, []);

  const getPopoverContent = (icon) => {
    switch (icon) {
      case 'wifi':
        return settings.system.wifi ? `Connected to ${settings.system.network ?? 'Home Wi-Fi'}` : 'Wi-Fi Off';
      case 'volume':
        return `Volume: ${settings.system.volume}% · ${settings.system.output ?? 'Speakers'}`;
      case 'battery':
        return '87% - About 4 hours remaining';
      default:
        return '';
    }
  };

  return (
    <>
      {/* Taskbar */}
      {/* The two ends keep their size; the window list takes what is between. */}
      <nav
        aria-label="Taskbar"
        data-taskbar
        className="absolute top-0 left-0 right-0 z-[1500] h-10 px-3 max-sm:px-1 flex items-center gap-2 max-sm:gap-1 border-b" 
        style={{ backgroundColor: 'var(--theme-chrome-bg)', borderColor: 'var(--theme-chrome-border)', color: 'var(--theme-text)' }}
        onContextMenu={(e) => handleTaskbarContextMenu(e, { canSaveLayout: hasSomethingToSave(store.getState()) })}
        onKeyDown={onBarKeyDown}
      >
        <div className="flex shrink-0 items-center gap-1 ml-2 max-sm:ml-0 max-sm:gap-0.5" data-taskbar-start>
          <button
            type="button"
            onClick={() => {
              closeAgentOverlay({ restoreFocus: false });
              dispatch(actions.toggleLauncher());
            }}
            aria-label="Start"
            aria-pressed={launcherOpen}
            data-start-button
            title={launcherOpen ? 'Close the start screen' : 'Open the start screen'}
            className="w-6 h-6 shrink-0 mr-1 max-sm:mr-0 grid place-items-center border cursor-pointer transition-colors"
            style={{
              color: launcherOpen ? 'var(--theme-accent-text)' : 'var(--theme-text)',
              backgroundColor: launcherOpen ? 'var(--theme-accent)' : 'transparent',
              borderColor: launcherOpen ? 'var(--theme-accent)' : 'var(--theme-border)',
              borderRadius: 'var(--theme-radius-sm)',
            }}
          >
            <LayoutGrid size={14} />
          </button>
          <WorkspaceSwitcher />
          <LayerTrail />
          <FocusViewButton available={windows.some((w) => !w.floating && !w.m)} />
          <SaveLayoutButton />
          {/* The hidden-windows chip sits here in the focus view (HiddenWindows.jsx). */}
          <span className="contents" data-hidden-slot />
        </div>

        <WindowStrip
          windows={windows}
          activeId={activeId}
          showLabels={settings.layout.showLabels}
          onPress={handleWindowClick}
          onContextMenu={handleTaskbarItemContextMenuWithMetadata}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          onScrolled={closePreview}
        />

        <div className="flex shrink-0 items-center gap-2 max-sm:gap-0.5" data-taskbar-end>
        <WindowControlButton
          label="Agent overlay"
          data-agent-toggle
          aria-haspopup="dialog"
          aria-expanded={agentOpen}
          // Not taking focus on press is what lets closing hand it back to
          // wherever the user was typing.
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleAgentClick}
          className="max-sm:w-6 max-sm:h-6"
        >
          <Bot size={16}/>
        </WindowControlButton>

        <WindowControlButton
          label="Theme and accent"
          aria-haspopup="dialog"
          aria-expanded={showThemePicker}
          onClick={handleThemeClick}
          className="relative max-sm:w-6 max-sm:h-6"
        >
          <Palette size={16}/>
          <span
            aria-hidden="true"
            data-accent-indicator
            className="absolute bottom-0.5 right-0.5 w-2 h-2 rounded-full"
            style={{ backgroundColor: 'var(--theme-accent)' }}
          />
        </WindowControlButton>

        {/* System tray - now clickable */}
        <button
          type="button"
          onClick={handleSystemTrayClick}
          className="wc-btn flex items-center gap-3 px-2 py-1 max-sm:gap-0 max-sm:px-1 cursor-pointer"
          title="Quick Settings"
          aria-haspopup="dialog"
          aria-expanded={showNotificationCenter}
          aria-label={`Quick settings and notifications: Wi-Fi ${settings.system.wifi ? 'on' : 'off'}, volume ${settings.system.volume}%${settings.system.bluetooth ? ', Bluetooth on' : ''}${settings.notifications.doNotDisturb ? ', do not disturb' : ''}, battery 87%, ${clock}`}
        >
          <div 
            className="relative max-sm:hidden"
            onMouseEnter={() => setHoveredIcon('wifi')}
            onMouseLeave={() => setHoveredIcon(null)}
          >
            {settings.system.wifi ? <Wifi size={18}/> : <WifiOff size={18} className="opacity-60" data-tray="wifi-off"/>}
          </div>
          {settings.system.bluetooth && <Bluetooth size={16} className="max-sm:hidden" data-tray="bluetooth"/>}
          {settings.notifications.doNotDisturb && <BellOff size={16} className="max-sm:hidden" data-tray="dnd"/>}
          <div 
            className="relative max-sm:hidden"
            onMouseEnter={() => setHoveredIcon('volume')}
            onMouseLeave={() => setHoveredIcon(null)}
          >
            <Volume2 size={18} className={settings.system.volume === 0 ? 'opacity-40' : ''}/>
          </div>
          <div 
            className="relative max-sm:hidden"
            onMouseEnter={() => setHoveredIcon('battery')}
            onMouseLeave={() => setHoveredIcon(null)}
          >
            <Battery size={18}/>
          </div>
          <div className="text-sm max-sm:text-xs tabular-nums whitespace-nowrap" style={{ color: 'var(--theme-text)' }}>{clock}</div>
        </button>
        </div>
      </nav>

      {showThemePicker && <ThemePopover onClose={handleCloseThemePicker} />}

      {/* Taskbar preview popup */}
      {previewWin && (
        <TaskbarPreview
          win={previewWin}
          activeId={activeId}
          cx={preview.cx}
          onClose={() => setPreview({ id: null, cx: 0 })}
          onMinimize={() => {
            handleWindowAction(previewWin.id, 'min');
          }}
          onMinMax={() => {
            if (previewWin.m) {
              // Window is minimized - unminimize first, then maximize
              handleWindowAction(previewWin.id, 'unmin');
              // Schedule the maximize action after a short delay to allow unmin to process
              setTimeout(() => {
                handleWindowAction(previewWin.id, 'max');
              }, 0);
            } else {
              // Window is not minimized - toggle between max and unmax
              handleWindowAction(previewWin.id, previewWin.sn === SN.FULL ? 'unmax' : 'max');
            }
          }}
          onActivate={() => {
            if (previewWin.m) {
              handleWindowAction(previewWin.id, 'unmin');
            } else {
              handleWindowAction(previewWin.id, 'activate');
            }
          }}
          onCloseWindow={() => handleWindowAction(previewWin.id, 'close')}
          onMouseEnter={handlePreviewMouseEnter}
          onMouseLeave={handlePreviewMouseLeave}
        />
      )}

      {/* Notification Center overlay */}
      <NotificationCenter 
        isOpen={showNotificationCenter} 
        onClose={handleCloseNotificationCenter} 
      />

      {/* Taskbar Context Menu */}
      <ContextMenu
        contextMenuState={taskbarContextMenu}
        onClose={closeTaskbarMenu}
        onSelectItem={(item) => {
          handleTaskbarMenuSelect(item);
          handleTaskbarAction(item);
        }}
      />

      {/* Taskbar Item Context Menu */}
      <ContextMenu
        contextMenuState={taskbarItemContextMenu}
        onClose={closeTaskbarItemMenu}
        onSelectItem={(item) => {
          handleTaskbarItemMenuSelect(item);
          handleTaskbarItemAction(item);
        }}
      />

      {/* Icon hover popover */}
      {hoveredIcon && (
        <motion.div
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 5 }}
          className="absolute top-11 right-2 px-3 py-2 text-sm border z-[1600] whitespace-nowrap pointer-events-none"
          style={{
            backgroundColor: 'var(--theme-surface-elevated)',
            borderColor: 'var(--theme-chrome-border)',
            color: 'var(--theme-text)',
            borderRadius: 'var(--theme-radius-sm)',
            boxShadow: 'var(--theme-shadow)',
          }}
        >
          {getPopoverContent(hoveredIcon)}
        </motion.div>
      )}
    </>
  );
});
