/**
 * The taskbar's window buttons, in whatever room the two ends of the bar leave.
 *
 * Full names while they all fit, then icons, then icons that scroll. The bar
 * never wraps, and nothing here can push the controls either side off screen.
 */

import React, { memo, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Layers2 } from 'lucide-react';
import { APPS } from '../config/apps.js';
import { SNAPSHOT_APP } from '../config/snapshotApp.js';
import { useMotion } from '../hooks/useMotion.js';
import { useTheme } from '../ThemeContext.jsx';

const appIcon = (appId) => (appId === SNAPSHOT_APP.id
  ? SNAPSHOT_APP.icon
  : APPS.find((a) => a.id === appId)?.icon);

/** A window's app icon, or the start of its name for an app without one. */
export function AppGlyph({ appId, title, size = 16 }) {
  const Icon = appIcon(appId);
  return Icon ? <Icon size={size} aria-hidden="true" /> : <span aria-hidden="true">{title.slice(0, 2)}</span>;
}

/** Kept clear of each edge, where the list fades, when a button is revealed. */
const REVEAL_PAD = 16;

/** Under a pixel of overflow is rounding, not something to scroll to. */
const overflows = (el) => el.scrollWidth > el.clientWidth + 1;

/** Which way there is still something to see. */
function markEnds(root, view) {
  const max = view.scrollWidth - view.clientWidth;
  const [back, on] = root.querySelectorAll('[data-strip-scroll]');
  back?.setAttribute('aria-disabled', String(view.scrollLeft <= 1));
  on?.setAttribute('aria-disabled', String(view.scrollLeft >= max - 1));
}

/**
 * Pick the fit for the room there is, and say so on the element. It is read
 * straight back from the layout, and the stylesheet does the rest.
 */
function fitStrip(root, view, labels) {
  // Showing the arrows changes the room, so hold the place while measuring.
  const at = view.scrollLeft;
  root.dataset.overflow = 'false';
  root.dataset.fit = labels ? 'labels' : 'icons';
  if (labels && overflows(view)) root.dataset.fit = 'icons';
  if (root.dataset.fit === 'icons' && overflows(view)) root.dataset.overflow = 'true';
  view.scrollLeft = at;
}

/** Bring one button wholly into view, moving no further than that takes. */
function reveal(view, button) {
  if (!button || view.clientWidth === 0) return;
  const box = view.getBoundingClientRect();
  const it = button.getBoundingClientRect();
  // Centred, rather than cleared on one side and cut on the other, when tight.
  const pad = Math.max(0, Math.min(REVEAL_PAD, (box.width - it.width) / 2));
  if (it.left < box.left + pad) view.scrollLeft -= box.left + pad - it.left;
  else if (it.right > box.right - pad) view.scrollLeft += it.right - box.right + pad;
}

export const WindowStrip = memo(function WindowStrip({
  windows, activeId, showLabels, onPress, onContextMenu, onMouseEnter, onMouseLeave, onScrolled,
}) {
  const rootRef = useRef(null);
  const viewRef = useRef(null);
  const motion = useMotion();
  // A theme brings its own fonts, and with them other widths.
  const { theme } = useTheme();
  /** Set by a press that will move focus elsewhere: the button stays put. */
  const hold = useRef(false);
  /** A pointer is down on the strip, so nothing may move from under it. */
  const pressing = useRef(false);
  const latest = useRef({});
  latest.current = { activeId, showLabels };

  const revealActive = useCallback(() => {
    const view = viewRef.current;
    const id = latest.current.activeId;
    reveal(view, [...view.children].find((el) => el.dataset.taskbarWindow === id));
  }, []);

  const refit = useCallback(() => {
    fitStrip(rootRef.current, viewRef.current, latest.current.showLabels);
    markEnds(rootRef.current, viewRef.current);
  }, []);

  // Which buttons there are and how wide: anything else leaves the scroll alone.
  // Hidden is set in italics, so it is a different width too.
  const shape = windows.map((w) => `${w.id} ${w.t} ${w.behindTiles ? 'b' : ''}${w.m ? 'm' : ''}`).join('|');

  useLayoutEffect(() => {
    refit();
  }, [shape, showLabels, theme, refit]);

  useLayoutEffect(() => {
    if (hold.current) hold.current = false;
    else revealActive();
    markEnds(rootRef.current, viewRef.current);
  }, [shape, activeId, showLabels, revealActive]);

  useEffect(() => {
    const root = rootRef.current;
    const onResize = () => {
      refit();
      revealActive();
      markEnds(root, viewRef.current);
    };
    // The room changes with the screen, the clock and the controls either side.
    const observer = new ResizeObserver(onResize);
    observer.observe(root);
    // Names measured in a stand-in font are the wrong width.
    let gone = false;
    document.fonts?.ready.then(() => { if (!gone) onResize(); });
    return () => { gone = true; observer.disconnect(); };
  }, [refit, revealActive]);

  // A wheel turns up and down; the strip runs side to side. Bound by hand,
  // because React's wheel listener cannot stop the page taking it too.
  useEffect(() => {
    const view = viewRef.current;
    const onWheel = (e) => {
      if (e.ctrlKey || !overflows(view)) return;
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      // Some mice count in lines, not pixels.
      view.scrollLeft += e.deltaMode === 1 ? delta * 16 : delta;
      e.preventDefault();
    };
    view.addEventListener('wheel', onWheel, { passive: false });
    return () => view.removeEventListener('wheel', onWheel);
  }, []);

  const press = () => {
    pressing.current = true;
    const done = () => {
      pressing.current = false;
      window.removeEventListener('pointerup', done, true);
      window.removeEventListener('pointercancel', done, true);
    };
    window.addEventListener('pointerup', done, true);
    window.addEventListener('pointercancel', done, true);
  };

  const step = (way) => (e) => {
    if (e.currentTarget.getAttribute('aria-disabled') === 'true') return;
    const view = viewRef.current;
    view.scrollBy?.({
      left: way * Math.max(32, view.clientWidth * 0.8),
      behavior: motion.plain ? 'auto' : 'smooth',
    });
  };

  const arrow = (way, name, chevron) => (
    <button
      type="button"
      className="taskbar-scroll"
      data-strip-scroll={way < 0 ? 'back' : 'on'}
      aria-label={name}
      // For pointers only: the keyboard scrolls the strip by moving along it.
      tabIndex={-1}
      onMouseDown={(e) => e.preventDefault()}
      onClick={step(way)}
    >
      {chevron}
    </button>
  );

  return (
    <div ref={rootRef} className="taskbar-strip" data-window-strip>
      {arrow(-1, 'Scroll window list left', <ChevronLeft size={14} aria-hidden="true" />)}
      <div
        ref={viewRef}
        className="taskbar-strip-view"
        onScroll={() => {
          markEnds(rootRef.current, viewRef.current);
          onScrolled?.();
        }}
        onPointerDown={press}
        // Focus can arrive without scrolling (F6 does), so look for ourselves.
        onFocus={(e) => { if (!pressing.current) reveal(viewRef.current, e.target); }}
      >
        {windows.map((w) => {
          const hint = w.m ? 'Minimized - Click to restore'
            : w.behindTiles ? 'Floating behind the tiles - Click to bring it forward'
              : w.id === activeId ? 'Active window - Click to minimize'
                : 'Inactive window - Click to activate';
          return (
            <button
              key={w.id}
              type="button"
              onClick={() => {
                // This press minimizes it and focus goes to another window.
                // Keep this button under the pointer, to press again. The
                // render it causes comes first; nothing after it is held.
                hold.current = !w.m && !w.behindTiles && w.id === activeId;
                setTimeout(() => { hold.current = false; });
                onPress(w.id, w.m, w.id === activeId);
              }}
              onContextMenu={(e) => onContextMenu(e, w.id)}
              onMouseEnter={(e) => onMouseEnter(e, w.id)}
              onMouseLeave={onMouseLeave}
              className="wc-pill taskbar-window relative text-xs font-medium cursor-pointer"
              data-state={w.m ? 'minimized' : w.id === activeId ? 'active' : 'inactive'}
              data-behind={w.behindTiles ? 'true' : undefined}
              data-taskbar-window={w.id}
              aria-current={!w.m && w.id === activeId ? 'true' : undefined}
              aria-label={w.m ? `${w.t}, hidden` : w.behindTiles ? `${w.t}, behind the tiles` : undefined}
              // An icon alone does not say which window it is.
              title={`${w.t} - ${hint}`}
            >
              <span className="taskbar-window-icon" aria-hidden="true">
                <AppGlyph appId={w.appId} title={w.t} />
              </span>
              <span className="taskbar-window-name">{w.t}</span>
              {/* Still open, only out of sight. */}
              {w.behindTiles && <Layers2 size={12} aria-hidden="true" data-behind-mark />}
            </button>
          );
        })}
      </div>
      {arrow(1, 'Scroll window list right', <ChevronRight size={14} aria-hidden="true" />)}
    </div>
  );
});

export default WindowStrip;
