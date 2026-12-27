import React, { memo, useEffect, useRef, useState } from 'react';
import { useKernel, dispatch, actions, select } from '../../kernel/index.js';
import { lockCursor } from '../../utils/cursorLock.js';
import { watchHold } from '../../utils/pointerHold.js';
import { beginLiveResize } from './liveResize.js';
import { useTileDragging } from './tileDrag.js';
import { SN } from '../../utils/constants.js';

/** Narrowest strip a pointer can comfortably hit; thin gaps are widened to it. */
const MIN_HIT = 10;
/** The start screen sits at 1400, and a gutter never climbs over it. */
const MAX_Z = 1399;

/*
 * index.css only has cursor-lock rules for the window-edge cursors, so the two
 * divider cursors bring their own.
 */
const CURSOR_RULES = `
:root[data-cursor-lock='col-resize'] * { cursor: col-resize !important; }
:root[data-cursor-lock='row-resize'] * { cursor: row-resize !important; }
`;

const Gutter = memo(function Gutter({ split, zIndex }) {
  const { workspace, path, dir, ratio, area, handle } = split;
  const vertical = dir === 'v';
  const drag = useRef(null);
  const [dragging, setDragging] = useState(false);

  const stop = () => {
    if (!drag.current) return;
    drag.current.release();
    drag.current = null;
    setDragging(false);
  };

  // The split can vanish mid-gesture (a window closed from the keyboard).
  useEffect(() => () => drag.current?.release(), []);

  const onPointerDown = (e) => {
    if ((e.button ?? 0) !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current?.release();
    const unlock = lockCursor(vertical ? 'col-resize' : 'row-resize');
    const settle = beginLiveResize();
    // Measured from where the gesture began, so the divider does not jump
    // to the pointer when it is grabbed off-centre.
    const from = vertical ? e.clientX : e.clientY;
    const span = vertical ? area.w - handle.w : area.h - handle.h;
    const unwatch = watchHold(e.pointerId, {
      move: (move) => {
        if (span <= 0) return;
        const delta = (vertical ? move.clientX : move.clientY) - from;
        dispatch(actions.setSplitRatio(workspace, path, ratio + delta / span));
      },
      up: stop,
    });
    drag.current = { release: () => { unwatch(); unlock(); settle(); } };
    setDragging(true);
  };

  const grow = Math.max(0, MIN_HIT - (vertical ? handle.w : handle.h)) / 2;

  return (
    <div
      // Pointer only, so it says nothing to a screen reader: resize mode
      // ($mod+S) is the same job from the keyboard.
      aria-hidden="true"
      data-tile-gutter={dir}
      data-dragging={dragging ? 'true' : 'false'}
      className={`group absolute grid touch-none select-none place-items-center ${
        vertical ? 'cursor-col-resize' : 'cursor-row-resize'
      }`}
      style={{
        left: vertical ? handle.x - grow : handle.x,
        top: vertical ? handle.y : handle.y - grow,
        width: vertical ? handle.w + grow * 2 : handle.w,
        height: vertical ? handle.h : handle.h + grow * 2,
        zIndex,
      }}
      onPointerDown={onPointerDown}
      onLostPointerCapture={stop}
      onDoubleClick={(e) => {
        e.stopPropagation();
        dispatch(actions.equalizeLayout());
      }}
    >
      {/* group-active also keeps a finger on the divider: without a pressed
          style the browser hands it to the window alongside. */}
      <span
        aria-hidden="true"
        className={`pointer-events-none transition-opacity group-hover:opacity-100 group-active:opacity-100 ${
          dragging ? 'opacity-100' : 'opacity-0'
        } ${vertical ? 'h-full w-[2px]' : 'h-[2px] w-full'}`}
        style={{ backgroundColor: 'var(--theme-accent)' }}
      />
    </div>
  );
});

/**
 * Draggable dividers over the gaps between tiled windows.
 *
 * Mount after the windows: a gutter shares the z-index of the highest tiled
 * window, so DOM order puts it above the tiles while every floating window,
 * which stacks higher, still covers it.
 */
export function TileGutters() {
  const splits = useKernel(select.tileSplits);
  const windows = useKernel(select.visibleWindows);
  const launcherOpen = useKernel(select.isLauncherOpen);
  const tileDragging = useTileDragging();

  const tiled = windows.filter((w) => !w.floating);
  // A fullscreen tile covers the layout, so there is no gap to take hold of.
  // Nor while a tile is dragged: the gaps on screen are the preview's.
  if (launcherOpen || tileDragging || splits.length === 0 || tiled.some((w) => w.sn === SN.FULL)) return null;

  const zIndex = Math.min(MAX_Z, tiled.reduce((hi, w) => Math.max(hi, w.z), 1000));

  return (
    <>
      <style>{CURSOR_RULES}</style>
      {splits.map((split) => (
        <Gutter
          key={`${split.workspace}:${JSON.stringify(split.path)}:${split.dir}`}
          split={split}
          zIndex={zIndex}
        />
      ))}
    </>
  );
}

export default TileGutters;
