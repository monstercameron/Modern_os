import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { read, write, remove } from '../../services/persistence.js';
import { lockCursor } from '../../utils/cursorLock.js';

export const DEFAULT_HEIGHT = 260;
/** Title bar, a little transcript and the input. */
export const MIN_HEIGHT = 128;
/** What the app above always keeps, not counting its header. */
export const MIN_APP = 96;

const STEP = 16;
const PAGE = 64;

/**
 * How short and tall the drawer may be when it shares `space` pixels with the
 * app. A frame too short for both minimums is split in their proportion, so
 * neither side disappears. `space <= 0` means not measured yet.
 */
export function drawerBounds(space) {
  if (!(space > 0)) return { min: MIN_HEIGHT, max: Infinity };
  if (space >= MIN_HEIGHT + MIN_APP) return { min: MIN_HEIGHT, max: space - MIN_APP };
  const share = Math.round((space * MIN_HEIGHT) / (MIN_HEIGHT + MIN_APP));
  return { min: share, max: share };
}

/**
 * Height of a bottom drawer that is resized from its top edge.
 *
 * The chosen height is stored under `slice`; `height` is that choice clamped to
 * the frame as it is now, so shrinking a window does not forget it. Put `ref` on
 * the drawer (a direct child of the frame) and `handleProps` on its top edge.
 */
export function useDrawerResize(slice, open) {
  const [node, setNode] = useState(null);
  const [preferred, setPreferred] = useState(() => {
    const stored = read(slice);
    return Number.isFinite(stored) ? stored : DEFAULT_HEIGHT;
  });
  const [space, setSpace] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef(null);

  const { min, max } = drawerBounds(space);
  const clamp = (value) => Math.round(Math.min(max, Math.max(min, value)));
  const height = clamp(preferred);

  useLayoutEffect(() => {
    const frame = node?.parentElement;
    if (!frame) return undefined;
    const header = [...frame.children].find((el) => el.tagName === 'HEADER');
    // clientHeight ignores transforms, so a window mid-animation measures true.
    const measure = () => setSpace(frame.clientHeight - (header?.offsetHeight ?? 0));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    if (header) observer.observe(header);
    return () => observer.disconnect();
  }, [node]);

  const stop = useCallback(() => {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    current.release();
    setDragging(false);
    if (current.moved) write(slice, current.height);
  }, [slice]);

  // Escape, or the window closing, can take the drawer away mid-drag.
  useEffect(() => { if (!open) stop(); }, [open, stop]);
  useEffect(() => () => drag.current?.release(), []);

  const choose = (value) => {
    const next = clamp(value);
    if (!Number.isFinite(next)) return;
    setPreferred(next);
    write(slice, next);
  };

  const reset = () => {
    setPreferred(DEFAULT_HEIGHT);
    remove(slice);
  };

  const handleProps = {
    role: 'separator',
    tabIndex: 0,
    'aria-orientation': 'horizontal',
    'aria-label': 'Resize console',
    'aria-valuenow': height,
    'aria-valuemin': min,
    'aria-valuemax': Number.isFinite(max) ? max : undefined,
    title: 'Drag to resize, double-click to reset',
    'data-dragging': dragging ? 'true' : 'false',
    onPointerDown: (e) => {
      if ((e.button ?? 0) !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      drag.current?.release();
      drag.current = {
        y: e.clientY,
        from: height,
        height,
        moved: false,
        release: lockCursor('ns-resize'),
      };
      setDragging(true);
    },
    onPointerMove: (e) => {
      const current = drag.current;
      if (!current) return;
      const next = clamp(current.from + current.y - e.clientY);
      if (next === current.height) return;
      current.height = next;
      current.moved = true;
      setPreferred(next);
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onLostPointerCapture: stop,
    onDoubleClick: reset,
    onKeyDown: (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const step = e.shiftKey ? PAGE : STEP;
      const action = {
        ArrowUp: () => choose(height + step),
        ArrowDown: () => choose(height - step),
        PageUp: () => choose(height + PAGE),
        PageDown: () => choose(height - PAGE),
        Home: () => choose(min),
        End: () => choose(max),
        Enter: reset,
      }[e.key];
      if (!action) return;
      e.preventDefault();
      e.stopPropagation();
      action();
    },
  };

  return { ref: setNode, height, dragging, handleProps };
}
