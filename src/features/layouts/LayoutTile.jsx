import React, { memo, useCallback, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { MoreHorizontal } from 'lucide-react';
import { ContextMenu } from '../../components/ContextMenu.jsx';
import { useContextMenu } from '../../hooks/useContextMenu.js';
import { useMotion } from '../../hooks/useMotion.js';
import { useKernel } from '../../kernel/index.js';
import { CONTEXT_TYPES, MENU_ACTIONS } from '../../utils/contextMenuStateMachine.js';
import { LayoutPreview } from './LayoutPreview.jsx';
import { hasSomethingToSave, openSaved, askRename, updateSaved, deleteSaved } from './layoutCommands.js';
import { describeLayout } from './layoutSnapshot.js';
import { holdFocus, keepsOpen } from '../launcher/keepOpen.js';
import { placeSnapshot } from '../snapshots/snapshotCommands.js';
import { LaunchMark } from '../launcher/LaunchFeedback.jsx';
import { pickPlace } from '../wm/placeDrag.js';
import { embedMenu } from './embedMenu.js';

/**
 * A saved layout on the start screen, beside the app tiles: it opens, moves and
 * takes the keyboard the same way they do.
 */
export const LayoutTile = memo(function LayoutTile({
  item,
  zoom = 1,
  focused = false,
  tabbable = focused,
  onFocusRequest,
  dragging = false,
}) {
  const { layout } = item;
  const tileRef = useRef(null);
  const canUpdate = useKernel(hasSomethingToSave);
  const motionSettings = useMotion();
  const animated = motionSettings.allows('tileHover');
  const summary = describeLayout(layout.desktop);

  const {
    contextMenuState,
    handleContextMenu,
    handleCloseMenu,
    handleSelectItem,
  } = useContextMenu(CONTEXT_TYPES.LAYOUT_TILE, { name: layout.name });
  // Where it can be embedded, as things stand when the menu is opened.
  const [embeds, setEmbeds] = useState([]);
  const openMenu = (e) => {
    setEmbeds(embedMenu(layout.id));
    handleContextMenu(e);
  };

  const onSelect = useCallback((menuItem) => {
    handleSelectItem(menuItem);
    switch (menuItem.action) {
      case MENU_ACTIONS.OPEN: openSaved(layout.id); break;
      // A tile on the desktop on screen, holding a copy of this layout.
      case MENU_ACTIONS.ADD_LAYOUT_TILE: placeSnapshot(layout.id); break;
      // The same, choosing where.
      case MENU_ACTIONS.PLACE_IN_LAYOUT:
        pickPlace({ kind: 'layout', entry: layout }, tileRef.current);
        break;
      case MENU_ACTIONS.RENAME_LAYOUT: askRename(layout.id); break;
      case MENU_ACTIONS.UPDATE_LAYOUT: updateSaved(layout.id); break;
      case MENU_ACTIONS.DELETE_LAYOUT: deleteSaved(layout.id); break;
      case MENU_ACTIONS.EMBED_LAYOUT: menuItem.run(); break;
      default: break;
    }
  }, [handleSelectItem, layout]);

  const onKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key !== 'Delete' && e.key !== 'F2') return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Delete') deleteSaved(layout.id);
    else askRename(layout.id);
  };

  const openMenuFromButton = (e) => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    openMenu({
      clientX: e.clientX || r.left,
      clientY: e.clientY || r.bottom,
      preventDefault: () => e.preventDefault(),
      stopPropagation: () => e.stopPropagation(),
    });
  };

  return (
    <motion.div
      ref={tileRef}
      data-tile={item.id}
      data-layout-tile={layout.id}
      data-focused={focused ? 'true' : 'false'}
      role="group"
      aria-label={`${layout.name}, saved layout`}
      tabIndex={-1}
      title={`Open the layout “${layout.name}”: ${summary}`}
      onClick={(e) => openSaved(layout.id, { keepOpen: keepsOpen(e) })}
      onMouseDown={holdFocus}
      onContextMenu={openMenu}
      onKeyDown={onKeyDown}
      onFocus={() => onFocusRequest?.()}
      whileHover={animated ? { scale: 1.03, y: -2 } : undefined}
      whileTap={animated ? { scale: 0.97 } : undefined}
      animate={{ scale: animated && focused ? 1.04 : 1 }}
      transition={motionSettings.spring('fast')}
      className={`group relative ${item.size} ${item.color} overflow-hidden flex flex-col text-white cursor-pointer border border-white/25 outline-none`}
      style={{
        opacity: dragging ? 0.35 : 1,
        boxShadow: focused ? '0 0 0 2px var(--theme-background), 0 0 0 4px var(--theme-accent)' : undefined,
      }}
    >
      {/* What the keyboard and a screen reader press; its click reaches the tile. */}
      <button
        type="button"
        data-tile-open
        tabIndex={tabbable ? 0 : -1}
        aria-label={`Open layout ${layout.name}`}
        aria-description={summary}
        aria-keyshortcuts="F2 Delete"
        className="pointer-events-none absolute inset-0 opacity-0"
      />
      <div className="flex-1 min-h-0 p-1.5 pb-0.5">
        <LayoutPreview desktop={layout.desktop} />
      </div>
      <div className="shrink-0 px-2 pb-1 leading-tight truncate font-semibold" style={{ fontSize: 11 * Math.max(0.85, Math.min(zoom, 1.4)) }}>
        {layout.name}
      </div>
      <button
        type="button"
        data-tile-control
        tabIndex={-1}
        aria-label={`Layout menu for ${layout.name}`}
        title="Layout menu"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={openMenuFromButton}
        className="cursor-pointer absolute top-px right-px z-[3] p-px rounded-sm bg-black/55 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100 hover:bg-black/80"
      >
        <MoreHorizontal size={12} />
      </button>
      <LaunchMark id={item.id} />
      <ContextMenu
        contextMenuState={{
          ...contextMenuState,
          metadata: { name: layout.name, canSaveLayout: canUpdate, embedMenu: embeds },
        }}
        onClose={handleCloseMenu}
        onSelectItem={onSelect}
      />
    </motion.div>
  );
});

export default LayoutTile;
