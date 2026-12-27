import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { read, write } from '../services/persistence.js';

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 2;
export const ZOOM_STEP = 0.1;

export function clampZoom(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 1;
  return Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, n)) * 1000) / 1000;
}

/** Wheel deltas arrive in pixels, lines or pages depending on the browser. */
const pixels = (delta, mode, page) => delta * (mode === 1 ? 16 : mode === 2 ? page : 1);

/**
 * Start screen zoom: the persisted factor, plus the wheel behaviour of the
 * board — Ctrl/Cmd+wheel (and pinch) zooms, a plain wheel scrolls sideways.
 *
 * Zooming reflows the columns, so the scroll position is anchored to whatever
 * tile was under the pointer (or mid-board for buttons and keys).
 */
export function useTileZoom(rootRef, gridRef) {
  const [zoom, setState] = useState(() => clampZoom(read('tileZoom', 1)));
  const latest = useRef(zoom);
  const rendered = useRef(zoom);
  const anchor = useRef(null);

  /**
   * `fromX` is the point of the board to hold on to and `toX` where to put it;
   * they differ only while a pinch is travelling.
   */
  const setZoom = useCallback((next, fromX, toX = fromX) => {
    const value = clampZoom(typeof next === 'function' ? next(latest.current) : next);
    const grid = gridRef.current;
    if (value === latest.current) {
      if (grid && toX !== fromX) grid.scrollLeft -= toX - fromX;
      return;
    }
    latest.current = value;

    if (grid) {
      const box = grid.getBoundingClientRect();
      const from = fromX ?? box.left + box.width / 2;
      const to = toX ?? from;
      // Several events can land before React renders; the DOM still shows the
      // old layout then, so keep the first capture and move its destination.
      if (anchor.current) {
        anchor.current.x = to;
      } else {
        const tile = [...grid.querySelectorAll('[data-tile]')].find((el) => {
          const r = el.getBoundingClientRect();
          return r.left <= from && from <= r.right;
        });
        const r = tile?.getBoundingClientRect();
        anchor.current = {
          x: to,
          tile,
          fraction: r?.width ? (from - r.left) / r.width : 0,
          content: grid.scrollLeft + from - box.left,
          left: box.left,
          zoom: rendered.current,
        };
      }
    }
    setState(value);
  }, [gridRef]);

  useLayoutEffect(() => {
    rendered.current = zoom;
    const a = anchor.current;
    const grid = gridRef.current;
    anchor.current = null;
    if (!a || !grid) return;
    if (a.tile?.isConnected) {
      const r = a.tile.getBoundingClientRect();
      grid.scrollLeft += r.left + a.fraction * r.width - a.x;
    } else {
      grid.scrollLeft = a.content * (zoom / a.zoom) - (a.x - a.left);
    }
  }, [zoom, gridRef]);

  useEffect(() => { write('tileZoom', zoom); }, [zoom]);

  // Native and non-passive: React's onWheel cannot preventDefault, and without
  // that the browser zooms the whole page instead of the board.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const onWheel = (e) => {
      const grid = gridRef.current;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        // Trackpad pinch arrives here too. Capped so one mouse notch is about
        // 10%, while the small pinch deltas stay proportional.
        const dy = pixels(e.deltaY, e.deltaMode, root.clientHeight);
        const step = Math.max(-25, Math.min(25, dy));
        setZoom((z) => z * Math.exp(-step * 0.004), e.clientX);
        return;
      }
      if (e.shiftKey || !grid?.contains(e.target)) return;
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      grid.scrollLeft += pixels(e.deltaY, e.deltaMode, grid.clientWidth);
    };
    root.addEventListener('wheel', onWheel, { passive: false });
    return () => root.removeEventListener('wheel', onWheel);
  }, [rootRef, gridRef, setZoom]);

  usePinch(rootRef, gridRef, latest, setZoom);

  return [zoom, setZoom];
}

/**
 * Two-finger pinch on a touchscreen, and Safari's trackpad gesture events.
 *
 * While fingers are pinching the grid carries `data-pinched`, which tiles check
 * before treating a held finger as a long press; clicks are swallowed too.
 */
function usePinch(rootRef, gridRef, zoomRef, setZoom) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    let pinch = null; // { distance, zoom, x }
    let gestureZoom = null;
    let quietUntil = 0;
    const targets = new Set();
    const seen = new WeakSet();

    const onGrid = (node) => Boolean(gridRef.current?.contains(node));
    const measure = ([a, b]) => ({
      distance: Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY),
      x: (a.clientX + b.clientX) / 2,
    });
    const block = (e) => { if (e.cancelable) e.preventDefault(); };

    const rebase = (touches) => {
      pinch = touches.length === 2 && [...touches].every((t) => onGrid(t.target ?? gridRef.current))
        ? { ...measure(touches), zoom: zoomRef.current }
        : null;
    };

    const onMove = (e) => {
      if (seen.has(e)) return;
      seen.add(e);
      if (!pinch || e.touches.length !== 2) return;
      block(e);
      const now = measure(e.touches);
      if (!pinch.distance || !now.distance) return;
      setZoom(pinch.zoom * (now.distance / pinch.distance), pinch.x, now.x);
      pinch.x = now.x;
    };

    const onEnd = (e) => {
      if (seen.has(e)) return;
      seen.add(e);
      if (pinch) quietUntil = Date.now() + 400;
      rebase(e.touches);
      if (e.touches.length === 0) release();
    };

    function release() {
      for (const el of targets) {
        el.removeEventListener('touchmove', onMove);
        el.removeEventListener('touchend', onEnd);
        el.removeEventListener('touchcancel', onEnd);
      }
      targets.clear();
      gridRef.current?.removeAttribute('data-pinched');
    }

    const onStart = (e) => {
      if (e.touches.length === 1) {
        quietUntil = 0;
        gridRef.current?.removeAttribute('data-pinched');
      }
      // A face can be swapped out mid-pinch (the compact one below 75%), and a
      // detached node's events no longer bubble, so listen on the target too.
      const el = e.target;
      el.addEventListener('touchmove', onMove, { passive: false });
      el.addEventListener('touchend', onEnd);
      el.addEventListener('touchcancel', onEnd);
      targets.add(el);
      rebase(e.touches);
      if (pinch) {
        block(e);
        gridRef.current.setAttribute('data-pinched', '');
      }
    };

    const onClick = (e) => {
      if (!onGrid(e.target) || (!pinch && Date.now() >= quietUntil)) return;
      e.preventDefault();
      e.stopPropagation();
    };

    // Safari reports a trackpad pinch as gestures rather than ctrl+wheel. iOS
    // fires them alongside touch events, where the touch path already has it.
    const onGestureStart = (e) => {
      e.preventDefault();
      gestureZoom = zoomRef.current;
    };
    const onGestureChange = (e) => {
      e.preventDefault();
      if (!pinch && gestureZoom != null) setZoom(gestureZoom * e.scale, e.clientX);
    };
    const onGestureEnd = (e) => {
      e.preventDefault();
      gestureZoom = null;
    };

    const listeners = [
      ['touchstart', onStart, { passive: false }],
      ['touchmove', onMove, { passive: false }],
      ['touchend', onEnd],
      ['touchcancel', onEnd],
      ['click', onClick, { capture: true }],
      ['gesturestart', onGestureStart, { passive: false }],
      ['gesturechange', onGestureChange, { passive: false }],
      ['gestureend', onGestureEnd, { passive: false }],
    ];
    for (const [type, fn, options] of listeners) root.addEventListener(type, fn, options);
    return () => {
      release();
      for (const [type, fn, options] of listeners) root.removeEventListener(type, fn, options);
    };
  }, [rootRef, gridRef, zoomRef, setZoom]);
}
