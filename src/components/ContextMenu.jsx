import React, { useState, useEffect, useLayoutEffect, useRef, useId, memo } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { isMenuVisible, constrainPosition, getMenuItems, CONTEXT_TYPES } from '../utils/contextMenuStateMachine.js';

const KINDS = {
  [CONTEXT_TYPES.DESKTOP]: 'Desktop',
  [CONTEXT_TYPES.TASKBAR]: 'Taskbar',
  [CONTEXT_TYPES.BROWSER]: 'Page',
  [CONTEXT_TYPES.BROWSER_LINK]: 'Link',
};

/** What a screen reader calls the menu: the thing it acts on. */
const menuName = ({ contextType, metadata }) =>
  `${metadata?.appTitle || metadata?.name || KINDS[contextType] || 'Window'} menu`;

/**
 * Context Menu Component
 *
 * Portalled into document.body: a menu rendered inside the element it acts on
 * is clipped by that element's overflow, and positioned against it rather than
 * the viewport as soon as it is transformed (every tilting tile is).
 *
 * An item with a `submenu` array opens those items beside it, to any depth.
 * A `disabled` one can be reached and read but not chosen; `note` says why.
 *
 * Arrows, Home, End, Enter, Space and Escape work while it is open; Right opens
 * a submenu, Left or Escape closes just that submenu.
 */
export const ContextMenu = memo(function ContextMenu({ contextMenuState, onClose, onSelectItem }) {
  if (!isMenuVisible(contextMenuState)) return null;
  const items = getMenuItems(contextMenuState);
  if (items.length === 0) return null;

  return createPortal(
    // Keyed by opening, so highlight and measurement start fresh each time.
    <MenuTree
      key={contextMenuState.timestamp}
      x={contextMenuState.x}
      y={contextMenuState.y}
      items={items}
      label={menuName(contextMenuState)}
      onClose={onClose}
      onSelectItem={onSelectItem}
    />,
    document.body,
  );
});

/*
 * React events bubble through a portal to the component that rendered it, so
 * without this a click in a tile's menu would also open the tile.
 */
const contain = (e) => e.stopPropagation();

/** How long a pointer heading for a submenu may linger over other items. */
const AIM_GRACE = 300;
/** Leeway above and below the submenu for that heading. */
const AIM_SLACK = 20;
const EDGE = 8;
const OVERLAP = 2;

const actionable = (items) => items.filter((item) => item.type !== 'separator');

/**
 * Whether a pointer that went from `from` to `to` is on its way to `rect`: it
 * stayed inside the triangle between where it was and the rectangle's near side.
 */
function headingFor(from, to, rect) {
  const nearX = from.x < rect.left + rect.width / 2 ? rect.left : rect.right;
  const top = { x: nearX, y: rect.top - AIM_SLACK };
  const bottom = { x: nearX, y: rect.bottom + AIM_SLACK };
  const side = (a, b) => (to.x - b.x) * (a.y - b.y) - (a.x - b.x) * (to.y - b.y);
  const sides = [side(from, top), side(top, bottom), side(bottom, from)];
  return sides.every((s) => s >= 0) || sides.every((s) => s <= 0);
}

/** Beside the parent item: to the right, or to the left if that runs off screen. */
function besideItem(panel, parent, item) {
  const { offsetWidth: width, offsetHeight: height } = panel;
  let x = parent.offsetLeft + parent.offsetWidth - OVERLAP;
  if (x + width + EDGE > window.innerWidth) x = parent.offsetLeft - width + OVERLAP;
  // Level the first row with the parent item: 4px of padding and the border.
  const y = parent.offsetTop + parent.clientTop + item.offsetTop - parent.scrollTop - 5;
  return {
    x: Math.max(EDGE, x),
    y: Math.max(EDGE, Math.min(y, window.innerHeight - height - EDGE)),
  };
}

function MenuTree({ x, y, items, label, onClose, onSelectItem }) {
  const baseId = useId();
  /** Panel element per level; the root is level 0. */
  const panels = useRef([]);
  /** Per level, which item's submenu is open. */
  const [expanded, setExpanded] = useState([]);
  /** The highlighted item, which is also where the keyboard is. */
  const [cursor, setCursor] = useState({ level: 0, index: -1 });
  // Whatever had focus before the menu took it.
  const [returnTo] = useState(() => document.activeElement);
  /** Recent pointer positions, oldest first. */
  const trail = useRef([]);
  const pending = useRef(0);

  const menus = [{ items, id: `${baseId}menu` }];
  for (let level = 0; level < expanded.length; level += 1) {
    const parent = actionable(menus[level].items)[expanded[level]];
    if (!parent?.submenu) break;
    menus.push({
      items: parent.submenu,
      id: `${baseId}${parent.id}-menu`,
      labelledBy: `${baseId}${parent.id}`,
    });
  }
  const rows = menus.map((menu) => actionable(menu.items));

  useLayoutEffect(() => {
    const panel = panels.current[cursor.level];
    if (!panel) return;
    const item = panel.querySelectorAll('[data-menu-item]')[cursor.index];
    if (item) item.focus({ preventScroll: true });
    // Nothing highlighted: only take focus if no panel holds it.
    else if (!panels.current.some((p) => p?.contains(document.activeElement))) {
      panel.focus({ preventScroll: true });
    }
  }, [cursor, menus.length, items.length]);

  useEffect(() => () => clearTimeout(pending.current), []);

  const restoreFocus = () => {
    if (returnTo?.isConnected) returnTo.focus?.({ preventScroll: true });
  };
  const dismiss = () => { restoreFocus(); onClose(); };

  /** Highlight an item, closing whatever hung below its level. */
  const go = (level, index) => {
    setExpanded((open) => (open.length > level ? open.slice(0, level) : open));
    setCursor({ level, index });
  };

  const openSubmenu = (level, index, enter) => {
    setExpanded((open) => [...open.slice(0, level), index]);
    setCursor(enter ? { level: level + 1, index: 0 } : { level, index });
  };

  const closeSubmenu = () => {
    const level = expanded.length - 1;
    go(level, expanded[level]);
  };

  /** Choose an item: by key (`enter`) a submenu takes the highlight with it. */
  const activate = (level, index, enter) => {
    clearTimeout(pending.current);
    const item = rows[level]?.[index];
    if (!item || item.disabled) return;
    if (item.submenu) {
      openSubmenu(level, index, enter);
      return;
    }
    // Before the action, so one that opens a window can take focus from here.
    restoreFocus();
    onSelectItem(item);
  };

  const hover = (level, index, hasSubmenu) => {
    setExpanded((open) => {
      if (hasSubmenu) return open[level] === index ? open : [...open.slice(0, level), index];
      return open.length > level ? open.slice(0, level) : open;
    });
    setCursor((at) => (at.level === level && at.index === index ? at : { level, index }));
  };

  const point = (level, index, e) => {
    clearTimeout(pending.current);
    const hasSubmenu = Boolean(rows[level][index].submenu) && !rows[level][index].disabled;
    const submenu = panels.current[level + 1];
    if (submenu && expanded[level] !== index) {
      const to = { x: e.clientX, y: e.clientY };
      const from = trail.current.find((p) => p.x !== to.x || p.y !== to.y);
      // Cutting across other items on the way to the submenu must not close it.
      if (from && headingFor(from, to, submenu.getBoundingClientRect())) {
        pending.current = setTimeout(() => hover(level, index, hasSubmenu), AIM_GRACE);
        return;
      }
    }
    hover(level, index, hasSubmenu);
  };

  const leave = (level) => {
    clearTimeout(pending.current);
    // The parent of an open submenu stays lit.
    if (expanded.length > level) return;
    setCursor((at) => (at.level === level ? { level, index: -1 } : at));
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const level = Math.min(cursor.level, rows.length - 1);
      const { index } = cursor;
      const move = (to) => go(level, (to + rows[level].length) % rows[level].length);
      const handlers = {
        ArrowDown: () => move(index + 1),
        ArrowUp: () => move(index < 0 ? -1 : index - 1),
        Home: () => move(0),
        End: () => move(-1),
        ArrowRight: () => rows[level][index]?.submenu && !rows[level][index].disabled
          && openSubmenu(level, index, true),
        ArrowLeft: () => expanded.length && closeSubmenu(),
        Enter: () => activate(level, index, true),
        ' ': () => activate(level, index, true),
        Escape: () => (expanded.length ? closeSubmenu() : dismiss()),
        Tab: dismiss,
      };
      const handler = handlers[e.key];
      if (!handler) return;
      // Capture phase: the menu takes the key before the board or the desktop
      // keymap, so Escape closes the menu and leaves the start screen up.
      e.preventDefault();
      e.stopImmediatePropagation();
      clearTimeout(pending.current);
      handler();
    };
    const onPointerDown = (e) => {
      if (!panels.current.some((panel) => panel?.contains(e.target))) onClose();
    };

    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  });

  return menus.map((menu, level) => (
    <MenuPanel
      key={menu.id}
      id={menu.id}
      labelledBy={menu.labelledBy}
      label={menu.labelledBy ? undefined : label}
      panelRef={(el) => { panels.current[level] = el; }}
      place={(el) => {
        if (level === 0) {
          return constrainPosition(x, y, el.offsetWidth || 240, el.offsetHeight || 300);
        }
        const parent = panels.current[level - 1];
        return besideItem(el, parent, parent.querySelectorAll('[data-menu-item]')[expanded[level - 1]]);
      }}
      placeKey={`${x},${y},${menu.items.length}`}
      onPointerMoveCapture={(e) => {
        trail.current = [...trail.current.slice(-3), { x: e.clientX, y: e.clientY }];
      }}
      onMouseEnter={() => clearTimeout(pending.current)}
      onMouseLeave={() => leave(level)}
    >
      {menu.items.map((item) => {
        if (item.type === 'separator') {
          return (
            <div
              key={item.id}
              role="separator"
              className="my-1 border-t"
              style={{ borderColor: 'var(--theme-border)' }}
            />
          );
        }

        const index = rows[level].indexOf(item);
        const active = cursor.level === level && cursor.index === index;
        const checkable = item.checked !== undefined;
        const open = Boolean(item.submenu) && expanded[level] === index;

        return (
          <button
            key={item.id}
            id={`${baseId}${item.id}`}
            type="button"
            data-menu-item
            data-menu-active={active || undefined}
            role={checkable ? 'menuitemradio' : 'menuitem'}
            aria-checked={checkable ? item.checked : undefined}
            // Not `disabled`, which the keyboard could not reach to hear why.
            aria-disabled={item.disabled || undefined}
            aria-haspopup={item.submenu ? 'menu' : undefined}
            aria-expanded={item.submenu ? open : undefined}
            aria-controls={open ? `${baseId}${item.id}-menu` : undefined}
            tabIndex={-1}
            // A click with no button behind it (assistive tech) is a key press.
            onClick={(e) => activate(level, index, e.detail === 0)}
            onMouseEnter={(e) => point(level, index, e)}
            onMouseMove={(e) => point(level, index, e)}
            className="cursor-pointer aria-disabled:cursor-not-allowed w-full px-3 py-1.5 text-left text-sm font-medium flex items-center gap-2 outline-none whitespace-nowrap"
            style={item.disabled ? {
              backgroundColor: active ? 'color-mix(in srgb, var(--theme-text) 12%, transparent)' : 'transparent',
              color: 'var(--theme-text-muted)',
            } : {
              backgroundColor: active
                ? 'var(--theme-accent)'
                : open ? 'color-mix(in srgb, var(--theme-accent) 30%, transparent)' : 'transparent',
              color: active ? 'var(--theme-accent-text)' : 'var(--theme-text)',
            }}
          >
            <span aria-hidden="true" className="w-5 text-center opacity-80 flex-shrink-0">{item.icon}</span>
            <span className="flex-1">
              {item.label}
              {item.note && <span className="block text-[11px] font-normal">{item.note}</span>}
            </span>
            {checkable && <span aria-hidden="true" className="w-3">{item.checked ? '✓' : ''}</span>}
            {item.submenu && <span aria-hidden="true" className="w-3">▸</span>}
          </button>
        );
      })}
    </MenuPanel>
  ));
}

/** One list of items, fixed wherever `place` puts it. */
function MenuPanel({ id, labelledBy, label, panelRef, place, placeKey, children, ...handlers }) {
  const ref = useRef(null);
  const [position, setPosition] = useState({ x: 0, y: 0 });

  // offsetWidth/Height ignore the entry animation's scale.
  useLayoutEffect(() => {
    setPosition(place(ref.current));
    // `place` is new on every render; only `placeKey` moves a panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeKey]);

  return (
    <motion.div
      ref={(el) => { ref.current = el; panelRef(el); }}
      id={id}
      role="menu"
      aria-labelledby={labelledBy}
      aria-label={label}
      tabIndex={-1}
      initial={{ opacity: 0, scale: 0.95, y: -4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 400, damping: 30, mass: 0.8 }}
      onClick={contain}
      onDoubleClick={contain}
      onMouseDown={contain}
      onPointerDown={contain}
      onPointerUp={contain}
      onPointerMove={contain}
      onFocus={contain}
      onBlur={contain}
      onKeyDown={(e) => { if (!e.ctrlKey && !e.metaKey && !e.altKey) e.stopPropagation(); }}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
      className="fixed z-[9999] min-w-[200px] max-h-[calc(100vh-16px)] overflow-y-auto py-1 border shadow-xl outline-none font-sans"
      style={{
        left: `${position.x}px`,
        top: `${position.y}px`,
        backgroundColor: 'var(--theme-surface)',
        borderColor: 'var(--theme-border)',
        borderRadius: 'var(--theme-radius-sm)',
      }}
      {...handlers}
    >
      {children}
    </motion.div>
  );
}

ContextMenu.displayName = 'ContextMenu';

export default ContextMenu;
