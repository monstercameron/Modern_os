import React, { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { WindowChrome } from './windowChrome.js';
import { WindowControlButton } from './WindowControls.jsx';
import { fitActions, flattenActions, isPrimaryAction } from './headerActions.js';

/**
 * An app's header, which inside a window is also that window's title bar.
 *
 * In a window the row is three columns: the app's title, an empty slot exactly
 * in the middle that the window's control cluster floats in, and the app's
 * actions. The two outer columns are equal, so the slot stays centred and
 * keeps its width whether or not the cluster is showing. Actions that do not
 * fit beside it move into a menu. The layout is in index.css under "App header".
 *
 * Outside a window it is a plain header with the same overflow behaviour.
 */

const ACTION_GAP = 6;
const MORE_WIDTH = 24;
/** Outside a window: what the title and the header's own spacing keep. */
const TITLE_MINIMUM = 120;
/** Presses on these are theirs, not the title bar's. */
const INTERACTIVE = 'button, input, select, textarea, a, label, [role="group"]';

export function AppHeader({ title, subtitle, actions }) {
  const chrome = useContext(WindowChrome);
  const claim = chrome?.claim;
  // Told before paint, so the window never shows a bar of its own above this one.
  useLayoutEffect(() => claim?.(), [claim]);

  const onBar = (handler) => (chrome?.floating
    ? (e) => {
      const control = e.target.closest(INTERACTIVE);
      if (!control || !e.currentTarget.contains(control)) handler(e);
    }
    : undefined);

  return (
    <header
      className="app-header relative shrink-0 border-b"
      data-app-header
      data-window-bar={chrome ? (chrome.floating ? 'floating' : 'tiled') : undefined}
      style={{ borderColor: 'var(--theme-border)', backgroundColor: 'var(--theme-surface-alt)' }}
      onDoubleClick={onBar((e) => chrome.onDoubleClick(e))}
      onContextMenu={onBar((e) => chrome.onContextMenu(e))}
    >
      <div className="app-header-title">
        <div className="app-header-text">
          <h2 className="font-semibold truncate" title={title}>{title}</h2>
          {subtitle && (
            <div
              className="app-header-subtitle truncate"
              title={typeof subtitle === 'string' ? subtitle : undefined}
            >
              {subtitle}
            </div>
          )}
        </div>
      </div>
      {chrome && <div aria-hidden="true" data-cluster-room />}
      <HeaderActions actions={actions} />
    </header>
  );
}

function HeaderActions({ actions }) {
  const items = flattenActions(actions);
  const cellRef = useRef(null);
  const stripRef = useRef(null);
  const menuRef = useRef(null);
  // Positions of the actions that do not fit, as one string so it compares.
  const [hiddenAt, setHiddenAt] = useState('');
  const [open, setOpen] = useState(false);
  const hidden = new Set(hiddenAt ? hiddenAt.split(',').map(Number) : []);
  const overflow = items.filter((_, i) => hidden.has(i));
  const showMenu = open && overflow.length > 0;

  const itemsRef = useRef(items);
  const measure = useCallback(() => {
    const strip = stripRef.current;
    const header = strip?.closest('[data-app-header]');
    // No layout to read: not on screen yet, or a test without one.
    if (!header?.clientWidth) return;
    const elements = [...strip.querySelectorAll(':scope > [data-header-item]')];
    const widths = elements.map((el) => el.offsetWidth);
    const available = header.hasAttribute('data-window-bar')
      ? strip.clientWidth - 4
      : header.clientWidth - TITLE_MINIMUM;
    const out = fitActions(
      widths,
      itemsRef.current.map((item) => isPrimaryAction(item.node)),
      available, ACTION_GAP, MORE_WIDTH,
    );
    setHiddenAt(out.join());
  }, []);

  // Every render, because a label that changes ("Scanning 40%") changes width.
  useLayoutEffect(() => {
    itemsRef.current = items;
    measure();
  });

  // And whenever the window, or an action, changes size on its own.
  const itemKeys = items.map((item) => item.key).join(' ');
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(strip.closest('[data-app-header]'));
    strip.querySelectorAll(':scope > [data-header-item]').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [itemKeys, measure]);

  useEffect(() => {
    if (!overflow.length) setOpen(false);
  }, [overflow.length]);

  // The menu stays inside a short window, and closes on a press elsewhere.
  useLayoutEffect(() => {
    if (!showMenu) return undefined;
    const frame = cellRef.current.closest('[data-app-frame]');
    if (frame?.clientHeight) menuRef.current.style.maxHeight = `${frame.clientHeight - 48}px`;
    const outside = (e) => { if (!cellRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [showMenu]);

  if (!items.length) return <div />;

  return (
    <div
      ref={cellRef}
      className="app-header-actions"
      data-header-actions
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !showMenu) return;
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        cellRef.current.querySelector('[data-header-more]')?.focus();
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <div ref={stripRef} className="app-header-strip" data-header-strip>
        {items.map((item, i) => (
          // Overflowed actions stay mounted, out of sight, so they can be measured.
          <div key={item.key} data-header-item data-overflowed={hidden.has(i) || undefined}>
            {item.node}
          </div>
        ))}
        {overflow.length > 0 && (
          <WindowControlButton
            label="More actions"
            size="sm"
            data-header-more
            aria-expanded={showMenu}
            onClick={() => setOpen((was) => !was)}
          >
            <MoreHorizontal size={15} strokeWidth={1.5} absoluteStrokeWidth />
          </WindowControlButton>
        )}
      </div>
      {showMenu && (
        <div
          ref={menuRef}
          className="app-header-menu"
          role="group"
          aria-label="More actions"
          // Focusable, so a press on its padding does not count as leaving.
          tabIndex={-1}
          data-popup
          data-header-menu
        >
          {overflow.map((item) => (
            <div key={item.key} data-header-item>{item.node}</div>
          ))}
        </div>
      )}
    </div>
  );
}

export default AppHeader;
