import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StartBar } from '../features/launcher/StartBar.jsx';
import { Tile } from './Tile.jsx';
import { ContextMenu } from './ContextMenu.jsx';
import { CursorGlyph } from './CursorGlyph.jsx';
import { useContextMenu } from '../hooks/useContextMenu.js';
import { useGridNavigation } from '../hooks/useGridNavigation.js';
import { useTileZoom, ZOOM_STEP } from '../hooks/useTileZoom.js';
import { useTileDrag } from '../hooks/useTileDrag.js';
import { DragOverlay } from './DragOverlay.jsx';
import * as boards from '../features/tiles/tileBoard.js';
import { read, write } from '../services/persistence.js';
import { CONTEXT_TYPES, MENU_ACTIONS } from '../utils/contextMenuStateMachine.js';
import eventBus, { TOPICS } from '../utils/eventBus.js';
import { createDesktopFolder } from '../features/apps/filesModel.js';
import { runQuickAction } from '../features/apps/intents.js';
import { store } from '../kernel/index.js';
import { LayoutTile } from '../features/layouts/LayoutTile.jsx';
import { askSave, hasSomethingToSave, openSaved } from '../features/layouts/layoutCommands.js';
import { useSavedLayouts } from '../features/layouts/savedLayouts.js';
import { keepsOpen } from '../features/launcher/keepOpen.js';
import { askAdd } from '../features/snapshots/snapshotCommands.js';
import { usePlaceHold, pickPlace } from '../features/wm/placeDrag.js';

/** Topic the launcher-scope pan bindings publish on. */
export const LAUNCHER_PAN = 'launcher.pan';

/** Topic the launcher-scope zoom bindings publish on. */
export const LAUNCHER_ZOOM = 'launcher.zoom';

// Cell size at 100% zoom.
const ROW_HEIGHT = 96;
const COL_WIDTH = 168;

/**
 * The start screen.
 *
 * Tiles fill downward and the board grows to the right, the way the Metro start
 * screen worked: a fixed number of rows sized to the window, columns added as
 * needed, and horizontal scrolling to reach them.
 *
 * Typing filters the board — no need to click into a search field first — and
 * the arrow keys move a selection so the whole screen is reachable without a
 * mouse.
 */
export const DesktopGrid = memo(function DesktopGrid({
  apps,
  badges,
  onOpen,
  onQuick,
  tileEditMode,
  tileSizes,
  onUpdateTileSize,
  animatingBadge,
  onShowAll,
}) {
  const [query, setQuery] = useState('');
  const [board, setBoard] = useState({ height: 0, gap: 8 });
  const scrollRef = useRef(null);
  const gridRef = useRef(null);
  const searchRef = useRef(null);
  const [zoom, setZoom] = useTileZoom(scrollRef, gridRef);

  /** direction: 1 in, -1 out, 0 back to 100%. */
  const stepZoom = useCallback((direction) => {
    setZoom((z) => (direction ? z + direction * ZOOM_STEP : 1));
  }, [setZoom]);

  useEffect(() => eventBus.subscribe(LAUNCHER_ZOOM, ({ direction }) => stepZoom(direction)), [stepZoom]);

  const {
    contextMenuState: desktopContextMenu,
    handleContextMenu: handleDesktopContextMenu,
    handleCloseMenu: closeDesktopMenu,
    handleSelectItem: handleDesktopMenuSelect,
  } = useContextMenu(CONTEXT_TYPES.DESKTOP);

  const handleDesktopAction = useCallback((item) => {
    switch (item.action) {
      case MENU_ACTIONS.REFRESH:
        window.location.reload();
        break;
      case MENU_ACTIONS.SETTINGS:
        eventBus.publish(TOPICS.APP_LAUNCH, { appId: 'settings' });
        break;
      case MENU_ACTIONS.NEW_FOLDER:
        // Made in the Files app's Desktop folder, which then shows it.
        runQuickAction('files', { action: 'reveal', path: 'desktop', name: createDesktopFolder() });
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
  }, []);

  // Saved layouts are tiles too, after the manner of the apps.
  const layouts = useSavedLayouts();
  const layoutTiles = useMemo(() => layouts.map((entry) => ({
    id: `layout:${entry.id}`,
    title: entry.name,
    layout: entry,
    size: 'col-span-1 row-span-1',
    color: 'bg-slate-800',
  })), [layouts]);
  const tiles = useMemo(() => [...layoutTiles, ...apps], [layoutTiles, apps]);

  /** Filter on title and id, so "calc" and "taskmgr" both work. */
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tiles;
    // A layout's id means nothing to anyone; only its name is matched.
    return tiles.filter((a) => a.title.toLowerCase().includes(q) || (!a.layout && a.id.toLowerCase().includes(q)));
  }, [tiles, query]);

  // The board's order, persisted so it survives reopening. Layouts lead it.
  const arrange = useCallback((saved) => boards.reconcile(
    saved, apps.map((a) => a.id), layoutTiles.map((a) => a.id),
  ), [apps, layoutTiles]);
  const [order, setOrder] = useState(() => arrange(read('tileBoard')));
  useEffect(() => { write('tileBoard', order); }, [order]);

  /* What the grid draws: the tiles in board order, or just the matches. */
  const shownApps = useMemo(() => {
    const byId = new Map(tiles.map((a) => [a.id, a]));
    const matches = query.trim() ? new Set(visible.map((a) => a.id)) : byId;
    return arrange(order).filter((id) => matches.has(id)).map((id) => byId.get(id));
  }, [tiles, arrange, order, query, visible]);

  const sizeOf = useCallback(
    (appId) => tileSizes[appId] || tiles.find((a) => a.id === appId)?.size,
    [tiles, tileSizes],
  );

  // Holding a tile places it on the desktop; moving first reorders (below).
  const itemFor = useCallback((id) => {
    const tile = tiles.find((a) => a.id === id);
    if (!tile) return null;
    return tile.layout ? { kind: 'layout', entry: tile.layout } : { kind: 'app', app: tile };
  }, [tiles]);
  usePlaceHold(scrollRef, itemFor);

  const drag = useTileDrag(gridRef, {
    enabled: !query.trim(),
    onReorder: (from, to, side) => setOrder((current) => boards.move(arrange(current), from, to, side)),
  });

  const activate = useCallback((app, _index, e) => {
    const keepOpen = keepsOpen(e);
    if (app.layout) {
      openSaved(app.layout.id, { keepOpen });
      return;
    }
    if (keepOpen) {
      onOpen(app, { keepOpen });
      return;
    }
    const el = gridRef.current?.querySelector(`[data-tile="${app.id}"]`);
    const rect = el?.getBoundingClientRect();
    onOpen(app, rect ? { tilePosition: { x: rect.left, y: rect.top, w: rect.width, h: rect.height } } : {});
  }, [onOpen]);

  const { activeIndex, select, handleKey, reset } = useGridNavigation({
    items: shownApps,
    containerRef: gridRef,
    onActivate: activate,
  });

  /*
   * Rows are sized to the board itself, not to the window.
   *
   * Measuring the outer container counted the search bar as usable height, so
   * a short window kept a row count it could not fit and the tiles spilled out
   * of a box that clips vertically — which looked like tiles overlapping. The
   * observer now watches the grid element, and the row count is derived from
   * the height that element actually has, less its padding, and the zoom.
   */
  useEffect(() => {
    const el = gridRef.current;
    if (!el) return undefined;
    const measure = () => {
      const style = getComputedStyle(el);
      const gap = parseFloat(style.rowGap) || 8;
      const padding = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
      const height = el.clientHeight - padding;
      if (height <= 0) return;
      setBoard((prev) => (prev.height === height && prev.gap === gap ? prev : { height, gap }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [visible.length]);

  // A single row never grows past the board, however far in the zoom goes.
  const rowHeight = Math.min(Math.round(ROW_HEIGHT * zoom), board.height || Infinity);
  const colWidth = Math.round(COL_WIDTH * zoom);
  const rows = board.height
    ? Math.max(1, Math.floor((board.height + board.gap) / (rowHeight + board.gap)))
    : 6;

  /*
   * A tile can ask for more rows than the board has. Left alone, the grid
   * invents implicit rows to hold it and the whole column overflows; clamping
   * the span keeps every tile inside the board at any height.
   */
  const fitSpan = useCallback((size) => {
    const rowSpan = Number(/row-span-(\d+)/.exec(size)?.[1] || 1);
    if (rowSpan <= rows) return size;
    return size.replace(/row-span-\d+/, `row-span-${Math.max(1, rows)}`);
  }, [rows]);

  /** Pan the board by most of a screenful, for boards wider than the window. */
  const pan = useCallback((direction) => {
    const el = gridRef.current;
    if (!el) return;
    // Script scrolling does not read the CSS override for reduced motion.
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: direction * Math.max(200, el.clientWidth * 0.8), behavior: still ? 'auto' : 'smooth' });
  }, []);

  // $mod+Left/Right pan while the board is up; the launcher scope shadows the
  // window-snapping those chords do on the desktop, which is meaningless here.
  useEffect(() => eventBus.subscribe(LAUNCHER_PAN, ({ direction }) => pan(direction)), [pan]);

  /*
   * Type-to-filter. A printable key anywhere on the board starts a search
   * without the user having to aim at the field first; Backspace trims it and
   * Escape clears it before the launcher itself closes.
   */
  const onKeyDown = useCallback((e) => {
    // Ctrl+Enter (Cmd on a Mac) opens and stays: a tile, or the filter's first.
    const stay = e.key === 'Enter' && keepsOpen(e) && !e.altKey;
    if (!stay && (e.ctrlKey || e.metaKey || e.altKey)) return;
    // Arrows, Enter and Space belong to a focused control, not the board.
    if (e.key !== 'Escape' && e.target.closest?.('[data-zoom-controls], [data-start-help], [data-tile-control], [data-round-button], [data-edit-overlay]')) return;

    if (stay) {
      // Also keeps a focused button from clicking itself. A held key is one launch.
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) handleKey(e);
      return;
    }

    // Shift+Enter places the chosen tile in the layout, as holding it does.
    if (e.key === 'Enter' && e.shiftKey && !tileEditMode) {
      const chosen = shownApps[Math.max(0, activeIndex)];
      if (!chosen) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) pickPlace(itemFor(chosen.id), gridRef.current?.querySelector(`[data-tile="${chosen.id}"]`));
      return;
    }

    // Escape leaves tile resizing before it does anything to the start screen.
    if (e.key === 'Escape' && tileEditMode) {
      e.preventDefault();
      e.stopPropagation();
      e.target.closest?.('[data-tile]')?.querySelector('[data-tile-open]')?.focus({ preventScroll: true });
      eventBus.publish(TOPICS.TILE_EDIT_EXIT);
      return;
    }

    // Panning is separate from moving the selection: it shows what has been
    // pushed off to the right without changing what is selected.
    if (e.key === 'PageDown') { e.preventDefault(); e.stopPropagation(); pan(1); return; }
    if (e.key === 'PageUp') { e.preventDefault(); e.stopPropagation(); pan(-1); return; }

    if (handleKey(e)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    const typingInSearch = e.target === searchRef.current;

    if (e.key === 'Escape' && query) {
      // Clear the filter first; a second Escape closes the launcher.
      e.preventDefault();
      e.stopPropagation();
      setQuery('');
      reset();
      return;
    }

    if (e.key === 'Backspace' && !typingInSearch && query) {
      e.preventDefault();
      setQuery((q) => q.slice(0, -1));
      return;
    }

    if (!typingInSearch && e.key.length === 1 && /\S/.test(e.key)) {
      e.preventDefault();
      setQuery((q) => q + e.key);
      searchRef.current?.focus();
    }
  }, [handleKey, query, reset, pan, tileEditMode, shownApps, activeIndex, itemFor]);

  return (
    <div
      ref={scrollRef}
      className="absolute inset-0 flex flex-col outline-none"
      onContextMenu={(e) => handleDesktopContextMenu(e, { canSaveLayout: hasSomethingToSave(store.getState()) })}
      onKeyDown={onKeyDown}
      tabIndex={-1}
      data-launcher-grid
      role="group"
      aria-label="Start screen"
    >
      <span className="sr-only" role="status">
        {query ? `${visible.length} ${visible.some((a) => a.layout)
          ? (visible.length === 1 ? 'tile matches' : 'tiles match')
          : (visible.length === 1 ? 'app matches' : 'apps match')}` : ''}
      </span>
      <StartBar
        query={query}
        onQuery={setQuery}
        onClear={() => { setQuery(''); reset(); }}
        inputRef={searchRef}
        count={query ? `${visible.length} of ${tiles.length}` : `${apps.length} apps`}
        zoom={zoom}
        onZoom={setZoom}
        onStep={stepZoom}
        onShowAll={onShowAll}
      />

      {visible.length === 0 ? (
        <div className="flex-1 grid place-items-center">
          <div className="text-center">
            <div className="font-medium mb-1" style={{ color: 'var(--theme-text)' }}>
              Nothing matches “{query}”
            </div>
            <div className="text-[12px]" style={{ color: 'var(--theme-text-muted)' }}>
              Press Escape to clear the filter.
            </div>
          </div>
        </div>
      ) : (
        <div
          ref={gridRef}
          // The top padding, taken back by the margin, keeps the selected tile's
          // ring from being clipped without moving any tile.
          className="flex-1 min-h-0 overflow-x-auto overflow-y-hidden px-4 pt-1.5 -mt-1.5 pb-4 grid"
          style={{
            // Fill down the rows, then start a new column to the right.
            gridAutoFlow: 'column',
            gridTemplateRows: `repeat(${rows}, ${rowHeight}px)`,
            gridAutoColumns: `minmax(${colWidth}px, auto)`,
            justifyContent: 'start',
            // One finger still pans natively; pinching is ours, not the page's.
            touchAction: 'pan-x',
            // Dragging a tile must not sweep up the text on the ones it passes.
            userSelect: 'none',
            gap: 'var(--theme-tile-gap)',
            alignContent: 'start',
          }}
        >
          {shownApps.map((app, i) => {
            const size = sizeOf(app.id);
            if (app.layout) {
              return (
                <LayoutTile
                  key={app.id}
                  item={app}
                  zoom={zoom}
                  dragging={drag?.from === app.id}
                  focused={i === activeIndex}
                  tabbable={i === Math.max(0, activeIndex)}
                  onFocusRequest={() => select(i)}
                />
              );
            }
            return (
              <Tile
                key={app.id}
                dragging={drag?.from === app.id}
                app={{ ...app, size: fitSpan(size) }}
                badge={(badges && badges[app.id]) || 0}
                zoom={zoom}
                colWidth={colWidth}
                rowHeight={rowHeight}
                gap={board.gap}
                size={size}
                onOpen={onOpen}
                onQuick={onQuick}
                isEditMode={tileEditMode}
                onUpdateSize={onUpdateTileSize}
                animatingBadge={animatingBadge === app.id}
                focused={i === activeIndex}
                tabbable={i === Math.max(0, activeIndex)}
                onFocusRequest={() => select(i)}
              />
            );
          })}
        </div>
      )}

      <CursorGlyph boardRef={scrollRef} />

      <DragOverlay drag={drag} app={drag && shownApps.find((a) => a.id === drag.from)} />

      <ContextMenu
        contextMenuState={desktopContextMenu}
        onClose={closeDesktopMenu}
        onSelectItem={(item) => {
          handleDesktopMenuSelect(item);
          handleDesktopAction(item);
        }}
      />
    </div>
  );
});
