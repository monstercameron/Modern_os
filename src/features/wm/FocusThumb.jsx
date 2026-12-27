import React from 'react';
import { LABEL_H } from '../../kernel/layout/ring.js';
import { tabFromThumb } from './focusView.js';
import './focusView.css';

/**
 * A miniature's one target: all of it. The window underneath is inert, and the
 * click bubbles to the window, which takes focus as any click does, and with it
 * the middle. A press that travels drags it instead (tileDrag.js).
 *
 * `place` is the window's place in the view. The frame and label are drawn at
 * their real size, so they divide by the scale the window is shown at.
 */
export function FocusThumb({
  title, icon: Icon, place, stacked = 1, delay = 0, onContextMenu, onPointerDown, describedBy,
}) {
  const name = stacked > 1 ? `${title}, stack of ${stacked}` : title;
  return (
    <button
      type="button"
      className="fv-thumb cursor-pointer"
      data-focus-thumb={place.index}
      // Moves it to that side (focusSideKeys.js).
      aria-keyshortcuts="ArrowUp ArrowRight ArrowDown ArrowLeft"
      aria-label={`Show ${name} in the center`}
      aria-describedby={describedBy}
      style={{
        '--fv-scale': place.slot.w / place.box.w,
        '--fv-delay': `${delay}ms`,
        '--fv-label': `${LABEL_H}px`,
      }}
      onContextMenu={onContextMenu}
      onPointerDown={onPointerDown}
      onKeyDown={(e) => {
        if (e.key !== 'Tab' || e.ctrlKey || e.altKey || e.metaKey) return;
        e.preventDefault();
        e.stopPropagation();
        tabFromThumb(e.currentTarget, e);
      }}
    >
      <span aria-hidden="true" className="fv-face">
        <span className="fv-label">
          {Icon && typeof Icon !== 'string' ? <Icon size={12} className="shrink-0" /> : null}
          <span className="truncate">{title}</span>
          {stacked > 1 && <span className="fv-count">{stacked}</span>}
        </span>
      </span>
    </button>
  );
}

export default FocusThumb;
