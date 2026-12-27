import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { WindowControlButton } from '../../components/WindowControls.jsx';
import { store } from '../../kernel/index.js';
import { tabTitle } from './useConsoleTabs.js';
import './consoleTabs.css';

/** Room kept beside the current tab, so the strip's fade does not cover it. */
const EDGE = 20;

/**
 * The console header's tabs, after the ARIA tabs pattern: one tab stop, arrows
 * and Home/End to move between tabs, Delete to close one.
 *
 * A tab may not hold another control, so its cross is for the pointer only.
 * Delete does the same from the keyboard, and a button only a screen reader
 * can find closes the current tab.
 *
 * @param {(id) => void} props.onSelect - shown, with the keyboard left on the tabs
 * @param {(id) => void} props.onPick   - shown, with the caret put in the prompt
 * @param {(id, byKey?: boolean) => void} props.onClose
 * @param {() => void}   props.onType   - a character was typed at a tab
 */
export function ConsoleTabStrip({
  label, tabs, activeId, tabId, panelId, onSelect, onPick, onClose, onAdd, onType,
}) {
  const listRef = useRef(null);
  const hintId = useId();
  // Tabs that were there when the drawer opened arrive with it, not on their own.
  const [initial] = useState(() => new Set(tabs.map((t) => t.id)));
  // Set when a key closes a tab, so the one that takes over gets the keyboard.
  const refocus = useRef(false);
  const active = tabs.find((t) => t.id === activeId);
  const titles = tabs.map(tabTitle).join('\n');

  const tabAt = (index) => listRef.current.querySelectorAll('[role="tab"]')[index];

  /* Keeps the current tab in sight, and fades whichever end has more beyond it. */
  useLayoutEffect(() => {
    const list = listRef.current;
    const mark = () => {
      list.toggleAttribute('data-more-before', list.scrollLeft > 1);
      list.toggleAttribute('data-more-after', list.scrollLeft + list.clientWidth < list.scrollWidth - 1);
    };
    // Not scrollIntoView, which would scroll the window's clipped boxes too.
    const reveal = () => {
      const tab = list.querySelector('[aria-selected="true"]');
      if (tab) {
        const from = tab.offsetLeft - EDGE;
        const to = tab.offsetLeft + tab.offsetWidth + EDGE - list.clientWidth;
        if (list.scrollLeft > from) list.scrollLeft = from;
        else if (list.scrollLeft < to) list.scrollLeft = Math.min(to, from + EDGE);
      }
      mark();
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(list);
    list.addEventListener('scroll', mark, { passive: true });
    return () => {
      observer.disconnect();
      list.removeEventListener('scroll', mark);
    };
  }, [activeId, titles]);

  useLayoutEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    listRef.current.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
  }, [activeId, tabs.length]);

  const onKeyDown = (e, index) => {
    // Chords belong to the browser and the desktop, as is every key in resize mode.
    if (e.ctrlKey || e.metaKey || e.altKey || store.getState().resizeMode) return;
    const last = tabs.length - 1;
    const to = {
      ArrowLeft: index > 0 ? index - 1 : last,
      ArrowRight: index < last ? index + 1 : 0,
      Home: 0,
      End: last,
    }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      tabAt(to).focus({ preventScroll: true });
      onSelect(tabs[to].id);
    } else if (e.key === 'Delete') {
      e.preventDefault();
      refocus.current = last > 0;
      onClose(tabs[index].id, true);
    } else if (e.key.length === 1 && e.key !== ' ') {
      // Not prevented: the character lands in the prompt that now has focus.
      onType();
    }
  };

  return (
    <div className="-mb-px flex min-w-0 items-end gap-0.5 self-end">
      <div
        ref={listRef}
        role="tablist"
        aria-label={label}
        data-console-tablist
        className="flex min-w-0 items-end overflow-x-auto overflow-y-hidden"
        // A mouse wheel only turns one way; the strip scrolls the other.
        onWheel={(e) => { if (!e.deltaX) e.currentTarget.scrollLeft += e.deltaY; }}
      >
        {tabs.map((tab, index) => {
          const selected = tab.id === activeId;
          const title = tabTitle(tab);
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={tabId(tab.id)}
              aria-selected={selected}
              aria-controls={panelId}
              aria-label={title}
              aria-describedby={hintId}
              aria-keyshortcuts="Delete"
              tabIndex={selected ? 0 : -1}
              title={title}
              data-console-tab
              data-entering={initial.has(tab.id) ? undefined : ''}
              onClick={() => onPick(tab.id)}
              onKeyDown={(e) => onKeyDown(e, index)}
              // Middle click closes, as in a browser, and must not start a scroll.
              onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}
              onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); onClose(tab.id); } }}
              className="group/tab relative flex h-[26px] shrink-0 items-center gap-1 pl-2.5 pr-1 text-[11px] font-medium pointer-coarse:h-8"
              style={{
                color: selected ? 'var(--theme-text)' : 'var(--theme-text-muted)',
                backgroundColor: selected ? 'color-mix(in srgb, var(--theme-text) 7%, transparent)' : 'transparent',
              }}
            >
              <span className="max-w-[18ch] truncate @max-[360px]/head:max-w-[10ch]">{title}</span>
              <span
                aria-hidden="true"
                data-press
                data-cursor="close"
                data-tab-close
                onClick={(e) => { e.stopPropagation(); onClose(tab.id); }}
                // Always holds its place, so tabs do not shift under the pointer.
                className={`grid size-[18px] shrink-0 place-items-center hover:bg-[var(--theme-control-hover)] pointer-coarse:size-6 ${
                  selected
                    ? 'opacity-70 hover:opacity-100'
                    : 'pointer-events-none opacity-0 group-hover/tab:pointer-events-auto group-hover/tab:opacity-70'
                }`}
                style={{ borderRadius: 'var(--theme-radius-sm)' }}
              >
                <X size={11} />
              </span>
            </button>
          );
        })}
      </div>

      <span id={hintId} className="sr-only">Press Delete to close this tab.</span>
      {active && (
        <button
          type="button"
          tabIndex={-1}
          className="sr-only"
          aria-label={`Close tab ${tabTitle(active)}`}
          onClick={() => onClose(active.id)}
        />
      )}

      <WindowControlButton label="New tab" size="sm" className="mb-px self-center" onClick={onAdd}>
        <Plus size={13} />
      </WindowControlButton>
    </div>
  );
}

export default ConsoleTabStrip;
