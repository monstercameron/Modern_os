/**
 * Window controls on a start screen tile.
 *
 * A mark in the top-left corner says the app has windows. Hovering the tile, or
 * reaching it with the keyboard, shows a small bar of window controls, placed
 * clear of the title, the ⋯ button and the face's own controls. How much of it
 * there is, and where, comes from tileLiveliness.
 */

import React, { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AppWindow, ArrowUpRight, ChevronDown, ChevronUp, LayoutGrid, Maximize2, Minimize2, Move, X,
} from 'lucide-react';
import { WindowControlButton, WindowControlGroup } from '../../components/WindowControls.jsx';
import { SN } from '../../utils/constants.js';
import { describeWindow, runWindowAction } from '../wm/tileWindows.js';
import { TileTab } from './tileTab.js';

const ICON = { size: 12, strokeWidth: 1.5, absoluteStrokeWidth: true, 'aria-hidden': true };

const stop = (e) => e.stopPropagation();

const BAR_AT = {
  top: 'right-[18px] top-0.5',
  middle: 'left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2',
  bottom: 'bottom-1 left-0.5',
};
const CAPTION_AT = {
  top: 'right-[18px] top-[30px]',
  // Above the bar: the face's controls are below it.
  middle: 'left-1/2 top-[calc(50%-31px)] -translate-x-1/2',
};

const PANEL = {
  background: 'var(--theme-surface-elevated)',
  color: 'var(--theme-text)',
  // Longhand, so the mark can go dashed on its own.
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: 'var(--theme-chrome-border)',
  borderRadius: 'var(--theme-radius-sm)',
};

/** The buttons for a window, or for an app that has none, in display order. */
function buttonsFor({ app, windows, target, onOpen, onFloat }) {
  if (!target) {
    return [
      {
        key: 'open',
        rank: 0,
        label: `Open ${app.title}`,
        tip: 'Open',
        icon: <ArrowUpRight {...ICON} />,
        run: (e) => {
          const r = e.currentTarget.closest('[data-tile]').getBoundingClientRect();
          onOpen(app, { tilePosition: { x: r.left, y: r.top, w: r.width, h: r.height } });
        },
      },
      {
        key: 'openFloating',
        rank: 1,
        label: `Open ${app.title} floating`,
        tip: 'Open floating',
        icon: <Move {...ICON} />,
        run: onFloat,
      },
    ];
  }

  const number = windows.indexOf(target) + 1;
  const several = windows.length > 1;
  const make = (key, rank, verb, op, icon, extra) => ({
    key,
    rank,
    label: `${verb} ${app.title}${several ? ` window ${number}` : ''}`,
    tip: several ? `${verb} window ${number}` : verb,
    icon,
    run: () => runWindowAction(app, { op, id: target.id }),
    ...extra,
  });
  const max = target.sn === SN.FULL;

  return [
    make('focus', 1, 'Focus', 'focus', <AppWindow {...ICON} />),
    target.floating && !max
      ? make('float', 3, 'Tile', 'tile', <LayoutGrid {...ICON} />)
      : make('float', 3, 'Float', 'float', <Move {...ICON} />),
    target.m
      ? make('minimize', 2, 'Restore', 'restore', <ChevronUp {...ICON} />)
      : make('minimize', 2, 'Minimize', 'minimize', <ChevronDown {...ICON} />),
    max
      ? make('maximize', 4, 'Restore size of', 'unmaximize', <Minimize2 {...ICON} />)
      : make('maximize', 4, 'Maximize', 'maximize', <Maximize2 {...ICON} />),
    make('close', 0, 'Close', 'close', <X {...ICON} />, { variant: 'danger' }),
  ];
}

export function TileWindowControls({
  app, liveliness, windows, target, hovered, menuOpen, hidden, onPick, onOpen, onFloat,
}) {
  const ref = useRef(null);
  const tabIndex = useContext(TileTab) ? 0 : -1;
  /** The tile, or something in it, holds focus that came from the keyboard. */
  const [keyboard, setKeyboard] = useState(false);
  /** A screen that cannot hover opens the bar by tapping the mark. */
  const [tapped, setTapped] = useState(false);
  const touch = window.matchMedia?.('(hover: none)').matches;
  const tileOf = () => ref.current?.closest('[data-tile]');

  const count = windows.length;
  const several = count > 1;
  const { buttons, buttonsBesidePicker, caption } = liveliness.windows;
  const room = several ? buttonsBesidePicker : buttons;
  const open = !hidden && room > 0 && (hovered || keyboard || tapped);

  useEffect(() => {
    const tile = tileOf();
    if (!tile) return undefined;
    const onIn = (e) => {
      let visible = true;
      try { visible = e.target.matches(':focus-visible'); } catch { /* no such selector */ }
      setKeyboard(visible);
    };
    const onOut = (e) => { if (!tile.contains(e.relatedTarget)) setKeyboard(false); };
    tile.addEventListener('focusin', onIn);
    tile.addEventListener('focusout', onOut);
    return () => {
      tile.removeEventListener('focusin', onIn);
      tile.removeEventListener('focusout', onOut);
    };
  }, []);

  useEffect(() => {
    if (!tapped) return undefined;
    const away = (e) => { if (!tileOf()?.contains(e.target)) setTapped(false); };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [tapped]);

  // A pick lasts as long as the bar or the menu that acts on it.
  useEffect(() => {
    if (!open && !menuOpen) onPick(null);
  }, [open, menuOpen, onPick]);

  // Closing the last window takes the focused button with it.
  const hadFocus = useRef(false);
  useLayoutEffect(() => {
    if (!hadFocus.current) return;
    hadFocus.current = false;
    if (document.activeElement === document.body) {
      tileOf()?.querySelector('[data-tile-open]')?.focus({ preventScroll: true });
    }
  }, [count]);

  const number = target ? windows.indexOf(target) + 1 : 0;
  const allHidden = count > 0 && windows.every((w) => w.m);
  // The mark has to fit in the frame's padding, or it sits on the title.
  const small = liveliness.padding < 12;
  // Two buttons in the corner cover no title, wherever the full bar would go.
  const place = target ? liveliness.windows.place : 'top';

  const shown = buttonsFor({ app, windows, target, onOpen, onFloat });
  const kept = [...shown].sort((a, b) => a.rank - b.rank).slice(0, room);

  const press = (run) => (e) => {
    e.stopPropagation();
    // The second click of a double-click would land on whatever replaced this.
    if (e.detail > 1) return;
    // Acting pins the window, or hiding it would move the controls to another.
    if (target) onPick(target.id);
    hadFocus.current = keyboard;
    setTapped(false);
    run(e);
  };

  const Mark = touch ? 'button' : 'span';

  return (
    <span ref={ref} className="contents" data-tile-windows={count}>
      {count > 0 && !open && (
        <Mark
          data-window-mark={allHidden ? 'minimized' : 'open'}
          {...(touch
            ? {
              type: 'button',
              tabIndex,
              'data-tile-control': true,
              'aria-label': `Window controls for ${app.title}, ${count} open`,
              onPointerDown: stop,
              onClick: (e) => { e.stopPropagation(); setTapped(true); },
            }
            : { 'aria-hidden': true })}
          className={`absolute z-[3] flex items-center justify-center gap-0.5 font-bold leading-none tabular-nums ${
            small ? 'left-0 top-0 h-2.5 min-w-2.5 px-px text-[8px]' : 'left-px top-px h-3.5 min-w-3.5 px-0.5 text-[9px]'
          } ${touch ? 'cursor-pointer' : 'pointer-events-none'}`}
          style={{ ...PANEL, ...(allHidden ? { borderStyle: 'dashed', color: 'var(--theme-text-muted)' } : {}) }}
        >
          {!small && <AppWindow size={9} aria-hidden="true" />}
          {several && <span>{count}</span>}
        </Mark>
      )}

      {open && (
        <>
          <WindowControlGroup
            role="group"
            aria-label={target
              ? `${app.title} window controls${several ? `, window ${number} of ${count}` : ''}`
              : `Open ${app.title}`}
            data-tile-control
            data-window-bar={place}
            className={`absolute z-[4] cursor-default ${BAR_AT[place]}`}
            onPointerDown={stop}
            onClick={stop}
          >
            {several && (
              <>
                <WindowControlButton
                  data-tile-control
                  tabIndex={tabIndex}
                  data-window-action="pick"
                  label={`Window ${number} of ${count}, ${describeWindow(target)}. Show next window`}
                  title={`Window ${number} of ${count}: ${describeWindow(target)}`}
                  size="sm"
                  className="h-5 w-7 cursor-pointer text-[10px] font-semibold tabular-nums"
                  onPointerDown={stop}
                  onClick={(e) => { e.stopPropagation(); onPick(windows[number % count].id); }}
                >
                  {number}/{count}
                </WindowControlButton>
                <span className="sr-only" aria-live="polite">
                  {`Window ${number} of ${count}, ${describeWindow(target)}`}
                </span>
              </>
            )}
            {shown.filter((b) => kept.includes(b)).map((b) => (
              <WindowControlButton
                key={b.key}
                data-tile-control
                tabIndex={tabIndex}
                data-window-action={b.key}
                label={b.label}
                title={b.tip}
                variant={b.variant}
                size="sm"
                className="h-5 w-5 cursor-pointer"
                onPointerDown={stop}
                onClick={press(b.run)}
              >
                {b.icon}
              </WindowControlButton>
            ))}
          </WindowControlGroup>

          {several && caption && (
            <span
              data-window-caption
              aria-hidden="true"
              className={`pointer-events-none absolute z-[4] max-w-[calc(100%-22px)] truncate px-1.5 text-[10px] leading-4 ${CAPTION_AT[place]}`}
              style={PANEL}
            >
              {`Window ${number} · ${describeWindow(target)}`}
            </span>
          )}
        </>
      )}
    </span>
  );
}
