import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { read, write, remove } from '../../services/persistence.js';
import { lockCursor } from '../../utils/cursorLock.js';
import { watchHold } from '../../utils/pointerHold.js';

export const DEFAULT_HEIGHT = 260;
/** Title bar, a little transcript and the input. */
export const MIN_HEIGHT = 128;
/** What the app above always keeps, not counting its header. */
export const MIN_APP = 96;

export const DEFAULT_WIDTH = 320;
/** Room for the console's title bar and a line worth typing. */
export const MIN_WIDTH = 240;
/** What the app beside it always keeps. */
export const MIN_APP_WIDTH = 240;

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

/** Whether a frame this wide has room for the app and the console side by side. */
export const fitsSide = (width) => !(width > 0) || width >= MIN_WIDTH + MIN_APP_WIDTH;

/** How narrow and wide the drawer may be beside the app. Only for frames that fit both. */
export function sideBounds(width) {
  if (!(width > 0)) return { min: MIN_WIDTH, max: Infinity };
  return { min: MIN_WIDTH, max: Math.max(MIN_WIDTH, width - MIN_APP_WIDTH) };
}

/* Where consoles dock is one choice for all of them, open ones included. */
const LAYOUT_SLICE = 'consoleLayout';
const layoutListeners = new Set();
const subscribeLayout = (listener) => {
  layoutListeners.add(listener);
  return () => layoutListeners.delete(listener);
};
const readLayout = () => (read(LAYOUT_SLICE) === 'side' ? 'side' : 'bottom');
const writeLayout = (value) => {
  write(LAYOUT_SLICE, value);
  for (const listener of [...layoutListeners]) listener();
};

/** What differs between the two layouts: the axis, and which way is bigger. */
const AXES = {
  bottom: {
    slice: 'consoleHeight', initial: DEFAULT_HEIGHT, pointer: 'clientY', cursor: 'ns-resize',
    grow: 'ArrowUp', shrink: 'ArrowDown', separator: 'horizontal',
  },
  side: {
    slice: 'consoleWidth', initial: DEFAULT_WIDTH, pointer: 'clientX', cursor: 'ew-resize',
    grow: 'ArrowLeft', shrink: 'ArrowRight', separator: 'vertical',
  },
};

const readSize = (axis, appId) => {
  const stored = read(`${axis.slice}:${appId}`);
  return Number.isFinite(stored) ? stored : axis.initial;
};

/**
 * Size and placement of an app's console drawer: below the app and resized from
 * its top edge, or beside it and resized from its left edge.
 *
 * Put `splitRef` on the box the app and the drawer share, and `handleProps` on
 * the edge of the drawer that faces the app. `side` is the layout as drawn: the
 * user's choice, unless the box is too narrow for it. Each layout keeps its own
 * size per app, and `size` is that choice clamped to the box as it is now, so
 * shrinking a window forgets neither.
 */
export function useDrawerResize(appId, open) {
  const [node, setNode] = useState(null);
  const [preferred, setPreferred] = useState(() => ({
    bottom: readSize(AXES.bottom, appId),
    side: readSize(AXES.side, appId),
  }));
  const [space, setSpace] = useState({ width: 0, height: 0 });
  const [dragging, setDragging] = useState(false);
  const drag = useRef(null);

  const preference = useSyncExternalStore(subscribeLayout, readLayout, readLayout);
  const canSide = fitsSide(space.width);
  const layout = preference === 'side' && canSide ? 'side' : 'bottom';
  const axis = AXES[layout];
  const slice = `${axis.slice}:${appId}`;

  const { min, max } = layout === 'side' ? sideBounds(space.width) : drawerBounds(space.height);
  // Read through a ref, so a drag keeps up with a window that resizes under it.
  const bounds = useRef(null);
  bounds.current = { min, max };
  const clamp = (value) => Math.round(Math.min(bounds.current.max, Math.max(bounds.current.min, value)));
  const size = clamp(preferred[layout]);

  // `open` too: the resting hint comes and goes with it, which changes the box.
  useLayoutEffect(() => {
    if (!node) return undefined;
    // clientWidth ignores transforms, so a window mid-animation measures true.
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = node;
      // A window that is not being displayed measures nothing; keep what we had.
      if (!width && !height) return;
      setSpace((was) => (was.width === width && was.height === height ? was : { width, height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [node, open]);

  const stop = useCallback(() => {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    current.release();
    setDragging(false);
    if (current.moved) write(current.slice, current.size);
  }, []);

  // Escape, or the window closing, can take the drawer away mid-drag.
  useEffect(() => { if (!open) stop(); }, [open, stop]);
  // A drag follows one axis, so it is over if the drawer changes sides under it.
  useEffect(() => stop, [layout, stop]);

  const keep = (value) => setPreferred((was) => ({ ...was, [layout]: value }));

  const choose = (value) => {
    const next = clamp(value);
    if (!Number.isFinite(next)) return;
    keep(next);
    write(slice, next);
  };

  const reset = () => {
    keep(axis.initial);
    remove(slice);
  };

  const handleProps = {
    role: 'separator',
    tabIndex: 0,
    'aria-orientation': axis.separator,
    'aria-label': 'Resize console',
    'aria-valuenow': size,
    'aria-valuemin': min,
    'aria-valuemax': Number.isFinite(max) ? max : undefined,
    title: 'Drag to resize, double-click to reset',
    'data-dragging': dragging ? 'true' : 'false',
    onPointerDown: (e) => {
      if ((e.button ?? 0) !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      stop();
      const start = e[axis.pointer];
      const current = { slice, size, moved: false };
      const unlock = lockCursor(axis.cursor);
      // A release the page is never told about still ends the drag.
      const unwatch = watchHold(e.pointerId, {
        move: (move) => {
          // Both layouts grow towards the start of their axis.
          const next = clamp(size + start - move[axis.pointer]);
          if (next === current.size) return;
          current.size = next;
          current.moved = true;
          keep(next);
        },
        up: stop,
      });
      current.release = () => { unwatch(); unlock(); };
      drag.current = current;
      setDragging(true);
    },
    onLostPointerCapture: stop,
    onDoubleClick: reset,
    onKeyDown: (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const step = e.shiftKey ? PAGE : STEP;
      const action = {
        [axis.grow]: () => choose(size + step),
        [axis.shrink]: () => choose(size - step),
        PageUp: () => choose(size + PAGE),
        PageDown: () => choose(size - PAGE),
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

  return {
    splitRef: setNode,
    side: layout === 'side',
    preference,
    canSide,
    toggleSide: () => { if (canSide) writeLayout(preference === 'side' ? 'bottom' : 'side'); },
    size,
    dragging,
    handleProps,
  };
}
