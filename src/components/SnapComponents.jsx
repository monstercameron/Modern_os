import { useLayoutEffect, useRef } from 'react';
import { SN } from '../utils/constants.js';
import { placePopup } from '../utils/placePopup.js';

/*
 * The snap layouts that drop out of the maximize button, and the wait before
 * them. Each choice is a miniature screen with the window's share filled in, and
 * the choices are laid out as a map of that screen: full in the middle, halves
 * at the edges, quarters in the corners. The looks are in index.css.
 */

/*
 * Source order is the Tab order (full, halves, quarters), so the first button is
 * Full. `at` is the [row, column] on the map; `area` is the part of the
 * miniature screen that gets filled.
 */
const LAYOUTS = [
  { id: 'full', label: 'Full', at: [1, 1], area: '1 / 1 / 3 / 3', action: ['snap', SN.FULL] },
  { id: 'left', label: 'Left', at: [1, 0], area: '1 / 1 / 3 / 2', action: ['snap', SN.LEFT] },
  { id: 'right', label: 'Right', at: [1, 2], area: '1 / 2 / 3 / 3', action: ['snap', SN.RIGHT] },
  { id: 'top', label: 'Top', at: [0, 1], area: '1 / 1 / 2 / 3', action: ['snap', SN.TOP] },
  { id: 'bottom', label: 'Bottom', at: [2, 1], area: '2 / 1 / 3 / 3', action: ['snap', SN.BOTTOM] },
  { id: 'tl', label: 'Top Left', at: [0, 0], area: '1 / 1 / 2 / 2', action: ['snapQuad', 0] },
  { id: 'tr', label: 'Top Right', at: [0, 2], area: '1 / 2 / 2 / 3', action: ['snapQuad', 1] },
  { id: 'bl', label: 'Bottom Left', at: [2, 0], area: '2 / 1 / 3 / 2', action: ['snapQuad', 2] },
  { id: 'br', label: 'Bottom Right', at: [2, 2], area: '2 / 2 / 3 / 3', action: ['snapQuad', 3] },
];

const ARROWS = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

/** The picker's height, so that the wait opens on the side the picker will. */
const PICKER_HEIGHT = 140;

/** Places a popup against its parent, before it is first painted. */
function usePlacement(minHeight = 0) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const anchor = el.parentElement;
    const box = anchor.getBoundingClientRect();
    // Offset sizes, which the entrance animation does not disturb.
    const { left, above } = placePopup(
      box,
      { width: el.offsetWidth, height: Math.max(el.offsetHeight, minHeight) },
      { width: window.innerWidth, height: window.innerHeight },
    );
    el.style.left = `${Math.round(left - box.left - anchor.clientLeft)}px`;
    el.dataset.side = above ? 'above' : 'below';
  }, [minHeight]);
  return ref;
}

/** Shown while the pointer rests on maximize: a quarter doing one lap. */
export function SnapWait() {
  const ref = usePlacement(PICKER_HEIGHT);
  return (
    <div ref={ref} className="snap-popup snap-wait cursor-wait" aria-hidden="true" data-snap-wait data-popup>
      <span className="snap-screen">
        <span className="snap-region" />
      </span>
    </div>
  );
}

/**
 * @param {object} props
 * @param {(type: 'snap'|'snapQuad', target: string|number) => void} props.onPick
 */
export function SnapPicker({ onPick, onKeyDown, ...rest }) {
  const ref = usePlacement();

  // Arrows walk the map; anything else is the caller's.
  const walk = (e) => {
    const step = ARROWS[e.key];
    const from = LAYOUTS.find((l) => l.id === e.target.dataset.snapChoice);
    if (!step || !from || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) {
      onKeyDown?.(e);
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const [row, col] = [from.at[0] + step[0], from.at[1] + step[1]];
    const next = LAYOUTS.find((l) => l.at[0] === row && l.at[1] === col);
    if (next) e.currentTarget.querySelector(`[data-snap-choice="${next.id}"]`).focus();
  };

  return (
    <div
      ref={ref}
      className="snap-popup snap-picker cursor-default"
      role="group"
      aria-label="Snap layouts"
      data-snap-picker
      data-popup
      onKeyDown={walk}
      onDoubleClick={(e) => e.stopPropagation()}
      {...rest}
    >
      {LAYOUTS.map((l) => (
        <button
          key={l.id}
          type="button"
          aria-label={l.label}
          className="snap-cell cursor-pointer"
          style={{ gridRow: l.at[0] + 1, gridColumn: l.at[1] + 1 }}
          data-snap-choice={l.id}
          onClick={() => onPick(...l.action)}
        >
          <span className="snap-screen" aria-hidden="true">
            <span className="snap-region" style={{ gridArea: l.area }} />
          </span>
        </button>
      ))}
    </div>
  );
}