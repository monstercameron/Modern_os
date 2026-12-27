/**
 * The start screen's header: All apps, the filter, the tile zoom and the help.
 *
 * One row on the tile grid's margins, every control the same height; on a phone
 * the zoom and help take a second row. See startBar.css.
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowDown, Minus, Plus, Search, X } from 'lucide-react';
import { RoundButton } from './AppList.jsx';
import { MIN_ZOOM, MAX_ZOOM } from '../../hooks/useTileZoom.js';
import { KEEP_KEY } from './keepOpen.js';
import './startBar.css';

/**
 * Every key and pointer hint for the board. In `keys`, an array is a chord and
 * a string is something done with the pointer; any one of them will do.
 */
const HELP = [
  { keys: [['Arrows']], does: 'Move between tiles' },
  { keys: [['Enter'], 'click'], does: 'Open' },
  { keys: [[KEEP_KEY, 'Enter'], [KEEP_KEY, 'click']], does: 'Open and keep Start up' },
  { keys: [['Shift', 'Enter'], 'hold a tile'], does: 'Place it on the desktop' },
  { keys: [['PageUp'], ['PageDown']], does: 'Pan the board' },
];

const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta']);

function Chord({ keys }) {
  if (typeof keys === 'string') return keys;
  // Unbroken: on a narrow phone a line may end between chords, not inside one.
  return (
    <span className="whitespace-nowrap">
      {keys.map((key, i) => (
        <React.Fragment key={key}>
          {i > 0 && '+'}
          {key === 'click' ? key : <kbd>{key}</kbd>}
        </React.Fragment>
      ))}
    </span>
  );
}

/**
 * The "?" button and its list of hints. The list is always in the page, out of
 * sight until asked for, so that a screen reader has it either way.
 */
function StartHelp() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const panelId = useId();
  const listId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const outside = (node) => !rootRef.current?.contains(node);
    const onPointerDown = (e) => { if (outside(e.target)) setOpen(false); };
    const onKeyDown = (e) => {
      // Escape puts the list away and nothing else: not the filter, not Start.
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      } else if (!MODIFIERS.has(e.key) && outside(e.target)) setOpen(false);
    };
    // Captured on the window, which is ahead of the keymap's own Escape.
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  return (
    <div
      ref={rootRef}
      className="start-help"
      data-start-help
      // A pointer leaves the keyboard where it was, so typing still filters.
      onMouseDown={(e) => e.preventDefault()}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
    >
      <button
        type="button"
        aria-label="Keyboard and mouse help"
        aria-expanded={open}
        aria-controls={panelId}
        aria-describedby={listId}
        onClick={() => setOpen((was) => !was)}
      >
        ?
      </button>
      <div id={panelId} role="group" aria-label="Keyboard and mouse" className={open ? 'start-help-panel' : 'sr-only'}>
        {/* Named apart from the panel, whose own name would be all that was read. */}
        <dl id={listId}>
          {HELP.map(({ keys, does }) => (
            <React.Fragment key={does}>
              <dt>
                {keys.map((chord, i) => (
                  <React.Fragment key={String(chord)}>
                    {i > 0 && ' or '}
                    <Chord keys={chord} />
                  </React.Fragment>
                ))}
              </dt>
              <dd>
                {does}
                {/* A pause between one hint and the next when read out in a run. */}
                <span className="sr-only">. </span>
              </dd>
            </React.Fragment>
          ))}
        </dl>
      </div>
    </div>
  );
}

/**
 * `count` reads "36 apps", or "3 of 36" while filtering. `onStep` takes 1 to
 * zoom in, -1 out and 0 back to 100%.
 */
export function StartBar({ query, onQuery, onClear, inputRef, count, zoom, onZoom, onStep, onShowAll }) {
  const percent = `${Math.round(zoom * 100)}%`;
  return (
    <div className="start-bar" data-start-bar>
      {onShowAll && <RoundButton icon={<ArrowDown size={16} />} label="All apps" onClick={onShowAll} />}

      {/* Always here so the affordance is visible, but typing reaches it
          without it having focus. */}
      <label className="start-filter" data-filter-box data-filtering={query ? '' : undefined}>
        <Search size={14} aria-hidden="true" className="shrink-0" style={{ color: 'var(--theme-text-muted)' }} />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder="Type to filter apps"
          aria-label="Filter apps"
          spellCheck={false}
        />
        <span className="start-count">{count}</span>
        {query && (
          <button type="button" className="grid h-6 w-6 shrink-0 place-items-center" onClick={onClear} aria-label="Clear filter">
            <X size={14} style={{ color: 'var(--theme-text-muted)' }} />
          </button>
        )}
      </label>

      <div className="start-zoom" data-zoom-controls role="group" aria-label="Tile zoom">
        <button
          type="button"
          className="cursor-zoom-out disabled:cursor-not-allowed disabled:opacity-40"
          onClick={() => onStep(-1)}
          disabled={zoom <= MIN_ZOOM}
          aria-label="Zoom out"
        >
          <Minus size={14} />
        </button>
        <input
          type="range"
          className="cursor-ew-resize"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step={0.05}
          value={zoom}
          onChange={(e) => onZoom(Number(e.target.value))}
          aria-label="Tile zoom level"
          aria-valuetext={percent}
          style={{ accentColor: 'var(--theme-accent)' }}
        />
        <button
          type="button"
          className="cursor-zoom-in disabled:cursor-not-allowed disabled:opacity-40"
          onClick={() => onStep(1)}
          disabled={zoom >= MAX_ZOOM}
          aria-label="Zoom in"
        >
          <Plus size={14} />
        </button>
        <button
          type="button"
          data-zoom-level
          // At 100% there is nothing to reset. Not “disabled”, which would drop keyboard focus.
          className={zoom === 1 ? 'cursor-default' : 'cursor-pointer'}
          aria-disabled={zoom === 1 || undefined}
          onClick={() => onStep(0)}
          aria-label="Reset zoom to 100%"
          title="Reset zoom"
        >
          {percent}
        </button>
      </div>

      <StartHelp />
    </div>
  );
}

export default StartBar;
