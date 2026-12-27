import React, { useState, useEffect, memo, useCallback, useRef } from "react";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { useContextMenu } from "../hooks/useContextMenu.js";
import { ContextMenu } from "./ContextMenu.jsx";
import { CONTEXT_TYPES, MENU_ACTIONS } from "../utils/contextMenuStateMachine.js";
import eventBus, { TOPICS } from "../utils/eventBus.js";
import { TileContent } from "../features/tiles/content/index.jsx";
import { useMotion } from "../hooks/useMotion.js";
import { resolveTileLiveliness } from "../features/tiles/tileLiveliness.js";
import { useTileFeed } from "../features/tiles/useTileFeed.js";
import { usePressBoost, pressScale } from "../features/tiles/pressTilt.js";
import { MoreHorizontal } from "lucide-react";
import { AttentionRing, TileProgress, StatusDot, LaunchHint, useClickBursts } from "../features/tiles/motionKit.jsx";
import { dispatch, actions } from "../kernel/index.js";
import { useTileWindows } from "../features/tiles/useTileWindows.jsx";
import { TileTab } from "../features/tiles/tileTab.js";
import { holdFocus, keepsOpen } from "../features/launcher/keepOpen.js";
import { LaunchMark } from "../features/launcher/LaunchFeedback.jsx";
import { pickPlace } from "../features/wm/placeDrag.js";

const SPRING = { type: 'spring', stiffness: 400, damping: 30, mass: 0.8 };

/**
 * A tile on the start screen.
 *
 * This component owns the tile *frame* — size, color, press handling, the
 * context menu and edit mode. What the tile shows comes from the content
 * registry in features/tiles/content, keyed by app id.
 */
export const Tile = memo(function Tile({
  app,
  onOpen,
  onQuick,
  badge = 0,
  isEditMode = false,
  onUpdateSize,
  animatingBadge = false,
  focused = false,
  tabbable = focused,
  onFocusRequest,
  zoom = 1,
  size = app.size,
  colWidth,
  rowHeight,
  gap,
  dragging = false,
}) {
  // What this tile has room for; `app.size` is the span as fitted to the board.
  const resolved = resolveTileLiveliness({ size: app.size, colWidth, rowHeight, gap, zoom });
  // A screen that cannot hover would never reveal hover controls.
  const liveliness = resolved.controls.visibility === 'hover' && window.matchMedia?.('(hover: none)').matches
    ? { ...resolved, controls: { ...resolved.controls, visibility: 'always' } }
    : resolved;
  const { controls, faceZoom, tier } = liveliness;
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [overControl, setOverControl] = useState(false);
  // Just opened from here with the start screen kept up: see handleOpen.
  const [stayed, setStayed] = useState(false);
  const [bursts, spawnBurst] = useClickBursts();
  const tileRef = useRef(null);
  const motionSettings = useMotion();

  /*
   * The tile frame carries the parts of a live update that are the same
   * whatever the app is: how far along something is, whether it is healthy,
   * and whether it just asked for you. Faces stay free to render their own
   * content without each reimplementing a progress bar.
   */
  const feed = useTileFeed(app.id);
  const [attention, setAttention] = useState(false);
  useEffect(() => {
    if (feed.effect !== 'attention' || !feed.revision) return undefined;
    setAttention(true);
    const t = setTimeout(() => setAttention(false), 1400);
    return () => clearTimeout(t);
  }, [feed.revision, feed.effect]);
  const tiltEnabled = motionSettings.allows('tileHover');

  /*
   * Tilt toward the pointer. Two motion values track where the pointer is
   * inside the tile, normalized to -0.5..0.5, and everything else — the two
   * rotations and the gloss sweep — derives from them, so the effect stays a
   * single source of truth and costs one transform per frame.
   */
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const springCfg = { stiffness: 260, damping: 22, mass: 0.5 };
  const sx = useSpring(px, springCfg);
  const sy = useSpring(py, springCfg);

  const MAX_TILT = 8; // degrees, on hover; a press tips further
  const boost = usePressBoost(pressed, MAX_TILT, motionSettings.speed);
  const rotateY = useTransform([sx, boost], ([x, b]) => x * 2 * MAX_TILT * b);
  const rotateX = useTransform([sy, boost], ([y, b]) => -y * 2 * MAX_TILT * b);

  // The gloss is a wide highlight that slides opposite the tilt, the way a
  // sheen moves across a card held up to a light.
  const glossX = useTransform(sx, [-0.5, 0.5], ['130%', '-30%']);
  const glossY = useTransform(sy, [-0.5, 0.5], ['120%', '-20%']);
  const glossOpacity = useTransform(
    [sx, sy],
    ([x, y]) => 0.18 + Math.min(0.28, (Math.abs(x) + Math.abs(y)) * 0.45)
  );

  // The spotlight follows the pointer; the gloss below moves against it.
  const spotX = useTransform(sx, [-0.5, 0.5], ['-50%', '50%']);
  const spotY = useTransform(sy, [-0.5, 0.5], ['-50%', '50%']);

  /** Where an event landed, as fractions of the tile. */
  const pointIn = useCallback((e) => {
    const r = tileRef.current.getBoundingClientRect();
    // Keyboard activations carry no coordinates; use the middle.
    if (!e.clientX && !e.clientY) return [0.5, 0.5];
    const clamp = (n) => Math.min(1, Math.max(0, n));
    return [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)];
  }, []);

  /** The inline control under an event, if any. */
  const controlAt = (e) => e.target.closest?.('[data-tile-control]');

  // Capture phase: controls stop their clicks from reaching the tile. The
  // contains() check skips the context menu, which is portalled elsewhere.
  const handleClickCapture = useCallback((e) => {
    if (isEditMode || !tileRef.current.contains(e.target)) return;
    spawnBurst(...pointIn(e), controlAt(e) ? 'control' : 'launch');
  }, [isEditMode, pointIn, spawnBurst]);

  const handlePointerMove = useCallback((e) => {
    if (!tiltEnabled) return;
    const el = tileRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    px.set((e.clientX - r.left) / r.width - 0.5);
    py.set((e.clientY - r.top) / r.height - 0.5);
  }, [tiltEnabled, px, py]);

  const resetTilt = useCallback(() => {
    px.set(0);
    py.set(0);
  }, [px, py]);

  const {
    contextMenuState: tileContextMenu,
    handleContextMenu: handleTileContextMenu,
    handleCloseMenu: closeTileMenu,
    handleSelectItem: handleTileMenuSelect,
    isMenuVisible: menuOpen,
  } = useContextMenu(CONTEXT_TYPES.TILE, { appId: app.id, appTitle: app.title });
  // The app's windows: the mark and bar on the tile, and their part of the menu.
  const appWindowControls = useTileWindows({
    app, liveliness, hovered, menuOpen, hidden: isEditMode || dragging || stayed, onOpen,
  });

  const handleTileAction = useCallback((item) => {
    switch (item.action) {
      case MENU_ACTIONS.OPEN:
        onOpen(app, {});
        break;
      case MENU_ACTIONS.FLOAT:
        appWindowControls.float();
        break;
      case MENU_ACTIONS.PLACE_IN_LAYOUT:
        pickPlace({ kind: 'app', app }, tileRef.current);
        break;
      case MENU_ACTIONS.WINDOW:
        appWindowControls.run(item.run);
        break;
      case MENU_ACTIONS.SET_TILE_SIZE:
        onUpdateSize(app.id, `col-span-${item.cols} row-span-${item.rows}`);
        break;
      case MENU_ACTIONS.RESIZE_TILE:
        // Resize mode is handled by the desktop, which owns edit mode.
        eventBus.publish(TOPICS.TILE_LONG_PRESS, { appId: app.id });
        break;
      case MENU_ACTIONS.CONFIGURE_TILE:
        onOpen('tileconfig', {});
        break;
      case MENU_ACTIONS.CLEAR_BADGE:
        dispatch(actions.clearBadge(app.id));
        break;
      default:
        break;
    }
  }, [app, onOpen, onUpdateSize, appWindowControls]);

  // The pressed-in pose. Holding on lifts the tile (features/wm/placeDrag.js).
  const handlePointerDown = useCallback((e) => {
    // A second finger is a pinch, not a press.
    if (e.button !== 0 || e.isPrimary === false) return;
    setPressed(true);
    // Touch never moved over the tile first, so aim the tilt here.
    handlePointerMove(e);
  }, [handlePointerMove]);

  const handlePointerUp = useCallback(() => setPressed(false), []);

  const handleSizeChange = useCallback((cols, rows) => {
    onUpdateSize(app.id, `col-span-${cols} row-span-${rows}`);
  }, [onUpdateSize, app.id]);

  const handleDone = useCallback(() => {
    // The overlay, and the focused button in it, are about to go.
    tileRef.current?.querySelector('[data-tile-open]')?.focus({ preventScroll: true });
    eventBus.publish(TOPICS.TILE_EDIT_EXIT);
  }, []);

  const openMenuFromButton = useCallback((e) => {
    const r = e.currentTarget.getBoundingClientRect();
    handleTileContextMenu({
      clientX: e.clientX || r.left,
      clientY: e.clientY || r.bottom,
      preventDefault: () => e.preventDefault(),
      stopPropagation: () => e.stopPropagation(),
    });
  }, [handleTileContextMenu]);

  const showMenuButton = controls.showCornerMenu && !isEditMode;
  const menuButtonVisible = hovered || focused;

  const handleOpen = useCallback((e) => {
    if (keepsOpen(e)) {
      // The window bar would now appear under the pointer, where the next
      // click to open another would land. It waits until the pointer leaves.
      if (e.detail > 0) setStayed(true);
      onOpen(app, { keepOpen: true });
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    onOpen(app, {
      tilePosition: { x: rect.left, y: rect.top, w: rect.width, h: rect.height },
    });
  }, [onOpen, app]);

  return (
    <TileTab.Provider value={tabbable}>
    <motion.div
      ref={tileRef}
      data-tile={app.id}
      data-tile-shape={liveliness.shape}
      data-tile-liveliness={liveliness.level}
      data-controls-layout={controls.layout}
      title={tier === 0 ? app.title : undefined}
      onClick={handleOpen}
      onContextMenu={(e) => {
        // Touch long-press and Ctrl+click arrive here with the tile pressed in.
        handlePointerUp();
        if (tileRef.current.contains(e.target)) spawnBurst(...pointIn(e), 'menu');
        handleTileContextMenu(e);
      }}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={() => { handlePointerUp(); setStayed(false); }}
      onMouseDown={(e) => { if (tileRef.current.contains(e.target)) holdFocus(e); }}
      onPointerOver={(e) => setOverControl(Boolean(controlAt(e)))}
      onClickCapture={handleClickCapture}
      onPointerMove={handlePointerMove}
      onHoverStart={() => setHovered(true)}
      onHoverEnd={() => { setHovered(false); resetTilt(); }}
      onFocus={() => onFocusRequest?.()}
      data-pressed={pressed ? 'true' : undefined}
      // Metro push-in: a held tile sinks, still tilted toward the pointer.
      whileHover={tiltEnabled ? (pressed ? { scale: pressScale(px.get(), py.get()), y: 0 } : { scale: 1.03, y: -2 }) : undefined}
      animate={{ scale: !tiltEnabled ? 1 : pressed ? pressScale(px.get(), py.get()) : focused ? 1.04 : 1 }}
      transition={motionSettings.spring('fast')}
      // A group, not a button: it holds buttons of its own. The one that opens
      // the app is the first child.
      tabIndex={-1}
      role="group"
      aria-label={app.title}
      data-focused={focused ? 'true' : 'false'}
      style={{
        '--tile-zoom': zoom,
        padding: liveliness.padding,
        ...(tiltEnabled ? {
          rotateX,
          rotateY,
          transformPerspective: 700,
          transformStyle: 'preserve-3d',
        } : {}),
        opacity: dragging ? 0.35 : 1,
        // Outside the tile, so the focus ring survives overflow-hidden.
        boxShadow: focused ? '0 0 0 2px var(--theme-background), 0 0 0 4px var(--theme-accent)' : undefined,
      }}
      className={`relative ${app.size} ${app.color} overflow-hidden flex flex-col text-left text-white ${pressed ? 'cursor-grab' : 'cursor-pointer'} border border-black/20 outline-none`}
    >
      {/*
        What the keyboard and a screen reader press to open the app. It takes no
        pointer, and its click reaches the tile like any other. Only the
        selected tile's is in the tab order, so Tab does not walk the board.
      */}
      <button
        type="button"
        data-tile-open
        tabIndex={tabbable ? 0 : -1}
        aria-label={app.title}
        aria-description={[badge ? `${badge} new` : null, appWindowControls.summary].filter(Boolean).join(', ') || undefined}
        className="pointer-events-none absolute inset-0 opacity-0"
      />

      {/* Specular gloss that follows the tilt. */}
      {tiltEnabled && hovered && (
        <motion.span
          data-tile-gloss
          aria-hidden="true"
          className="pointer-events-none absolute -inset-1/4 z-[1]"
          style={{
            x: glossX,
            y: glossY,
            opacity: glossOpacity,
            background:
              'radial-gradient(closest-side, rgba(255,255,255,.55), rgba(255,255,255,.12) 55%, rgba(255,255,255,0) 75%)',
          }}
        />
      )}

      {/* The original sweep, kept for the non-tilt path. */}
      {!tiltEnabled && (
        <motion.span
          data-tile-shine
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 -right-1/3 w-1/3 bg-gradient-to-l from-white/0 via-white/40 to-white/0"
          initial={{ x: "120%" }}
          animate={{ x: hovered ? "-220%" : "120%" }}
          transition={motionSettings.spring('fast')}
        />
      )}

      {/*
        A light from the top edge. Flat colour fields read as paper; a single
        soft gradient gives the tile a face without turning it glossy, and it
        sits under the content so text keeps its contrast.
      */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1]"
        style={{
          background:
            'linear-gradient(to bottom, rgba(255,255,255,.14), rgba(255,255,255,.03) 42%, rgba(0,0,0,.10))',
        }}
      />
      {/* An inner hairline stops adjacent tiles of the same colour merging. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1]"
        style={{ boxShadow: 'inset 0 1px 0 rgba(255,255,255,.16), inset 0 -1px 0 rgba(0,0,0,.18)' }}
      />

      {/* A highlight directly under the pointer. */}
      {tiltEnabled && hovered && (
        <motion.span
          data-tile-spotlight
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1]"
          style={{
            x: spotX,
            y: spotY,
            background: 'radial-gradient(circle at center, rgba(255,255,255,.22), rgba(255,255,255,0) 38%)',
          }}
        />
      )}

      <AttentionRing active={attention} />

      {/*
        The state light lives on the frame, not in the faces, so a tile reports
        healthy / syncing / needs-you whether or not anyone wrote it a face.
      */}
      {tier > 0 && feed.data?.status && !(showMenuButton && menuButtonVisible) && (
        <span className="absolute top-2 right-2 z-[3]">
          <StatusDot status={feed.data.status} />
        </span>
      )}

      {/* Ahead of the face, so Tab reaches the bar at the top first. */}
      {appWindowControls.node}

      {/* Content sits above the tile face so the tilt reads as depth. */}
      <div
        data-tile-face
        className="relative z-[2] flex flex-col h-full min-h-0"
        style={{ zoom: faceZoom, ...(tiltEnabled ? { transform: 'translateZ(18px)' } : {}) }}
      >
        <TileContent
          app={app}
          Icon={app.icon}
          badge={badge}
          hovered={hovered}
          badgePulse={animatingBadge}
          // A face says what to do; which app it means is the tile's own.
          onQuick={(data) => onQuick?.(app.id, data)}
          focused={focused}
          liveliness={liveliness}
        />
      </div>

      {tier > 0 && !isEditMode && <LaunchHint visible={hovered && !overControl} />}

      {showMenuButton && (
        <button
          type="button"
          data-tile-control
          tabIndex={-1}
          aria-label={`Tile menu for ${app.title}`}
          title="Tile menu"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); openMenuFromButton(e); }}
          className="cursor-pointer absolute top-px right-px z-[3] p-px rounded-sm bg-black/25 hover:bg-black/50 hover:scale-125 transition"
          style={{ opacity: menuButtonVisible ? 1 : 0, pointerEvents: menuButtonVisible ? 'auto' : 'none' }}
        >
          <MoreHorizontal size={12} />
        </button>
      )}

      {bursts}
      <LaunchMark id={app.id} />

      {isEditMode && (
        <motion.div
          data-edit-overlay
          role="group"
          aria-label={`Resize ${app.title}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="absolute inset-0 z-[5] cursor-grab bg-black/50 flex flex-col items-center justify-center gap-2 p-2"
          onClick={(e) => e.stopPropagation()}
          style={{ zoom: Math.min(1, zoom) }}
        >
          <div className="text-white text-xs font-semibold mb-1">Resize Tile</div>
          <div className="grid grid-cols-3 gap-1">
            {[1, 2, 3].map((cols) =>
              [1, 2, 3].map((rows) => (
                <button
                  key={`${cols}x${rows}`}
                  tabIndex={tabbable ? 0 : -1}
                  aria-pressed={size === `col-span-${cols} row-span-${rows}`}
                  onClick={() => handleSizeChange(cols, rows)}
                  className="cursor-pointer px-2 py-1 bg-white/20 text-white text-[10px] hover:bg-white/30"
                >
                  {cols}x{rows}
                </button>
              ))
            )}
          </div>
          <button
            tabIndex={tabbable ? 0 : -1}
            onClick={handleDone}
            className="cursor-pointer px-3 py-1 bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            Done
          </button>
        </motion.div>
      )}

      <TileProgress value={liveliness.feed.detail === 'none' ? null : feed.data?.progress ?? null} />

      <ContextMenu
        // Size, badge and windows are read live: each can change while it is open.
        contextMenuState={{
          ...tileContextMenu,
          metadata: { ...tileContextMenu.metadata, size, badge, ...appWindowControls.menuMetadata },
        }}
        onClose={closeTileMenu}
        onSelectItem={(item) => {
          handleTileMenuSelect(item);
          handleTileAction(item);
        }}
      />
    </motion.div>
    </TileTab.Provider>
  );
});
