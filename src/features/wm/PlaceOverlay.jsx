import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { usePlaceView, cancelPlace, confirmPlace, ghostRect, HOLD_MS, HINT_MS } from './placeDrag.js';
import { LayoutPreview } from '../layouts/LayoutPreview.jsx';
import './placeDrag.css';

/** Above the taskbar and the start screen, below menus (9999). */
const Z = 8000;

const PANEL = {
  backgroundColor: 'var(--theme-surface-elevated)',
  borderColor: 'var(--theme-accent)',
  borderRadius: 'var(--theme-radius-sm)',
  boxShadow: 'var(--theme-shadow)',
  color: 'var(--theme-text)',
};
const MUTED = { color: 'var(--theme-text-muted)' };

/** A ring round the pointer or finger, filling until the tile lifts. */
function HoldRing({ x, y, type }) {
  const size = type === 'touch' ? 92 : 44;
  return (
    <svg
      data-place-hint
      aria-hidden="true"
      className="fixed pointer-events-none"
      style={{ left: x - size / 2, top: y - size / 2, zIndex: Z }}
      width={size}
      height={size}
      viewBox="0 0 44 44"
      fill="none"
    >
      <circle cx="22" cy="22" r="19" stroke="rgba(0,0,0,.45)" strokeWidth="5" />
      <circle
        className="place-sweep"
        cx="22"
        cy="22"
        r="19"
        stroke="#fff"
        strokeWidth="3"
        pathLength="100"
        strokeDasharray="100"
        transform="rotate(-90 22 22)"
        style={{ '--sweep': `${HOLD_MS - HINT_MS}ms` }}
      />
    </svg>
  );
}

/** The tile in hand, and under it what letting go would do. */
function Ghost({ place, name, caption }) {
  const box = ghostRect(place);
  const { item } = place;
  const Icon = item.kind === 'app' ? item.app.icon : null;
  return (
    <>
      <div
        data-place-ghost
        aria-hidden="true"
        className="fixed left-0 top-0 pointer-events-none select-none"
        style={{ transform: `translate3d(${box.x}px, ${box.y}px, 0)`, width: box.w, zIndex: Z + 1 }}
      >
        <div
          className={`place-lift ${item.kind === 'app' ? item.app.color : 'bg-slate-800'} flex flex-col justify-between overflow-hidden text-white shadow-2xl`}
          style={{ height: box.h }}
        >
          {item.kind === 'app' ? (
            <span className="p-2">{Icon && <Icon size={20} />}</span>
          ) : (
            <span className="flex-1 min-h-0 p-1.5 pb-0.5"><LayoutPreview desktop={item.entry.desktop} /></span>
          )}
          <span className="truncate px-2 pb-1 text-xs font-semibold">{name}</span>
        </div>
      </div>
      <div aria-hidden="true" className="fixed flex pointer-events-none select-none" style={captionAt(box, place.type)}>
        <div className="max-w-[280px] truncate border px-2 py-1 text-[12px] font-medium" data-place-caption style={PANEL}>
          {caption}
        </div>
      </div>
    </>
  );
}

/**
 * Under what is carried, or over it where there is no room under it or a finger
 * is there, and never off the side of the screen.
 */
function captionAt(box, type) {
  const half = 140;
  const mid = box.x + box.w / 2;
  const under = box.y + box.h + 8;
  const over = (type === 'touch' && box.y >= 44) || under + 30 > window.innerHeight;
  const across = mid < half + 8 ? { left: 8 }
    : mid > window.innerWidth - half - 8 ? { right: 8 }
      : { left: mid - half, width: half * 2, justifyContent: 'center' };
  return { ...across, top: over ? box.y - 36 : under, zIndex: Z + 1 };
}

const BUTTON = 'cursor-pointer border px-3 py-1.5 text-[12px] font-semibold disabled:cursor-not-allowed disabled:opacity-40';

/**
 * What placing a tile adds to the screen. The windows themselves, and the slot
 * the tile would take, are drawn as for a window drag (TileDragOverlay.jsx).
 */
export function PlaceOverlay() {
  const place = usePlaceView();
  const bar = useRef(null);
  const picking = place?.phase === 'pick';

  useEffect(() => () => cancelPlace(), []);
  // The keyboard goes to the bar, so what it does is read out from there.
  useEffect(() => {
    if (picking) bar.current?.focus({ preventScroll: true });
  }, [picking]);

  if (!place || place.phase === 'menu') return null;
  if (place.phase === 'press') return createPortal(<HoldRing {...place} />, document.body);

  const name = place.item.kind === 'app' ? place.item.app.title : place.item.entry.name;
  const idle = !place.armed ? 'Drag it into place' : picking ? 'Not a place for it' : 'Release to cancel';
  const moving = place.from !== undefined ? `From workspace ${place.from}: ` : '';
  const said = place.text ? `${moving}${place.text}` : idle;

  return createPortal(
    <div data-place-overlay className="font-sans">
      {/* Takes the pointer, so nothing in a window underneath answers it. */}
      <div
        data-place-scrim
        className="fixed inset-0"
        style={{ zIndex: Z, touchAction: 'none', cursor: picking ? 'crosshair' : 'grabbing' }}
      />
      {place.x !== undefined && <Ghost place={place} name={name} caption={said} />}
      {picking ? (
        <div
          ref={bar}
          data-place-bar
          role="dialog"
          aria-label={`Place ${name} in the layout`}
          tabIndex={-1}
          className="fixed bottom-4 left-1/2 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-wrap items-center gap-3 border px-4 py-2 outline-none"
          style={{ ...PANEL, zIndex: Z + 2 }}
        >
          <div className="min-w-0 leading-tight">
            <div className="text-[13px] font-semibold">
              Place {name}: <span role="status" aria-live="polite" data-place-choice>{said}</span>
            </div>
            <div className="text-[11px]" style={MUTED}>
              Click where it goes, or choose a side with the arrows, the middle with Space
              {place.mode === 'focus' && ', a screen edge with Shift+arrows'}. Enter places, Esc cancels.
            </div>
          </div>
          <button
            type="button"
            className={BUTTON}
            style={{ backgroundColor: 'var(--theme-accent)', borderColor: 'var(--theme-accent)', color: 'var(--theme-accent-text)' }}
            disabled={!place.text}
            onClick={confirmPlace}
          >
            Place
          </button>
          <button type="button" className={BUTTON} style={{ borderColor: 'var(--theme-border)' }} onClick={cancelPlace}>
            Cancel
          </button>
        </div>
      ) : (
        <div role="status" aria-live="polite" className="sr-only">Placing {name}: {said}</div>
      )}
    </div>,
    document.body,
  );
}

export default PlaceOverlay;
