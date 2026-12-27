import React from 'react';
import { FocusThumb } from './FocusThumb.jsx';
import { tabFromThumb } from './focusView.js';
import { useWidgetEntry } from './tileWidget.js';
import { FACES } from './tileWidgetFaces.jsx';
import { shapeOf } from '../tiles/tileLiveliness.js';
import './tileWidget.css';

/** Padding: what a face cannot use of the tile's height. */
const CHROME_H = 20;

/** What a tile of this size has room for. */
export function roomOn({ w, h }) {
  const mini = w < 150 || h < 120;
  return {
    w,
    h,
    mini,
    large: w >= 280 && h >= 220,
    wide: shapeOf(w / h) === 'wide',
    /** How many lines of `line` px fit under `head` px of other things. */
    fit: (head, line) => Math.max(1, Math.floor((h - CHROME_H - head) / line)),
  };
}

/** A button on the widget. It does its one thing and leaves the tile where it is. */
function WidgetAction({ action, order }) {
  const Icon = action.icon;
  const keep = (e) => e.stopPropagation();
  return (
    <button
      type="button"
      className="fw-action"
      data-focus-action={order}
      aria-label={action.label}
      title={action.label}
      // The window behind would take these as a press on itself, and swap.
      onPointerDown={keep}
      onDoubleClick={keep}
      onClick={(e) => { e.stopPropagation(); action.run(); }}
      onKeyDown={(e) => {
        if (e.key !== 'Tab' || e.ctrlKey || e.altKey || e.metaKey) return;
        e.preventDefault();
        e.stopPropagation();
        tabFromThumb(e.currentTarget, e);
      }}
    >
      <Icon size={15} aria-hidden="true" />
    </button>
  );
}

/**
 * A miniature in the focus view: the press that swaps it in (FocusThumb), and
 * over its picture, where the app reads better that way, a widget made for the
 * size. FocusThumb's strip underneath still names it. The widget takes no
 * pointer except on its own buttons.
 */
export function FocusTile({ windowId, app, ...thumb }) {
  const entry = useWidgetEntry(windowId);
  const { place, delay = 0 } = thumb;
  const scale = place.slot.w / place.box.w;
  // However roomy the tile, the app's own text would be too small to read on it.
  const face = entry ? FACES[app?.id] : null;
  if (!face) return <FocusThumb {...thumb} />;

  const room = roomOn(place.slot);
  const act = (name) => () => entry.actions.current?.[name]?.();
  const { body, actions = [], screen = false } = face(entry.data, room, act);
  const describedBy = `fw-${windowId}`;

  return (
    <>
      <FocusThumb {...thumb} describedBy={describedBy} />
      <div
        className={`fw ${app.color}`}
        data-widget={app.id}
        data-screen={screen || undefined}
        data-size={room.mini ? 'mini' : room.large ? 'large' : 'small'}
        data-wide={room.wide || undefined}
        style={{ '--fv-scale': scale, '--fv-delay': `${delay}ms` }}
      >
        <div className="fw-body" id={describedBy}>{body}</div>
        {actions.length > 0 && (
          <div className="fw-foot">
            {actions.map((action, i) => (
              <WidgetAction key={action.id} action={action} order={place.index + (i + 1) / 10} />
            ))}
          </div>
        )}
      </div>
    </>
  );
}

export default FocusTile;
