import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, Minus, Plus, Search, X } from 'lucide-react';
import { RoundButton } from '../features/launcher/AppList.jsx';
import { Tile } from './Tile.jsx';
import { ContextMenu } from './ContextMenu.jsx';
import { CursorGlyph } from './CursorGlyph.jsx';
import { useContextMenu } from '../hooks/useContextMenu.js';
import { useGridNavigation } from '../hooks/useGridNavigation.js';
import { useTileZoom, MIN_ZOOM, MAX_ZOOM, ZOOM_STEP } from '../hooks/useTileZoom.js';
import { useTileDrag } from '../hooks/useTileDrag.js';
import { DragOverlay } from './DragOverlay.jsx';
import * as boards from '../features/tiles/tileBoard.js';
import { read, write } from '../services/persistence.js';
import { CONTEXT_TYPES, MENU_ACTIONS } from '../utils/contextMenuStateMachine.js';
import eventBus, { TOPICS } from '../utils/eventBus.js';
import { createDesktopFolder } from '../features/apps/filesModel.js';
import { runQuickAction } from '../features/apps/intents.js';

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
      default:
        break;
    }
  }, []);

  /** Filter on title and id, so "calc" and "taskmgr" both work. */
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter((a) => a.title.toLowerCase().includes(q) || a.id.toLowerCase().includes(q));
  }, [apps, query]);

  // The board's order, persisted so it survives reopening.
  const [layout, setLayout] = useState(() => boards.reconcile(read('tileBoard'), apps.map((a) => a.id)));
  useEffect(() => { write('tileBoard', layout); }, [layout]);

  /* What the grid draws: the apps in board order, or just the matches. */
  const shownApps = useMemo(() => {
    const byId = new Map(apps.map((a) => [a.id, a]));
    const matches = query.trim() ? new Set(visible.map((a) => a.id)) : byId;
    return layout.filter((id) => matches.has(id)).map((id) => byId.get(id));
  }, [apps, layout, query, visible]);

  const sizeOf = useCallback(
    (appId) => tileSizes[appId] || apps.find((a) => a.id === appId)?.size,
    [apps, tileSizes],
  );

  const drag = useTileDrag(gridRef, {
    enabled: !query.trim(),
    onReorder: (from, to, side) => setLayout((current) => boards.move(current, from, to, side)),
  });

  const activate = useCallback((app) => {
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
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Arrows, Enter and Space belong to a focused zoom control, not the board.
    if (e.key !== 'Escape' && e.target.closest?.('[data-zoom-controls], [data-tile-control], [data-round-button], [data-edit-overlay]')) return;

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
  }, [handleKey, query, reset, pan, tileEditMode]);

  return (
    <div
      ref={scrollRef}
      className="absolute inset-0 flex flex-col outline-none"
      onContextMenu={(e) => handleDesktopContextMenu(e)}
      onKeyDown={onKeyDown}
      tabIndex={-1}
      data-launcher-grid
      role="group"
      aria-label="Start screen"
    >
      <span className="sr-only" role="status">
        {query ? `${visible.length} ${visible.length === 1 ? 'app matches' : 'apps match'}` : ''}
      </span>
      {/* Search bar. Always present so the affordance is visible, but it does
          not need focus for typing to reach it. */}
      <div className="shrink-0 px-4 pt-3 pb-2 flex items-center gap-2">
        {onShowAll && <RoundButton icon={<ArrowDown size={14} />} label="All apps" onClick={onShowAll} />}
        <div
          data-filter-box
          className="flex items-center gap-2 px-2.5 py-1.5 border w-full max-w-xs"
          style={{
            borderColor: query ? 'var(--theme-accent)' : 'var(--theme-border)',
            backgroundColor: 'var(--theme-surface)',
            borderRadius: 'var(--theme-radius-sm)',
          }}
        >
          <Search size={13} style={{ color: 'var(--theme-text-muted)' }} />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type to filter apps"
            aria-label="Filter apps"
            spellCheck={false}
            className="bg-transparent outline-none text-[12px] w-full"
            style={{ color: 'var(--theme-text)' }}
          />
          {query && (
            <button onClick={() => { setQuery(''); reset(); }} aria-label="Clear filter">
              <X size={12} style={{ color: 'var(--theme-text-muted)' }} />
            </button>
          )}
        </div>
        <span className="text-[11px] min-w-0 truncate" style={{ color: 'var(--theme-text-muted)' }}>
          {query ? `${visible.length} of ${apps.length}` : `${apps.length} apps`}
          <span className="ml-2 app-hide-sm">· arrows to move, Enter to open, PageUp/PageDown to pan</span>
        </span>
        <div
          data-zoom-controls
          role="group"
          aria-label="Tile zoom"
          className="ml-auto shrink-0 flex items-center gap-1 px-1 py-1 border"
          style={{
            borderColor: 'var(--theme-border)',
            backgroundColor: 'var(--theme-surface)',
            borderRadius: 'var(--theme-radius-sm)',
            color: 'var(--theme-text)',
          }}
        >
          <button
            type="button"
            className="p-1 cursor-zoom-out disabled:cursor-not-allowed disabled:opacity-40"
            onClick={() => stepZoom(-1)}
            disabled={zoom <= MIN_ZOOM}
            aria-label="Zoom out"
          >
            <Minus size={12} />
          </button>
          <input
            type="range"
            className="w-24 cursor-ew-resize"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.05}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            aria-label="Tile zoom level"
            aria-valuetext={`${Math.round(zoom * 100)}%`}
            style={{ accentColor: 'var(--theme-accent)' }}
          />
          <button
            type="button"
            className="p-1 cursor-zoom-in disabled:cursor-not-allowed disabled:opacity-40"
            onClick={() => stepZoom(1)}
            disabled={zoom >= MAX_ZOOM}
            aria-label="Zoom in"
          >
            <Plus size={12} />
          </button>
          <button
            type="button"
            // At 100% there is nothing to reset. Not “disabled”, which would drop keyboard focus.
            className={`w-11 text-[11px] tabular-nums ${zoom === 1 ? 'cursor-default' : 'cursor-pointer'}`}
            aria-disabled={zoom === 1 || undefined}
            onClick={() => stepZoom(0)}
            aria-label="Reset zoom to 100%"
            title="Reset zoom"
          >
            {Math.round(zoom * 100)}%
          </button>
        </div>
      </div>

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
