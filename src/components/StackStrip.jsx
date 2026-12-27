import React, { useLayoutEffect, useRef } from 'react';
import { ChevronDown, SquareSplitHorizontal } from 'lucide-react';
import { WindowControlButton } from './WindowControls.jsx';
import { useKernel, dispatch, actions, select } from '../kernel/index.js';
import { hintStackDirection } from '../features/wm/stackMotion.js';

const contain = (e) => e.stopPropagation();

/* The window coming up can stay hidden for a frame or two, and focus() on a
   hidden control does nothing, so try again until it takes. */
const focusWhenShown = (selector, frames = 10) => requestAnimationFrame(() => {
  const el = document.querySelector(selector);
  el?.focus();
  if (frames > 1 && (!el || document.activeElement !== el)) focusWhenShown(selector, frames - 1);
});

/* Next and unstack stay out of sight until the pill is pointed at or tabbed
   into, or always where there is no hover. Appears at once, fades on leaving. */
const REVEAL = 'h-5 w-5 cursor-pointer rounded-full opacity-0 transition-[opacity,background-color,color] duration-150 group-hover/pill:opacity-100 group-hover/pill:duration-0 group-has-[:focus-visible]/pill:opacity-100 [@media(hover:none)]:opacity-100';

/**
 * The pill floating inside the right edge of a stacked window tile: a dot per
 * window, and on hover, show the next one or give the one showing a slot of its
 * own. It takes no layout space.
 *
 * `stack` is the BSP leaf: { id: the window showing, stack: every member }.
 */
export function StackStrip({ stack }) {
  const windows = useKernel(select.allWindows);
  const titles = stack.stack.map((id) => windows.find((w) => w.id === id)?.t ?? 'window');
  const index = stack.stack.indexOf(stack.id);
  const dots = useRef(null);

  // With more dots than fit, keep the one for the window showing in view.
  useLayoutEffect(() => {
    const list = dots.current;
    const centre = () => {
      const dot = list.querySelector('[aria-current]');
      if (dot) list.scrollTop = dot.offsetTop - (list.clientHeight - dot.offsetHeight) / 2;
    };
    centre();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(centre);
    watch.observe(list);
    return () => watch.disconnect();
  }, [index, stack.stack.length]);

  const next = (e) => {
    const id = stack.stack[(index + 1) % stack.stack.length];
    // Forward even where the order wraps back to the first dot.
    hintStackDirection(1);
    dispatch(actions.cycleStack(stack.id));
    // Keyboard users stay on the button, now on the window that came up.
    if (e.detail === 0) focusWhenShown(`[data-window-id="${id}"] [data-stack-next]`);
  };

  return (
    <div
      role="group"
      aria-label={`Stack of ${stack.stack.length} windows`}
      data-stack-strip
      // 12px in from the edge clears the content's scrollbar. The box is always
      // its open size, so Next does not move from under the pointer on a swap.
      className="group/pill absolute inset-y-0 right-3 z-20 my-auto flex h-max max-h-[calc(100%-16px)] w-5 flex-col items-center py-0.5"
      onPointerDown={contain}
      onClick={contain}
      onDoubleClick={contain}
    >
      {/* The pill itself: around the dots at rest, around everything on hover. */}
      <span
        aria-hidden="true"
        className="absolute inset-x-1 inset-y-[18px] -z-10 rounded-full border opacity-80 shadow-sm backdrop-blur-sm transition-all duration-150 group-hover/pill:inset-0 group-hover/pill:opacity-100 group-hover/pill:duration-0 group-has-[:focus-visible]/pill:inset-0 group-has-[:focus-visible]/pill:opacity-100 [@media(hover:none)]:inset-0"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--theme-surface-elevated) 88%, transparent)',
          borderColor: 'color-mix(in srgb, var(--theme-chrome-border), var(--theme-text) 12%)',
        }}
      />

      <WindowControlButton
        label={`Next in stack, showing ${titles[index]}, ${index + 1} of ${stack.stack.length}`}
        title="Next in stack"
        tooltipSide="left"
        className={REVEAL}
        data-stack-next
        onClick={next}
      >
        <ChevronDown size={13} />
      </WindowControlButton>

      {/* Grows a dot per window, up to eight or what a short tile has room for;
          past that it scrolls. */}
      <div
        ref={dots}
        data-stack-dots
        className="relative flex max-h-24 min-h-3 w-full flex-col items-center overflow-y-auto overscroll-contain [scrollbar-width:none]"
      >
        {stack.stack.map((id, i) => (
          <WindowControlButton
            key={id}
            label={`Show ${titles[i]}, ${i + 1} of ${stack.stack.length}`}
            title={titles[i]}
            tooltipSide="left"
            aria-current={i === index ? 'true' : undefined}
            data-stack-pip={id}
            className="group h-3 w-full cursor-pointer bg-transparent"
            onClick={(e) => {
              dispatch(actions.focusWindow(id));
              // Keyboard users stay on the dot, now on the window that came up.
              if (e.detail === 0) focusWhenShown(`[data-window-id="${id}"] [data-stack-pip="${id}"]`);
            }}
          >
            <span
              className={`block w-1.5 rounded-full transition-all group-hover:scale-125 ${i === index ? 'h-2.5' : 'h-1.5'}`}
              style={{ backgroundColor: i === index ? 'var(--theme-accent)' : 'var(--theme-text-muted)' }}
            />
          </WindowControlButton>
        ))}
      </div>

      <WindowControlButton
        label={`Unstack ${titles[index]}`}
        title="Unstack this window"
        tooltipSide="left"
        className={REVEAL}
        data-stack-unstack
        onClick={() => dispatch(actions.unstackWindow(stack.id))}
      >
        <SquareSplitHorizontal size={12} />
      </WindowControlButton>
    </div>
  );
}

export default StackStrip;
