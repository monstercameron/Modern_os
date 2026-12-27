import React, { useRef, useState, useCallback, useMemo, memo, useEffect } from "react";
import { motion, useDragControls, useMotionValue, animate } from "framer-motion";
import { AppWindow, X, Maximize2, Minimize2, ChevronDown, LayoutGrid, Move, PictureInPicture2 } from "lucide-react";
import { TB, SN } from "../utils/constants.js";
import { SnapPicker, SnapWait } from "./SnapComponents.jsx";
import { useMotion } from "../hooks/useMotion.js";
import { ContextMenu } from "./ContextMenu.jsx";
import { AboutDialog } from "./AboutDialog.jsx";
import { WindowControlButton, WindowControlGroup } from "./WindowControls.jsx";
import { useWindowState } from "../hooks/useWindowState.js";
import { useContextMenu } from "../hooks/useContextMenu.js";
import { CONTEXT_TYPES, MENU_ACTIONS, isMenuVisible } from "../utils/contextMenuStateMachine.js";
import eventBus, { TOPICS } from "../utils/eventBus.js";
import { wrapTab } from "../utils/focus.js";
import { focusWindowElement, rememberFocus, isTabbing } from "../utils/shellFocus.js";
import { lockCursor } from "../utils/cursorLock.js";
import { watchHold } from "../utils/pointerHold.js";
import { useKernel, select, store, dispatch, actions } from "../kernel/index.js";
import keymap, { SCOPES } from "../services/keymap.js";
import { StackStrip } from "./StackStrip.jsx";
import { WindowChrome } from "./windowChrome.js";
import { useLiveResize } from "../features/wm/liveResize.js";
import { useStackPlacement, placementTransition } from "../features/wm/stackMotion.js";
import { useFocusPlace, tabFromCentre } from "../features/wm/focusView.js";
import { FocusTile } from "../features/wm/FocusTile.jsx";
import { useIsCarried, CARRY_Z } from "../features/wm/carry.js";
import { askSave } from "../features/layouts/layoutCommands.js";
import { layerMenu } from "../features/snapshots/snapshotCommands.js";
import { layerArriving } from "../features/snapshots/zoom.js";
import { DRAG_THRESHOLD, startTileDrag, usePreviewRect, useIsLifted, useIsRevealed, useTileDragging } from "../features/wm/tileDrag.js";

const RESIZE_CURSORS = {
  n: 'ns-resize', s: 'ns-resize',
  e: 'ew-resize', w: 'ew-resize',
  ne: 'nesw-resize', sw: 'nesw-resize',
  nw: 'nwse-resize', se: 'nwse-resize',
};

// Tiled and floating controls draw the same glyphs. The sizes differ so that
// they look alike: Move and Maximize fill their boxes.
const glyph = (Icon, size) => <Icon size={size} strokeWidth={1.5} absoluteStrokeWidth />;
const ICONS = {
  float: glyph(Move, 13),
  tile: glyph(LayoutGrid, 13),
  min: glyph(ChevronDown, 15),
  max: glyph(Maximize2, 13),
  restore: glyph(Minimize2, 13),
  close: glyph(X, 15),
  ring: glyph(PictureInPicture2, 13),
};

// Spring animation config for snappy feel (<100ms)
const springConfig = { type: 'spring', stiffness: 400, damping: 30, mass: 0.8 };

/*
 * Each handle's place. Where the pointer is a finger, the title bar is left
 * clear. A browser moves a tap onto a handle some 16px away, so there is
 * nothing along the top edge, and the sides start that far below the 40px bar.
 */
const RESIZE_HANDLES = {
  n: 'top-0 left-0 right-0 h-1 cursor-ns-resize pointer-coarse:hidden',
  ne: 'top-0 right-0 w-3 h-3 cursor-nesw-resize pointer-coarse:hidden',
  e: 'top-0 right-0 bottom-0 w-1 cursor-ew-resize pointer-coarse:top-14',
  se: 'bottom-0 right-0 w-3 h-3 cursor-nwse-resize',
  s: 'bottom-0 left-0 right-0 h-1 cursor-ns-resize',
  sw: 'bottom-0 left-0 w-3 h-3 cursor-nesw-resize',
  w: 'top-0 left-0 bottom-0 w-1 cursor-ew-resize pointer-coarse:top-14',
  nw: 'top-0 left-0 w-3 h-3 cursor-nwse-resize pointer-coarse:hidden',
};

const isOn = (el, { clientX, clientY }) => {
  const r = el.getBoundingClientRect();
  return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
};

// The handle stays where it is put: the window moves under it, so it must not
// also be draggable itself.
const ResizeHandle = memo(function ResizeHandle({ position, onResizeStart, disabled }) {
  if (disabled) return null;

  return (
    <div
      // touch-none: a finger dragging it is resizing, not scrolling the page.
      // The :active style is what lets a browser give a near finger to a grip
      // on a touch screen, where the build leaves hover out altogether.
      className={`absolute touch-none ${RESIZE_HANDLES[position]} hover:bg-[var(--theme-accent-soft)] active:bg-[var(--theme-accent-soft)] z-10`}
      data-resize-handle={position}
      onPointerDown={(e) => {
        if (e.button !== 0 || e.isPrimary === false) return;
        // A screen with a mouse and touch keeps the top handles, and the
        // browser may move a tap on the title bar onto one.
        if (e.pointerType === 'touch' && position.startsWith('n') && !isOn(e.currentTarget, e)) return;
        e.stopPropagation();
        onResizeStart(position, e);
      }}
    />
  );
});

export const Win = memo(function Win({ win, on, children, active, setActive, app, stack = null }) {
  // `stack` is the slot's BSP leaf when this window shares it with others.
  // While a tile is dragged, windows are drawn where a drop would leave them.
  const preview = usePreviewRect(win.id);
  // The focus view keeps every window in sight: no control here hides one.
  const inFocusView = useKernel(select.focusViewOn);
  // Its place in the focus view. A maximized or floating window is drawn as ever.
  const place = useFocusPlace(win.id);
  const view = place && !win.floating && win.sn !== SN.FULL ? place : null;
  const box = view?.box ?? preview ?? win.b;
  const lifted = useIsLifted(win.id);
  const revealed = useIsRevealed(win.id);
  // Held over a workspace it does not belong to yet.
  const carried = useIsCarried(win.id);
  const tileDragging = useTileDragging();
  const buried = !!stack && stack.id !== win.id && !revealed;
  const railed = !!stack && win.sn !== SN.FULL;
  // Scaled down beside the middle one: one click target, the app out of reach.
  const mini = !!view && view.index > 0 && !buried;
  // Which way the view's menu items go: into the middle, or back out of it.
  const focusSeat = mini ? 'ring' : view?.shared ? 'centre' : null;
  const liveResize = useLiveResize();
  const dragStarted = useRef(false);
  const controls = useDragControls();
  // How far a drag has carried the window from its own rectangle. Held here, not
  // inside framer, so it can be put back to nothing by name when a drag ends.
  const offsetX = useMotionValue(0);
  const offsetY = useMotionValue(0);
  // Ends the move in progress; null when there is none.
  const endMove = useRef(null);
  const [dragCur, setDragCur] = useState(false); // cursor only while pressed
  // The last press on the grab handle travelled, so its click is not a press.
  const handleMoved = useRef(false);
  const releaseMoveCursor = useRef(null);
  // Ends the resize in progress; null when there is none.
  const endResize = useRef(null);
  const [hv, setHv] = useState(false);
  // Pointing at a miniature is not pointing at a window: its controls must not
  // be up when it arrives in the middle.
  useEffect(() => { if (mini) setHv(false); }, [mini]);
  const [showSnap, setShowSnap] = useState(false);
  const [showSpin, setShowSpin] = useState(false);
  // While a popup hangs below the controls, their tooltips go above them.
  const tipSide = showSnap || showSpin ? 'top' : 'bottom';
  const [showAbout, setShowAbout] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [resizeDir, setResizeDir] = useState(null);
  const hoverTimer = useRef(null);
  
  const loadingMotion = useMotion();
  // The turn is a flourish: reduced motion opens the window where it belongs.
  const flipEnabled = loadingMotion.allows('windowTransitions') && !loadingMotion.plain;
  // Under the system's setting a window jumps to its place rather than travels.
  const still = loadingMotion.systemReduced || loadingMotion.disabled;
  // A window met again by going into or out of a snapshot does not open again.
  const [animatingFromTile, setAnimatingFromTile] = useState(
    () => !!win.tilePosition && flipEnabled && !layerArriving(),
  );

  /*
   * Loading face.
   *
   * A window opens face down on the tile that launched it and turns over as it
   * travels to its bounds — that rotation is the reveal. While it is still
   * turning, this overlay covers the content with the app's icon, so the first
   * half of the flip reads as "loading" rather than as mirrored text. It fades
   * out as the window lands.
   */
  // The face is mirrored to read right on a turned window, so no turn, no face.
  const [loading, setLoading] = useState(() => flipEnabled && !layerArriving());
  const AppIcon = app?.icon || win.icon;
  // Set only while a stack or unstack is moving this window.
  const stackPlacement = useStackPlacement(win.id, loadingMotion);
  // Into, round and out of the focus view windows glide, without a bounce.
  const viewed = useRef(false);
  const viewMove = view || viewed.current ? placementTransition('move', loadingMotion) : null;
  useEffect(() => { viewed.current = !!view; }, [view]);

  // Both the wait and the turn scale with the theme's animation speed.
  const flipMs = Math.round(560 * loadingMotion.speed) || 0;
  const holdMs = flipEnabled ? Math.round(420 * loadingMotion.speed) : 0;

  useEffect(() => {
    const toReady = setTimeout(() => setLoading(false), holdMs);
    return () => clearTimeout(toReady);
  }, [holdMs]);
  
  // Context menu for window
  const {
    contextMenuState: windowContextMenu,
    handleContextMenu: handleWindowContextMenu,
    handleCloseMenu: closeWindowMenu,
    handleSelectItem: handleWindowMenuSelect,
    updateMetadata: updateWindowMenuMetadata,
  } = useContextMenu(CONTEXT_TYPES.WINDOW, { 
    windowId: win.id,
    name: win.t,
    isMinimized: win.m,
    isMaximized: win.sn === SN.FULL,
    isFullscreen: false,
    isFloating: !!win.floating,
    focusSeat,
    focusView: inFocusView,
    canSaveLayout: true,
  });

  // Handle window context menu actions
  const handleWindowAction = useCallback((item) => {
    switch (item.action) {
      case MENU_ACTIONS.MINIMIZE:
        on('min');
        break;
      case MENU_ACTIONS.MAXIMIZE:
        on(win.sn === SN.FULL ? 'unmax' : 'max');
        break;
      case MENU_ACTIONS.RESTORE:
        on('unmax');
        break;
      case MENU_ACTIONS.CLOSE:
        on('close');
        break;
      case MENU_ACTIONS.SNAP_LEFT:
        on('snap', SN.LEFT);
        break;
      case MENU_ACTIONS.SNAP_RIGHT:
        on('snap', SN.RIGHT);
        break;
      case MENU_ACTIONS.SNAP_TOP:
        on('snap', SN.TOP);
        break;
      case MENU_ACTIONS.SNAP_BOTTOM:
        on('snap', SN.BOTTOM);
        break;
      case MENU_ACTIONS.CENTER:
        on('center');
        break;
      case MENU_ACTIONS.ABOUT:
        setShowAbout(true);
        break;
      case MENU_ACTIONS.SAVE_LAYOUT:
        askSave();
        break;
      case MENU_ACTIONS.MOVE_LAYER:
        item.run?.();
        break;
      case MENU_ACTIONS.FOCUS_ADD:
        dispatch(actions.placeInFocus(win.id));
        break;
      case MENU_ACTIONS.FOCUS_REMOVE:
        dispatch(actions.sendToFocusRing(win.id));
        break;
      case MENU_ACTIONS.FOCUS_SIDE:
        if (item.preset) dispatch(actions.arrangeSides(item.preset));
        else {
          dispatch(item.step
            ? actions.stepOnSide(win.id, item.step)
            : actions.putOnSide(win.id, item.side));
        }
        break;
      // Both are resize mode: arrows size the window, Alt+arrows move it.
      case MENU_ACTIONS.MOVE:
      case MENU_ACTIONS.RESIZE:
        setActive(win.id);
        // The focus view sizes a lone middle tile and the ring by itself.
        if (select.focusViewOn(store.getState()) && !win.floating
          && !select.focusCentreShared(store.getState())) break;
        if (!store.getState().resizeMode) {
          dispatch(actions.setResizeMode(true));
          keymap.pushScope(SCOPES.RESIZE);
        }
        break;
      default:
        break;
    }
  }, [win, on, setActive]);
  
  // Update window menu metadata when window state changes
  useEffect(() => {
    updateWindowMenuMetadata({
      isMinimized: win.m,
      isMaximized: win.sn === SN.FULL,
      isFloating: !!win.floating,
      focusSeat,
      focusView: inFocusView,
    });
  }, [win.m, win.sn, win.floating, focusSeat, inFocusView, updateWindowMenuMetadata]);
  
  // Subscribe to window actions from taskbar preview via eventBus
  useEffect(() => {
    const unsubscribe = eventBus.subscribeFiltered(
      TOPICS.TASKBAR_WINDOW_ACTION,
      (data) => {
        return data.winId === win.id;
      },
      (data) => {
        const { action } = data;
        
        // Execute the action via the window's action handler
        if (action === 'activate') {
          setActive(win.id);
        } else if (action === 'min') {
          on('min');
        } else if (action === 'unmin') {
          on('unmin');
        } else if (action === 'max') {
          on('max');
        } else if (action === 'unmax') {
          on('unmax');
        } else if (action === 'close') {
          on('close');
        }
      }
    );
    
    return () => {
      unsubscribe();
    };
  }, [win.id, on, setActive]);
  
  // Use state machine to understand window state
  const windowState = useWindowState(win);

  // Focus-follows-mouse, a desktop-wide preference.
  const focusFollowsMouse = useKernel(select.focusFollowsMouse);
  
  // Min/max size constraints
  const MIN_WIDTH = 200;
  const MIN_HEIGHT = 150;

  // Border width comes from the theme. The focused window uses the thicker
  // focus width, which the engine only widens when the base border is more
  // than a hairline — at 1px the accent colour carries the emphasis instead.
  const borderCls = "";

  const shadowCls = "";

  // A miniature's frame is drawn on its face (FocusThumb). A border of its own,
  // scaled down, would not show but would still paint a pixel past the tile.
  const borderStyle = win.sn === SN.FULL || mini
    ? { borderWidth: 0 }
    : {
        borderStyle: 'solid',
        borderWidth: active
          ? 'var(--theme-border-width-focus)'
          : 'var(--theme-border-width)',
        borderColor: active
          ? 'var(--theme-accent)'
          : hv
            ? 'var(--theme-text-muted)'
            : 'var(--theme-border)',
      };

  // Resize handlers
  const handleResizeStart = useCallback((direction, e) => {
    e.stopPropagation();
    // No text selection behind the gesture, and the moves keep coming while
    // the pointer is over a frame inside an app.
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    endResize.current?.();
    setResizing(true);
    setResizeDir(direction);
    const from = { x: e.clientX, y: e.clientY };
    const start = { ...win.b };
    const releaseCursor = lockCursor(RESIZE_CURSORS[direction]);
    // A finger wobbles as it taps: it has to travel before it resizes.
    let travelled = e.pointerType !== 'touch' && e.pointerType !== 'pen';

    const move = (moveEvent) => {
      const deltaX = moveEvent.clientX - from.x;
      const deltaY = moveEvent.clientY - from.y;
      travelled ||= Math.hypot(deltaX, deltaY) >= DRAG_THRESHOLD;
      if (!travelled) return;
      
      let newBounds = { ...start };
      
      // Calculate new bounds based on resize direction
      if (direction.includes('n')) {
        const newHeight = start.h - deltaY;
        if (newHeight >= MIN_HEIGHT) {
          newBounds.y = start.y + deltaY;
          newBounds.h = newHeight;
        }
      }
      if (direction.includes('s')) {
        newBounds.h = Math.max(MIN_HEIGHT, start.h + deltaY);
      }
      if (direction.includes('w')) {
        const newWidth = start.w - deltaX;
        if (newWidth >= MIN_WIDTH) {
          newBounds.x = start.x + deltaX;
          newBounds.w = newWidth;
        }
      }
      if (direction.includes('e')) {
        newBounds.w = Math.max(MIN_WIDTH, start.w + deltaX);
      }
      
      // Update window bounds via the action handler
      on('resize', newBounds);
    };

    const finish = () => {
      endResize.current = null;
      releaseCursor();
      setResizing(false);
      setResizeDir(null);
    };
    const unwatch = watchHold(e.pointerId, { move, up: finish });
    endResize.current = () => { unwatch(); finish(); };
  }, [win.b, on, MIN_WIDTH, MIN_HEIGHT]);

  // A window closed or re-tiled mid-gesture must not leave the cursor stuck.
  useEffect(() => () => {
    endResize.current?.();
    releaseMoveCursor.current?.();
  }, []);

  const handleMaxHoverStart = useCallback(() => {
    clearTimeout(hoverTimer.current);
    setShowSpin(true);
    hoverTimer.current = setTimeout(() => { setShowSpin(false); setShowSnap(true); }, 800);
  }, []);
  
  const handleMaxHoverEnd = useCallback(() => {
    clearTimeout(hoverTimer.current);
    // Don't close immediately - let the dialog handle its own mouse leave
    // Only close spin animation
    setShowSpin(false);
  }, []);
  
  const handleSnapDialogMouseLeave = useCallback(() => {
    clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => {
      setShowSnap(false);
    }, 50);
  }, []);
  
  const handleSnapDialogMouseEnter = useCallback(() => {
    clearTimeout(hoverTimer.current);
    setShowSnap(true);
  }, []);

  // The same picker from the keyboard: Down on the maximize button.
  const snapOpener = useRef(null);
  const openSnapByKey = useCallback((e) => {
    if (e.key !== 'ArrowDown' || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    e.stopPropagation();
    clearTimeout(hoverTimer.current);
    snapOpener.current = e.currentTarget;
    setShowSpin(false);
    setShowSnap(true);
    requestAnimationFrame(() => divRef.current
      ?.querySelector('[data-snap-picker] button')?.focus());
  }, []);
  const closeSnapByKey = useCallback((e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    setShowSnap(false);
    snapOpener.current?.focus();
  }, []);

  const handleDragStart = useCallback(() => {
    dragStarted.current = true;
    on("dragStart");
  }, [on]);
  const handleDrag = useCallback((e, i) => on("drag", { x: i.point.x, y: i.point.y }), [on]);
  const handleDragEnd = useCallback((e, i) => { 
    setDragCur(false); 
    on("dragEnd", { x: i.point.x, y: i.point.y }); 
    // The kernel has the new position now, so the offset is spent. framer only
    // re-animates a target that changed, and x and y read 0 both before and
    // after a drag: left to that, a drag can stay on the window for good.
    const transition = still ? { duration: 0 } : springConfig;
    animate(offsetX, 0, transition);
    animate(offsetY, 0, transition);
  }, [on, still, offsetX, offsetY]);
  const handleClick = useCallback(() => setActive(win.id), [setActive, win.id]);
  
  /*
   * A floating window moves by the grab handle in its controls, and by nothing
   * else. A press that stays within the threshold is left to click.
   */
  const startMove = useCallback((e) => {
    handleMoved.current = false;
    if ((e.button ?? 0) !== 0 || win.sn === SN.FULL) return;
    // dragCur switches window animation off (see animateValue).
    setDragCur(true);
    // A click that never becomes a drag gets no dragEnd, which used to leave
    // this window's animations off until the next one that did.
    dragStarted.current = false;
    const { pointerId, clientX, clientY } = e;
    const travel = (move) => {
      if (handleMoved.current
        || Math.hypot(move.clientX - clientX, move.clientY - clientY) < DRAG_THRESHOLD) return;
      handleMoved.current = true;
      releaseMoveCursor.current = lockCursor('grabbing');
    };
    // Escape puts the window back, on the workspace it was picked up from.
    const escape = (key) => {
      if (key.key !== 'Escape' || !handleMoved.current) return;
      key.preventDefault();
      key.stopImmediatePropagation();
      on('dragCancel');
      letGo();
    };
    const release = () => {
      endMove.current = null;
      unwatch();
      window.removeEventListener('keydown', escape, true);
      releaseMoveCursor.current?.();
      releaseMoveCursor.current = null;
      if (!dragStarted.current) setDragCur(false);
    };
    // For a release that never arrives: framer has to be told to stop as well,
    // or it would carry the window on behind a pointer holding nothing.
    const letGo = () => { release(); controls.stop(); };
    const unwatch = watchHold(pointerId, { move: travel, up: release, lost: letGo });
    window.addEventListener('keydown', escape, true);
    endMove.current = letGo;
    controls.start(e, { distanceThreshold: DRAG_THRESHOLD });
  }, [controls, win.sn, on]);

  // Tiled or maximized from the keyboard mid-drag: the layout has it now.
  const draggable = win.floating && win.sn !== SN.FULL;
  useEffect(() => {
    if (draggable) return;
    endMove.current?.();
    endResize.current?.();
  }, [draggable]);
  
  const handleDoubleClick = useCallback((e) => {
    e.stopPropagation();
    if (!active) { setActive(win.id); return; }
    setDragCur(false);  // Reset drag state so animation can play
    on("dbl");
  }, [active, setActive, win.id, on]);

  /*
   * An app's header shares the title bar's row (components/AppHeader.jsx). It
   * claims the bar when it mounts; the bar then keeps only the icon and the
   * controls, over the header. An app with no header leaves the bar as it was.
   */
  const [headers, setHeaders] = useState(0);
  const claimTitleBar = useCallback(() => {
    setHeaders((n) => n + 1);
    return () => setHeaders((n) => n - 1);
  }, []);
  const merged = headers > 0;
  // What the header does on the bar's behalf, without re-rendering for it.
  const barHandlers = useRef(null);
  barHandlers.current = { dbl: handleDoubleClick, menu: handleWindowContextMenu };
  const chrome = useMemo(() => ({
    floating: !!win.floating,
    claim: claimTitleBar,
    onDoubleClick: (e) => barHandlers.current.dbl(e),
    onContextMenu: (e) => barHandlers.current.menu(e),
  }), [win.floating, claimTitleBar]);

  // Memoize style objects
  const baseStyle = useMemo(() => ({
    zIndex: carried ? CARRY_Z : win.z,
    boxSizing: 'border-box',
    backgroundColor: 'var(--theme-surface)',
    ...borderStyle,
    // Behind its stack mates: kept mounted, so the app keeps its state.
    ...(buried ? { visibility: 'hidden' } : null),
    // In the user's hand: the overlay stands in for it, the app stays mounted.
    ...(lifted ? { opacity: 0, pointerEvents: 'none' } : null),
    x: offsetX,
    y: offsetY,
  }), [win.z, carried, borderStyle, buried, lifted, offsetX, offsetY]);

  /*
   * The window turns over as it opens: it starts on the tile that launched it,
   * face down, showing that app's icon while it loads. When the app is ready
   * the window travels to its bounds and rotates to face the viewer, which is
   * the moment its content appears.
   *
   * This is one animation on one element. An earlier attempt put a second
   * flipping card inside the window; the two rotations fought over the same
   * axis and could stall part-way, leaving windows mirrored or stuck at tile
   * size.
   */
  const initialPosition = useMemo(() => {
    if (win.tilePosition && animatingFromTile) {
      return {
        x: 0,
        y: 0,
        left: win.tilePosition.x,
        top: win.tilePosition.y,
        width: win.tilePosition.w,
        height: win.tilePosition.h,
        scale: 1,
        rotateY: 180,
      };
    }
    return null;
  }, [win.tilePosition, animatingFromTile]);

  // A miniature is its full-size box, scaled and carried to its slot.
  const shrink = view ? view.slot.w / view.box.w : 1;
  const shiftX = view ? view.slot.x + view.slot.w / 2 - (view.box.x + view.box.w / 2) : 0;
  const shiftY = view ? view.slot.y + view.slot.h / 2 - (view.box.y + view.box.h / 2) : 0;

  /*
   * `scale` is 1 for everything but a focus view miniature.
   *
   * A focus-emphasis scale (1 -> 1.006) was tried here and broke the opening
   * animation: that tiny distance finishes in a frame or two, onAnimationComplete
   * fires for the whole element, animatingFromTile flips, the transition prop
   * swaps mid-flight and the entrance stalls — leaving windows frozen at tile
   * size, still rotated. Focus is signalled by the accent border instead, which
   * the theme already scales through --theme-border-width-focus.
   */
  const animateStyle = useMemo(() => ({
    x: shiftX,
    y: shiftY,
    left: box.x,
    top: box.y,
    width: box.w,
    height: box.h,
    scale: shrink,
    rotateY: 0,
  }), [box.x, box.y, box.w, box.h, shiftX, shiftY, shrink, win.id, win.sn]);

  const divRef = useRef(null);

  /*
   * Tab belongs to the focused window.
   *
   * Every window is in the same document, so an untouched Tab walked out of the
   * window you were working in and on through the one behind it, and through
   * the taskbar, in DOM order — which has nothing to do with what is on top.
   * Inside the focused window Tab now wraps at both ends; moving between
   * windows is what $mod+arrows and $mod+period are for.
   */
  const onWindowKeyDown = useCallback((e) => {
    if (!active || e.key !== 'Tab') return;
    if (view?.index === 0 && tabFromCentre(divRef.current, e)) e.preventDefault();
    else if (wrapTab(divRef.current, e)) e.preventDefault();
  }, [active, view]);

  /*
   * A newly focused window takes the keyboard with it: back to the control it
   * was last on, or else the window itself, so the next Tab starts inside. Not
   * the first control: that is the float button, and a stray Space would use
   * it. If something in the window already has focus — the app autofocused its
   * input, or the user clicked straight onto a control — nothing moves.
   */
  useEffect(() => {
    if (active) focusWindowElement(divRef.current);
  }, [active]);

  const onWindowFocus = useCallback((e) => {
    rememberFocus(divRef.current, e.target);
    // Tabbing into a window makes it the one the window chords act on. Not a
    // miniature: it is chosen by pressing it.
    if (!active && !mini && isTabbing()) setActive(win.id);
  }, [active, mini, setActive, win.id]);

  // CRITICAL: animateValue controls Framer Motion animation
  // When dragCur is true, animateValue is undefined which disables animation.
  // This allows manual dragging without animation interference.
  // When dragCur is false, animateValue uses animateStyle which enables
  // smooth spring animations for maximize, minimize, snap, etc.
  // DO NOT modify this logic without testing all window resize operations.
  const animateValue = dragCur ? undefined : animateStyle;

  // A maximized window cannot be dragged, so its button does not offer to.
  const movable = win.sn !== SN.FULL;
  const handleCursor = movable ? 'cursor-move' : 'cursor-pointer';

  return (
    <motion.div
      ref={divRef}
      className={`absolute ${shadowCls} ${borderCls}`}
      style={baseStyle}
      data-window
      data-window-id={win.id}
      tabIndex={-1}
      role="region"
      aria-label={win.t}
      aria-roledescription="window"
      onKeyDown={onWindowKeyDown}
      onFocus={onWindowFocus}
      data-focused={active ? 'true' : 'false'}
      data-floating={win.floating ? 'true' : 'false'}
      data-buried={buried ? 'true' : undefined}
      data-carried={carried ? 'true' : undefined}
      data-focus-centre={view?.index === 0 ? 'true' : undefined}
      data-miniature={mini ? 'true' : undefined}
      initial={initialPosition || animateStyle}
      animate={animateValue}
      // While a divider is dragged the tiles track it; a spring would trail.
      // A drag preview is a short tween: a spring lags behind the pointer.
      transition={dragCur ? undefined : liveResize || still ? { duration: 0 } : stackPlacement ?? (tileDragging ? (
        flipEnabled ? loadingMotion.tween('fast') : { duration: 0 }
      ) : (animatingFromTile ? {
        type: 'spring',
        stiffness: 350,
        damping: 28,
        mass: 0.9
      } : viewMove ?? springConfig))}
      onAnimationComplete={() => setAnimatingFromTile(false)}
      drag={draggable}
      dragMomentum={false}
      dragElastic={0}
      dragListener={false}
      dragControls={controls}
      onMouseEnter={() => {
        setHv(!mini);
        // Focus follows the mouse, the way a tiling desktop behaves. Skipped
        // while a drag or resize is in flight so passing under another window
        // does not steal focus mid-gesture. It never restacks the layers: that
        // is features/wm/pointerLayers.js.
        // Passing over a miniature must not shuffle the focus view.
        if (focusFollowsMouse && !active && !resizing && !mini) setActive(win.id, { keepLayers: true });
      }}
      // A tap that swaps tiles takes the thumbnail from under the finger, and
      // the mouse events that follow never count as entering this window. In
      // focus view a touch therefore brings the controls up itself.
      onPointerDown={(e) => { if (e.pointerType === 'touch' && view && !mini) setHv(true); }}
      onMouseLeave={() => {
        setHv(false);
        // A picker opened by resting on maximize closes itself only once the
        // pointer has been into it. Left open, it would hold the cluster up.
        const picker = divRef.current?.querySelector('[data-snap-picker]');
        if (!picker?.contains(document.activeElement)) setShowSnap(false);
      }}
      onClick={handleClick}
      onDragStart={handleDragStart}
      onDrag={handleDrag}
      onDragEnd={handleDragEnd}
    >
      {/*
        Title bar — floating windows only.

        A tiled window has nothing to title-bar about: it cannot be dragged or
        resized by hand, and its position is the layout's business. Removing the
        bar gives the app the whole rectangle, which is what a tiling desktop
        looks like. Floating windows keep the full set, because they are the
        ones you move, resize and stack.

        Everything the bar offered is still reachable while tiled: Ctrl+Shift+V
        floats, Ctrl+Shift+X closes, Ctrl+Shift+H hides, and the taskbar
        entry has the same actions on right-click.
      */}
      {win.floating && (
      <div
        data-titlebar
        // Merged, it lets presses through to the header underneath.
        className={`absolute top-0 left-0 right-0 z-10 h-10 select-none cursor-default ${merged ? 'pointer-events-none' : 'border-b'}`}
        style={{
          borderColor: 'var(--theme-border)',
          backgroundColor: merged ? undefined : 'var(--theme-surface-alt)',
        }}
        onContextMenu={(e) => handleWindowContextMenu(e)}
        onDoubleClick={handleDoubleClick}
      >
        {/* App icon, on the app's own colour. A press on it falls through to
            the title bar. */}
        <div
          data-window-icon
          aria-hidden="true"
          className={`pointer-events-none absolute left-2 top-[9px] flex items-center justify-center w-6 h-6 text-white ${win.ax}`}
          style={{ borderRadius: 'var(--theme-radius-sm)' }}
        >
          {app && app.icon ? (
            typeof app.icon === 'string' ? (
              <span className="text-sm">{app.icon}</span>
            ) : (
              <app.icon size={14} />
            )
          ) : (
            <span className="text-sm">□</span>
          )}
        </div>

        {/* With no app header to name it, the bar names the window itself. */}
        {!merged && (
          <div data-window-title className="wc-bar-title">
            <span className="truncate">{win.t}</span>
          </div>
        )}

        {/* The same cluster a tiled window shows, in the same place, hidden by
            the same rule. A drag or an open picker also holds it, since the
            pointer can stray from the window during either. */}
        <WindowControlGroup placement="top-center" shown={hv || dragCur || showSnap || showSpin}>
          {showSpin && !showSnap && <SnapWait />}
          {/*
            Tiled windows carry a single control — the toggle out to floating.
            Everything else about a tiled window is the layout's business, and
            close/minimize stay reachable from the taskbar and the keymap.
            Floating windows get the full set, plus the toggle back into tiling.
          */}
          {/* Also the grab handle: drag it to move the window. */}
          <WindowControlButton
            label={win.floating ? "Return to tiling" : "Float this window"}
            title={movable ? "Return to tiling, or drag to move it" : undefined}
            size="sm"
            tooltipSide={tipSide}
            className={`wc-grab touch-none ${handleCursor}`}
            onClick={(e) => {
              e.stopPropagation();
              // The button is still under the pointer when a drag lets go.
              // A click from the keyboard has no detail, and always counts.
              if (handleMoved.current && e.detail !== 0) return;
              setActive(win.id);
              on("toggleFloat");
            }}
            onPointerDown={(e) => { e.stopPropagation(); startMove(e); }}
            onDoubleClick={(e) => e.stopPropagation()}
            data-window-action="toggle-float"
            data-drag-handle={movable ? '' : undefined}
          >
            {win.floating ? ICONS.tile : ICONS.float}
          </WindowControlButton>

          {win.floating && (
            <>
              {!inFocusView && (
                <WindowControlButton
                  label="Minimize"
                  tooltipSide={tipSide}
                  size="sm"
                  className="cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActive(win.id);
                    on("min");
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onDoubleClick={(e) => e.stopPropagation()}
                >
                  {ICONS.min}
                </WindowControlButton>
              )}
              <WindowControlButton
                label={windowState.isMaximized ? "Restore / Snap" : "Maximize / Snap"}
                // None while the wait or the picker is up: it would only repeat them.
                title={showSnap || showSpin ? '' : undefined}
                tooltipSide="top"
                size="sm"
                className="cursor-pointer"
                onMouseEnter={handleMaxHoverStart}
                onMouseLeave={handleMaxHoverEnd}
                onKeyDown={openSnapByKey}
                onClick={(e) => {
                  e.stopPropagation();
                  setActive(win.id);
                  on(windowState.isMaximized ? "unmax" : "max");
                }}
                // IMPORTANT: These event handlers prevent the parent's drag/doubleclick
                // from interfering with maximize button functionality
                onPointerDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
              >
                {windowState.isMaximized ? ICONS.restore : ICONS.max}
              </WindowControlButton>
              <WindowControlButton
                label="Close"
                variant="danger"
                tooltipSide={tipSide}
                size="sm"
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  setActive(win.id);
                  on("close");
                }}
                onPointerDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
              >
                {ICONS.close}
              </WindowControlButton>
            </>
          )}

          {showSnap && (
            <SnapPicker
              onPick={on}
              onKeyDown={closeSnapByKey}
              onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setShowSnap(false); }}
              onMouseEnter={handleSnapDialogMouseEnter}
              onMouseLeave={handleSnapDialogMouseLeave}
            />
          )}
        </WindowControlGroup>
      </div>
      )}

      {/*
        Tiled window controls.

        No title bar, but not no controls either: a small strip fades in at the
        top centre on hover with float, minimize (not in the focus view) and
        close. It costs no layout
        space and stays out of the way, so the app still owns the whole
        rectangle while the actions remain discoverable by mouse — the keyboard
        equivalents are $mod+V, $mod+Down and $mod+X.
      */}
      {!win.floating && !mini && (
        <WindowControlGroup
          placement="top-center"
          className="z-20"
          shown={hv}
          data-tiled-controls
          onContextMenu={view ? handleWindowContextMenu : undefined}
        >
          {[
            {
              key: 'float',
              label: movable ? 'Float this window, or drag to move it' : 'Float this window',
              icon: ICONS.float,
              run: () => on('toggleFloat'),
            },
            ...(view?.shared ? [{
              key: 'ring',
              label: 'Send to the ring',
              icon: ICONS.ring,
              run: () => dispatch(actions.sendToFocusRing(win.id)),
            }] : []),
            ...(inFocusView ? [] : [{ key: 'min', label: 'Minimize', icon: ICONS.min, run: () => on('min') }]),
            { key: 'close', label: 'Close', icon: ICONS.close, run: () => on('close') },
          ].map((b) => (
            <WindowControlButton
              key={b.key}
              label={b.label}
              size="sm"
              variant={b.key === 'close' ? 'danger' : 'default'}
              data-tiled-action={b.key}
              data-drag-handle={b.key === 'float' && movable ? '' : undefined}
              onPointerDown={(e) => {
                e.stopPropagation();
                if (b.key === 'float') startTileDrag(win.id, e);
              }}
              onClick={(e) => { e.stopPropagation(); setActive(win.id, { keepLayers: true }); b.run(); }}
              className={b.key === 'float' ? `wc-grab touch-none ${handleCursor}` : 'cursor-pointer'}
            >
              {b.icon}
            </WindowControlButton>
          ))}
        </WindowControlGroup>
      )}

      {/*
        Window content.

        A floating window reserves the top 40px for its title bar; a tiled one
        has no bar, so the app starts at the very top of the rectangle.
      */}
      {/* Clipped, not hidden: an app focusing a field while its content slides in
          must not be able to scroll this box and leave it offset. */}
      <div
        className={`w-full h-full overflow-clip relative ${win.floating && !merged ? 'pt-10' : ''}`}
        inert={mini}
      >
        {/* Isolated, so nothing in an app can stack over the window's controls. */}
        <div className="w-full h-full overflow-auto isolate" data-window-body>
          <WindowChrome.Provider value={chrome}>{children}</WindowChrome.Provider>
        </div>

        {/* The loading face: the app's icon, shown on the tile-coloured window
            while it is face down. It is removed as the window turns over. */}
        {loading && (
          <motion.div
            className="absolute inset-0 grid place-items-center z-10"
            style={{ backgroundColor: 'var(--theme-surface)' }}
            data-window-loading
            initial={{ opacity: 1 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            {/* Counter-flipped, because the window itself is face down while
                this is on screen. */}
            <div className="flex flex-col items-center gap-3" style={{ transform: 'scaleX(-1)' }}>
              <motion.div
                className={`grid place-items-center ${app?.color || 'bg-slate-700'}`}
                style={{ width: 56, height: 56, borderRadius: 'var(--theme-radius)' }}
                animate={flipEnabled ? { scale: [1, 1.07, 1] } : undefined}
                transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
              >
                {AppIcon ? <AppIcon size={26} color="#fff" /> : null}
              </motion.div>
              <div className="text-[12px] font-medium" style={{ color: 'var(--theme-text)' }}>{win.t}</div>
            </div>
          </motion.div>
        )}
      </div>

      {active && (
        <>
          <ResizeHandle position="n" onResizeStart={handleResizeStart} disabled={!win.floating || win.sn === SN.FULL} />
          <ResizeHandle position="ne" onResizeStart={handleResizeStart} disabled={!win.floating || win.sn === SN.FULL} />
          <ResizeHandle position="e" onResizeStart={handleResizeStart} disabled={!win.floating || win.sn === SN.FULL} />
          <ResizeHandle position="se" onResizeStart={handleResizeStart} disabled={!win.floating || win.sn === SN.FULL} />
          <ResizeHandle position="s" onResizeStart={handleResizeStart} disabled={!win.floating || win.sn === SN.FULL} />
          <ResizeHandle position="sw" onResizeStart={handleResizeStart} disabled={!win.floating || win.sn === SN.FULL} />
          <ResizeHandle position="w" onResizeStart={handleResizeStart} disabled={!win.floating || win.sn === SN.FULL} />
          <ResizeHandle position="nw" onResizeStart={handleResizeStart} disabled={!win.floating || win.sn === SN.FULL} />
        </>
      )}

      {railed && !buried && !mini && <StackStrip stack={stack} />}

      {/* Window Context Menu */}
      <ContextMenu
        // Which snapshots are beside it is asked as the menu shows.
        contextMenuState={isMenuVisible(windowContextMenu)
          ? {
            ...windowContextMenu,
            metadata: { ...windowContextMenu.metadata, layerMenu: layerMenu(store.getState(), win.id) },
          }
          : windowContextMenu}
        onClose={closeWindowMenu}
        onSelectItem={(item) => {
          handleWindowMenuSelect(item);
          handleWindowAction(item);
        }}
      />

      {/* About Dialog */}
      {showAbout && app && (
        <AboutDialog
          appTitle={app.title}
          appIcon={app.icon}
          onClose={() => setShowAbout(false)}
        />
      )}

      {mini && (
        <FocusTile
          windowId={win.id}
          app={app}
          title={win.t}
          icon={app?.icon || win.icon}
          place={view}
          stacked={stack?.stack.length}
          delay={Math.round((viewMove?.duration ?? 0) * 1000)}
          onContextMenu={handleWindowContextMenu}
          onPointerDown={(e) => startTileDrag(win.id, e)}
        />
      )}
    </motion.div>
  );
});