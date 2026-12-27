import { useEffect, useRef, useState } from 'react';

const THRESHOLD = 8;
const PAN_EDGE = 48;
const PAN_STEP = 10;

/** The edge of a tile nearest the pointer, and which side of it a drop lands. */
export function dropZone(x, y, rect) {
  const dx = (x - rect.left) / rect.width;
  const dy = (y - rect.top) / rect.height;
  const across = Math.min(dx, 1 - dx);
  const along = Math.min(dy, 1 - dy);
  const edge = across < along ? (dx < 0.5 ? 'left' : 'right') : (dy < 0.5 ? 'top' : 'bottom');
  return { edge, side: edge === 'left' || edge === 'top' ? 'before' : 'after' };
}

/**
 * Dragging tiles about the board with a mouse or pen. Touch is left alone: a
 * finger pans the board, and holding one already means something else.
 *
 * Returns the drag in progress, or null:
 *   { from, x, y, source: DOMRect, target: id|null, zone, rect: DOMRect }
 */
export function useTileDrag(gridRef, { enabled, onReorder }) {
  const [drag, setDrag] = useState(null);
  const handlers = useRef({});
  handlers.current = { enabled, onReorder };

  useEffect(() => {
    let press = null; // pointer is down, not yet a drag
    let live = null; // the drag, mirrored outside React for the handlers
    let timer = 0;

    const show = (next) => { live = next; setDrag(next); };

    const locate = (x, y) => {
      const tiles = [...(gridRef.current?.querySelectorAll('[data-tile]') || [])];
      const hit = tiles.find((el) => {
        if (el.dataset.tile === press.id) return false;
        const r = el.getBoundingClientRect();
        return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      });
      const rect = hit?.getBoundingClientRect();
      return {
        from: press.id,
        x,
        y,
        source: press.rect,
        target: hit ? hit.dataset.tile : null,
        rect,
        zone: hit ? dropZone(x, y, rect) : null,
      };
    };

    const autoPan = () => {
      const grid = gridRef.current;
      if (!grid || !live) return;
      const box = grid.getBoundingClientRect();
      const direction = live.x > box.right - PAN_EDGE ? 1 : live.x < box.left + PAN_EDGE ? -1 : 0;
      if (!direction) return;
      const before = grid.scrollLeft;
      grid.scrollLeft += direction * PAN_STEP;
      if (grid.scrollLeft !== before) show(locate(live.x, live.y));
    };

    const stop = () => {
      clearInterval(timer);
      press = null;
      gridRef.current?.removeAttribute('data-dragging');
      if (live) show(null);
    };

    // The release that ends a drag must not also open the tile under it.
    const swallowClick = () => {
      const swallow = (e) => { e.stopPropagation(); e.preventDefault(); };
      window.addEventListener('click', swallow, { capture: true, once: true });
      // No click follows a release off the tile; do not eat a later one.
      setTimeout(() => window.removeEventListener('click', swallow, true), 0);
    };

    const onDown = (e) => {
      // A second pointer means a pinch or a stray button: abandon.
      if (press) { stop(); return; }
      if (!handlers.current.enabled || e.button !== 0 || e.pointerType === 'touch' || e.isPrimary === false) return;
      if (e.target.closest?.('[data-tile-control], button, input')) return;
      const el = e.target.closest?.('[data-tile]');
      if (!el || !gridRef.current?.contains(el)) return;
      press = { id: el.dataset.tile, el, x: e.clientX, y: e.clientY, pointer: e.pointerId };
    };

    const onMove = (e) => {
      if (!press || e.pointerId !== press.pointer) return;
      // Held still long enough to lift, the tile is being placed, not reordered
      // (features/wm/placeDrag.js). One that moved first cancels that hold.
      if (!live && document.documentElement.dataset.placing === 'on') { stop(); return; }
      if (!live) {
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < THRESHOLD) return;
        if (gridRef.current?.hasAttribute('data-pinched')) { stop(); return; }
        press.rect = press.el.getBoundingClientRect();
        gridRef.current?.setAttribute('data-dragging', '');
        // Lets the tile drop its long-press timer and pressed-in pose.
        press.el.dispatchEvent(new Event('pointercancel', { bubbles: true }));
        timer = setInterval(autoPan, 16);
      }
      e.preventDefault();
      show(locate(e.clientX, e.clientY));
    };

    const onUp = (e) => {
      if (!press || e.pointerId !== press.pointer) return;
      if (live) {
        swallowClick();
        const { from, target, zone } = locate(e.clientX, e.clientY);
        if (target) handlers.current.onReorder(from, target, zone.side);
      }
      stop();
    };

    const onKey = (e) => {
      if (e.key !== 'Escape' || !live) return;
      // Cancels the drag only; the start screen stays up.
      e.preventDefault();
      e.stopImmediatePropagation();
      swallowClick();
      stop();
    };

    const listeners = [
      ['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp],
      ['pointercancel', (e) => { if (e.isTrusted) stop(); }],
      ['contextmenu', stop], ['keydown', onKey], ['blur', stop],
    ];
    // Capture: tiles and controls stop some of these from bubbling.
    for (const [type, fn] of listeners) window.addEventListener(type, fn, type !== 'blur');
    return () => {
      stop();
      for (const [type, fn] of listeners) window.removeEventListener(type, fn, type !== 'blur');
    };
  }, [gridRef]);

  return drag;
}
