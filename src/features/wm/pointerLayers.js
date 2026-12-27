/**
 * What the mouse does to the stacking order.
 *
 * Moving off a floating window onto a tile brings the tiles forward, and the
 * floating windows drop behind them. Nothing else about the pointer's travel
 * changes the order: crossing tiles on the way to a floating window leaves it
 * where it is, and hovering never brings a dropped one back. With
 * focus-follows-mouse off, only presses count.
 *
 * It watches the pointer rather than each window's mouseenter because windows
 * also move out from under a still pointer (closed, snapped, sent away), and
 * that is not the user leaving them.
 */

import { useEffect } from 'react';
import { store, dispatch, actions, select } from '../../kernel/index.js';
import { SN } from '../../utils/constants.js';

/** Straying this far past a floating window's edge, reaching to resize it, is not leaving. */
export const EDGE_GRACE = 8;

const findWindow = (id) => store.getState().windows.find((w) => w.id === id);

/**
 * What the pointer is on: a floating window, a tile, nothing that matters (a
 * gap between tiles, or a menu), or something else, such as the taskbar.
 */
function surfaceAt(el) {
  // A focus view miniature is a button: only its click brings its window up.
  // A button on its widget does not even do that.
  if (el?.closest?.('[data-focus-thumb], [data-focus-action]')) return { kind: 'between' };
  const id = el?.closest?.('[data-window]')?.getAttribute('data-window-id');
  const win = id ? findWindow(id) : null;
  if (win) {
    // A tile, maximized or not.
    if (!win.floating) return { kind: 'tile', win };
    // A dropped floater only shows through the gaps, and counts as one.
    if (win.behindTiles) return { kind: 'between' };
    return { kind: win.sn === SN.FULL ? 'other' : 'floater', win };
  }
  if (el?.matches?.('[data-desktop], [data-desktop-area], [data-window-layer]')
    || el?.closest?.('[data-tile-gutter], [role="menu"]')) return { kind: 'between' };
  return { kind: 'other' };
}

/** Within the window's rectangle, or just outside it. */
const near = ({ b }, x, y) => x >= b.x - EDGE_GRACE && x <= b.x + b.w + EDGE_GRACE
  && y >= b.y - EDGE_GRACE && y <= b.y + b.h + EDGE_GRACE;

export function watchPointerLayers(target = window) {
  /** The floating window the pointer is on or has just come from: {id, b}. */
  let from = null;

  /** It, if it is still where the pointer left it and still in front. */
  const stillThere = () => {
    const win = from && findWindow(from.id);
    const here = win && win.b === from.b && win.floating && !win.m && !win.behindTiles
      && win.ws === store.getState().workspaces.current;
    return here ? win : null;
  };

  const onMove = (e) => {
    // A held button is a drag, a resize or a selection, never a departure.
    if (e.pointerType === 'touch' || e.buttons) return;
    const { kind, win } = surfaceAt(e.target);
    if (kind === 'floater') from = { id: win.id, b: win.b };
    if (kind === 'floater' || kind === 'between') return;

    const left = kind === 'tile' ? stillThere() : null;
    if (!left) {
      from = null;
      return;
    }
    // Still at its edge, or in one of its menus: decide on a later move.
    if (near(left, e.clientX, e.clientY) || document.querySelector('body > [role="menu"]')) return;
    from = null;
    if (select.focusFollowsMouse(store.getState())) dispatch(actions.focusWindow(win.id));
  };

  const onDown = (e) => {
    const { kind, win } = surfaceAt(e.target);
    // Pressing on a tile goes to it. Its float, hide and close buttons are
    // commands, and leave the floating windows where they are.
    if (kind === 'tile' && !e.target.closest('[data-tiled-controls]')) {
      dispatch(actions.focusWindow(win.id));
    }
  };

  // After a drag or a resize the pointer may be anywhere; only a release on
  // the floating window itself leaves it able to be departed from.
  const onUp = (e) => {
    const { kind, win } = surfaceAt(e.target);
    if (kind === 'between') return;
    from = kind === 'floater' && near(win, e.clientX, e.clientY) ? { id: win.id, b: win.b } : null;
  };

  // Out of the browser window altogether: wherever it returns is a fresh start.
  const onOut = (e) => {
    if (!e.relatedTarget) from = null;
  };

  const listeners = [['pointermove', onMove], ['pointerdown', onDown], ['pointerup', onUp], ['pointerout', onOut]];
  for (const [type, listener] of listeners) target.addEventListener(type, listener, true);
  return () => {
    for (const [type, listener] of listeners) target.removeEventListener(type, listener, true);
  };
}

export function usePointerLayers() {
  useEffect(() => watchPointerLayers(window), []);
}
