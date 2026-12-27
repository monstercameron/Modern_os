import React, { forwardRef, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * The shell's window and control primitives.
 *
 * Title bars, tiled-window controls, taskbar previews and panel headers all
 * build from these, so they share sizes, radii, hover states and focus rings.
 * The looks live in index.css under "Window and control primitives" and read
 * only --theme-* tokens.
 */

const cx = (...parts) => parts.filter(Boolean).join(' ');

const TIP_DELAY = 350;
const TIP_GAP = 6;
const TIP_MARGIN = 8;

/*
 * A themed stand-in for the native `title` box. It hangs off <body> so that no
 * tile, rail or neighbouring window can clip it, and is kept inside the viewport.
 */
function Tooltip({ anchor, side, text }) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);

  useLayoutEffect(() => {
    const a = anchor.getBoundingClientRect();
    const t = ref.current.getBoundingClientRect();
    // Beside it, for a column of controls: above or below would cover the next one.
    if (side === 'left') {
      setPos({
        left: Math.round(Math.max(TIP_MARGIN, a.left - TIP_GAP - t.width)),
        top: Math.round(a.top + a.height / 2 - t.height / 2),
      });
      return;
    }
    const below = a.bottom + TIP_GAP;
    const above = a.top - TIP_GAP - t.height;
    const fitsBelow = below + t.height <= window.innerHeight - TIP_MARGIN;
    const goAbove = side === 'top' ? above >= TIP_MARGIN : !fitsBelow;
    const centred = a.left + a.width / 2 - t.width / 2;
    setPos({
      left: Math.round(Math.max(TIP_MARGIN, Math.min(centred, window.innerWidth - TIP_MARGIN - t.width))),
      top: Math.round(goAbove ? above : below),
    });
  }, [anchor, side, text]);

  return createPortal(
    // Hidden from assistive tech: the button's aria-label already says it.
    <div
      ref={ref}
      className="wc-tooltip"
      aria-hidden="true"
      data-wc-tooltip
      style={pos ?? { left: 0, top: 0, visibility: 'hidden' }}
    >
      {text}
    </div>,
    document.body,
  );
}

/** Show on a resting pointer or on Tab; hide on any press, key, scroll or drag. */
function useTooltip() {
  const [anchor, setAnchor] = useState(null);
  const timer = useRef(null);

  const hide = useCallback(() => {
    clearTimeout(timer.current);
    setAnchor(null);
  }, []);

  const showSoon = useCallback((el) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      // A drag in flight holds the cursor (utils/cursorLock.js).
      if (!document.documentElement.dataset.cursorLock) setAnchor(el);
    }, TIP_DELAY);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (!anchor) return undefined;
    window.addEventListener('keydown', hide, true);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('blur', hide);
    return () => {
      window.removeEventListener('keydown', hide, true);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('blur', hide);
    };
  }, [anchor, hide]);

  return { anchor, hide, showSoon, show: setAnchor };
}

/**
 * An icon button.
 * @param {object} props
 * @param {string} props.label accessible name, also the tooltip
 * @param {string} [props.title] tooltip text, when it should differ from the name
 * @param {'top'|'bottom'|'left'} [props.tooltipSide]
 * @param {'default'|'danger'|'accent'} [props.variant]
 * @param {'sm'|'md'|'lg'} [props.size]
 */
export const WindowControlButton = forwardRef(function WindowControlButton(
  {
    label, title, tooltipSide = 'bottom', variant = 'default', size = 'md', className, children,
    onPointerEnter, onPointerLeave, onPointerDown, onClick, onKeyUp, onBlur, ...rest
  },
  ref,
) {
  const { anchor, hide, show, showSoon } = useTooltip();
  const tip = title ?? label;

  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-label={label}
        data-variant={variant}
        data-size={size}
        className={cx('wc-btn', className)}
        {...rest}
        onPointerEnter={(e) => {
          // With a button held this is a drag passing over, not a resting pointer.
          if (e.pointerType !== 'touch' && !e.buttons) showSoon(e.currentTarget);
          onPointerEnter?.(e);
        }}
        onPointerLeave={(e) => { hide(); onPointerLeave?.(e); }}
        onPointerDown={(e) => { hide(); onPointerDown?.(e); }}
        onClick={(e) => { hide(); onClick?.(e); }}
        // Tab only: a window focuses its first control on activation, and that
        // must not raise a tooltip.
        onKeyUp={(e) => {
          if (e.key === 'Tab') show(e.currentTarget);
          onKeyUp?.(e);
        }}
        onBlur={(e) => { hide(); onBlur?.(e); }}
      >
        {children}
      </button>
      {anchor && tip && <Tooltip anchor={anchor} side={tooltipSide} text={tip} />}
    </>
  );
});

// Where a window's own controls sit, tiled or floating, so they stay put when it
// moves between the two.
const TOP_CENTRE = 'absolute top-1.5 inset-x-0 mx-auto w-max';

/*
 * The fade a window's cluster makes: in gently, out quickly. Keyboard focus
 * inside brings it back regardless (the [data-autohide] rule in index.css).
 *
 * It takes clicks only from the tick after it shows. A tap on a touch screen
 * shows the cluster and then delivers its click, all in one go, so tapping
 * where a hidden Close sits would otherwise close the window.
 */
function useReveal(shown) {
  const [clickable, setClickable] = useState(false);

  useEffect(() => {
    if (!shown) return undefined;
    const timer = setTimeout(() => setClickable(true));
    return () => { clearTimeout(timer); setClickable(false); };
  }, [shown]);

  if (shown === undefined) return null;
  const timing = `var(--motion-${shown ? 'normal' : 'fast'}) ease-out`;
  return {
    opacity: shown ? 1 : 0,
    translate: shown ? '0 0' : '0 -3px',
    pointerEvents: shown && clickable ? 'auto' : 'none',
    transition: `opacity ${timing}, translate ${timing}`,
  };
}

/**
 * A framed cluster of controls.
 * @param {object} props
 * @param {'top-center'} [props.placement] pin it to the top middle of its box
 * @param {boolean} [props.shown] give it to have the cluster fade away while false
 */
export const WindowControlGroup = forwardRef(function WindowControlGroup(
  { placement, shown, className, children, ...rest },
  ref,
) {
  const reveal = useReveal(shown);
  return (
    <div
      ref={ref}
      className={cx('wc-group', placement === 'top-center' && TOP_CENTRE, className)}
      style={reveal ?? undefined}
      data-autohide={reveal ? '' : undefined}
      {...rest}
    >
      {children}
    </div>
  );
});

/** Header of a dialog, panel or preview: icon, title, extras, then actions. */
export function WindowHeaderBar({
  icon, title, as: Title = 'h2', titleClassName, actions, className, children, ...rest
}) {
  return (
    <header className={cx('wc-header', className)} {...rest}>
      {icon}
      <Title className={cx('text-[13px] font-semibold truncate min-w-0', titleClassName)}>{title}</Title>
      {children}
      <div className="ml-auto flex items-center gap-0.5 shrink-0">{actions}</div>
    </header>
  );
}
