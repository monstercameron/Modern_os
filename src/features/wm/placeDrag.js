/**
 * Press and hold a tile on the start screen, then put it where it should go.
 *
 * The hold lifts the tile, the start screen steps aside for the desktop, and the
 * tile is placed as a window is dragged (kernel/place.js): the windows move to
 * show the result through tileDrag.js's preview. Nothing in the kernel changes
 * until the release, and the start screen is only hidden, so cancelling finds it
 * as it was.
 *
 * A press that moves before the hold is up is not one: a mouse reorders the
 * tiles (hooks/useTileDrag.js) and a finger pans. Once the tile has lifted,
 * neither of those happens.
 *
 * A finger held still gets the tile's menu, and moving on from there places the
 * tile. The menu's "Place in layout" does the same with no button held: point
 * and click, or choose with the arrows.
 */

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { LayoutGrid } from 'lucide-react';
import { store, dispatch, actions, ActionTypes } from '../../kernel/index.js';
import { bringApp, bringSnapshot, openPlacement } from '../../kernel/place.js';
import { lockCursor } from '../../utils/cursorLock.js';
import { watchHold } from '../../utils/pointerHold.js';
import eventBus, { TOPICS } from '../../utils/eventBus.js';
import { notice } from '../layouts/layoutCommands.js';
import { getLayout } from '../layouts/savedLayouts.js';
import { placeSnapshot, cannotPlace } from '../snapshots/snapshotCommands.js';
import { showDragView, settleDragView, ARM_DISTANCE } from './tileDrag.js';

/** How long a press must rest before the tile lifts. */
export const HOLD_MS = 500;
/** A press shorter than this is a click, and shows nothing. */
export const HINT_MS = 150;
/**
 * Travel that makes a press something else than a hold. A mouse's is the travel
 * that starts a reorder, so one of the two always has the press.
 */
export const SLOP = { mouse: 8, pen: 8, touch: 10 };
/** How long the start screen stays unseen while it closes behind a drop. */
const LEAVE_MS = 600;
/** How long it takes to come back after a cancel. */
const BACK_MS = 400;

const DIRS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', ' ': 'center' };

/**
 * null, or what PlaceOverlay draws:
 *   { phase: 'press'|'menu'|'drag'|'pick', item, x, y, type, source, text, from,
 *     mode, armed }
 */
let view = null;
const listeners = new Set();
/** The gesture in progress. */
let session = null;
let stageTimer = 0;
let unstage = null;

function publish(next) {
  view = next;
  for (const listener of [...listeners]) listener();
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const usePlaceView = () => useSyncExternalStore(subscribe, () => view);

/**
 * The start screen's part, drawn by placeDrag.css: 'on' while something is being
 * placed, 'back' as it returns, 'dropped' while it closes unseen.
 */
function stepAside(stage) {
  clearTimeout(stageTimer);
  unstage?.();
  unstage = null;
  const root = document.documentElement;
  if (!stage) { delete root.dataset.placing; return; }
  root.dataset.placing = stage;
  if (stage === 'on') return;
  stageTimer = setTimeout(() => stepAside(null), stage === 'back' ? BACK_MS : LEAVE_MS);
  // Asked for again before it has gone, it must be seen.
  if (stage === 'dropped') {
    unstage = store.subscribe(() => { if (store.getState().launcherOpen) stepAside(null); });
  }
}

/** The lifted tile's rectangle for a pointer here; a finger holds it below. */
export function ghostRect({ x, y, type, source }) {
  const w = Math.min(source.width || 168, 180);
  const h = Math.min(source.height || 96, 110);
  const above = y - h - 24;
  const top = type !== 'touch' ? y - h / 2 : above < 8 ? y + 24 : above;
  return { x: x - w / 2, y: top, w, h };
}

/** The release that ends a placement must not also click what is under it. */
function swallowClick() {
  const swallow = (e) => { e.stopPropagation(); e.preventDefault(); };
  window.addEventListener('click', swallow, { capture: true, once: true });
  // No click may follow at all; do not eat a later one.
  setTimeout(() => window.removeEventListener('click', swallow, true), 0);
}

/** Cancelled with the button still down: its release is not a click either. */
function swallowRelease(pointerId) {
  watchHold(pointerId, { up: swallowClick, lost: () => {} });
}

const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** A placement for what the tile stands for, or null, having said why not. */
function prepare(item) {
  const state = store.getState();
  if (item.kind === 'layout') {
    const entry = getLayout(item.entry.id);
    if (!entry) return null;
    const why = cannotPlace(state, entry);
    if (why) { notice(why); return null; }
    const placement = openPlacement(state, bringSnapshot(entry.name, entry.id));
    if (!placement) notice(`There is no room for “${entry.name}” here.`);
    return placement;
  }
  const brought = bringApp(state, item.app);
  if (brought.refused) { notice(brought.refused); return null; }
  const placement = openPlacement(state, brought);
  if (!placement) { notice(`${item.app.title} cannot be placed here.`); return null; }
  return Object.assign(placement, { from: brought.from });
}

const standIn = (item) => (item.kind === 'layout'
  ? { t: item.entry.name, icon: LayoutGrid }
  : { t: item.app.title, icon: item.app.icon });

/** Start a session; `listen` and `off` are undone together when it ends. */
function begin(item, el, more) {
  const off = [];
  session = {
    item, el, off, win: standIn(item), focus: document.activeElement,
    placement: null, choice: null, picture: null, drawn: '', armed: false, gave: false,
    ...more,
  };
  return session;
}

function listen(type, handler) {
  window.addEventListener(type, handler, true);
  session.off.push(() => window.removeEventListener(type, handler, true));
}

function end() {
  const s = session;
  if (!s) return;
  session = null;
  for (const undo of s.off) undo();
  s.unwatch?.();
  s.el.removeAttribute('data-holding');
  s.el.removeAttribute('data-lifted');
  if (s.gave) {
    s.releaseCursor?.();
    settleDragView(s.placement.id);
    stepAside(store.getState().launcherOpen ? 'back' : 'dropped');
  }
  publish(null);
}

/** Drop whatever is in hand and return to the start screen as it was. */
export function cancelPlace() {
  const s = session;
  if (!s) return;
  const back = s.gave && store.getState().launcherOpen;
  end();
  if (!back) return;
  // The keyboard goes back to the board, if it left it.
  const board = s.el.closest('[data-launcher-grid]');
  if (!board || board.contains(document.activeElement)) return;
  const tile = s.el.querySelector('[data-tile-open]');
  (s.focus?.isConnected && board.contains(s.focus) ? s.focus : tile ?? board)
    .focus({ preventScroll: true });
}

function draw() {
  const s = session;
  const { placement, choice, point } = s;
  // Worked out again only for a new choice, so the windows are left alone.
  const key = JSON.stringify(choice?.drop ?? null);
  if (!s.picture || key !== s.drawn) {
    s.drawn = key;
    s.picture = placement.picture(choice);
  }
  showDragView({
    phase: 'drag', id: placement.id, x: point?.x, y: point?.y, ghost: true, win: s.win, ...s.picture,
  });
  publish({
    phase: s.phase, item: s.item, x: point?.x, y: point?.y, type: s.type, source: s.source,
    text: placement.describe(choice), from: placement.from, mode: placement.mode, armed: s.armed,
  });
}

/** The pointer has moved: what is under it now. */
function update() {
  const s = session;
  // Short of this it is only lifted, and letting go does nothing.
  s.armed ||= far(s.start, s.point) >= ARM_DISTANCE;
  s.choice = s.armed ? s.placement.aim(s.choice, s.point) : null;
  draw();
}

/** The desktop changed under the gesture, from a key or an app of its own. */
function onState() {
  const s = session;
  const state = store.getState();
  if (!state.launcherOpen || state.workspaces.current !== s.seen.workspaces.current) {
    cancelPlace();
    return;
  }
  if (['windows', 'layouts', 'focusViews', 'env'].every((k) => state[k] === s.seen[k])) return;
  s.seen = state;
  const placement = prepare(s.item);
  if (!placement) { cancelPlace(); return; }
  s.placement = placement;
  s.choice = s.armed ? placement.keep(s.choice, s.point) : null;
  s.picture = null;
  draw();
}

/** Hide the start screen and show the desktop, ready for the tile. */
function giveWay(phase) {
  const s = session;
  s.phase = phase;
  s.gave = true;
  s.seen = store.getState();
  if (phase === 'drag') s.releaseCursor = lockCursor('grabbing');
  stepAside('on');
  s.unwatch = store.subscribe(onState);
}

function commit() {
  const s = session;
  const { placement, choice, item } = s;
  if (!choice?.drop) { cancelPlace(); return; }
  // The commit is not a change under the gesture.
  s.unwatch?.();
  s.unwatch = null;

  if (item.kind === 'layout') {
    const state = store.getState();
    const held = placement.mode === 'focus' ? state.focusViews[state.workspaces.current]?.at : null;
    const made = placeSnapshot(item.entry.id, placement.spot(choice));
    // Refused, it has said why, and the start screen is still there.
    if (!made) { cancelPlace(); return; }
    if (held) {
      dispatch(actions.focusWindow(held));
      dispatch(placement.follow(store.getState(), made, choice));
    } else if (choice.drop.zone === 'into') {
      dispatch(actions.focusWindow(choice.drop.targetId));
    }
    dispatch(actions.closeLauncher());
  } else {
    // A new window turns over from where it was let go to where it goes.
    const at = s.point ? ghostRect({ ...s.point, type: s.type, source: s.source }) : s.source;
    const tilePosition = { x: at.x, y: at.y, w: at.w ?? at.width, h: at.h ?? at.height };
    dispatch(placement.commit(choice).map((a) => (
      a.type === ActionTypes.WINDOW_OPEN ? { ...a, init: { ...a.init, tilePosition } } : a
    )));
  }
  end();
}

/** Keys while something is in hand. None of them reach the start screen. */
function onKey(e) {
  const s = session;
  // The menu under a held finger has the keyboard.
  if (s.phase === 'menu') return;
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopImmediatePropagation();
    const held = s.phase !== 'pick' ? s.pointerId : null;
    cancelPlace();
    if (held !== null) swallowRelease(held);
    return;
  }
  if (s.phase === 'press') return;
  // The browser's own keys stay its own.
  if (/^F\d+$/.test(e.key) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r')) return;
  e.stopImmediatePropagation();
  const onButton = e.target.closest?.('[data-place-bar] button');
  if (onButton && (e.key === 'Enter' || e.key === ' ')) return;
  e.preventDefault();
  if (s.phase !== 'pick') return;
  if (e.key === 'Tab') {
    const buttons = [...document.querySelectorAll('[data-place-bar] button')];
    const at = buttons.indexOf(document.activeElement);
    buttons[(at + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
    return;
  }
  if (e.key === 'Enter') {
    if (!e.repeat) commit();
  } else if (DIRS[e.key]) {
    s.point = null;
    s.choice = s.placement.step(s.choice, DIRS[e.key], e.shiftKey);
    draw();
  }
}

// ---------- the held pointer ----------

function onMove(e) {
  const s = session;
  s.point = { x: e.clientX, y: e.clientY };
  if (s.phase === 'press') {
    if (far(s.start, s.point) >= (SLOP[s.type] ?? SLOP.mouse)) cancelPlace();
    return;
  }
  e.preventDefault();
  if (s.phase === 'menu') {
    if (far(s.start, s.point) < SLOP.touch) return;
    // Moving on from the menu: close it, and place the tile instead.
    eventBus.publish(TOPICS.CONTEXT_MENU_OPEN, { menuId: 'place' });
    giveWay('drag');
  }
  update();
}

function onUp() {
  const s = session;
  if (s.phase === 'press') { cancelPlace(); return; } // a click, left to the tile
  swallowClick();
  // Let go without moving: the tile settles, and its menu stays.
  if (s.phase === 'menu') { cancelPlace(); return; }
  update();
  commit();
}

/** A finger's long press, or the right button while a hold is on. */
function onMenu(e) {
  const s = session;
  if (e.fromHold) return;
  if (s.type !== 'touch') {
    if (s.phase !== 'press') { e.preventDefault(); e.stopPropagation(); }
    cancelPlace();
    return;
  }
  // The browser's long press is this hold; the menu is opened by the lift.
  e.preventDefault();
  e.stopPropagation();
  if (s.phase === 'press') lift();
}

function openMenu(s) {
  const menu = new MouseEvent('contextmenu', {
    bubbles: true, cancelable: true, button: 2, clientX: s.point.x, clientY: s.point.y,
  });
  menu.fromHold = true;
  s.el.dispatchEvent(menu);
}

/** The hold is up: the tile is in hand. */
function lift() {
  const s = session;
  clearTimeout(s.timer);
  if (s.el.closest('[data-pinched], [data-dragging]')) { cancelPlace(); return; }
  const placement = prepare(s.item);
  if (!placement) {
    const { pointerId } = s;
    cancelPlace();
    swallowRelease(pointerId);
    return;
  }
  s.placement = placement;
  s.source = s.el.getBoundingClientRect();
  // The tile lets go of its pressed-in pose. The id is no real pointer's.
  const release = new Event('pointercancel', { bubbles: true });
  Object.defineProperty(release, 'pointerId', { value: -1 });
  s.el.dispatchEvent(release);
  s.el.removeAttribute('data-holding');
  s.el.setAttribute('data-lifted', '');
  // Kept, so the release is heard over an app's frame or outside the page.
  try {
    document.documentElement.setPointerCapture?.(s.pointerId);
  } catch { /* the pointer has already gone */ }

  if (s.type === 'touch') {
    s.phase = 'menu';
    publish({ phase: 'menu', item: s.item });
    openMenu(s);
  } else {
    giveWay('drag');
    update();
  }
}

/** A tile has been pressed. A press that lets go or moves first is left alone. */
export function startHold(item, el, event) {
  cancelPlace();
  stepAside(null);
  const point = { x: event.clientX, y: event.clientY };
  const type = event.pointerType || 'mouse';
  const s = begin(item, el, { phase: 'press', type, pointerId: event.pointerId, start: point, point });
  el.setAttribute('data-holding', '');
  const hint = setTimeout(() => publish({ phase: 'press', ...s.point, type }), HINT_MS);
  s.timer = setTimeout(lift, HOLD_MS);
  s.off.push(() => { clearTimeout(hint); clearTimeout(s.timer); });

  // Ahead of watchHold: a cancelled pointer is not a release, and the release
  // is where the tile goes.
  listen('pointercancel', (e) => { if (e.pointerId === s.pointerId) cancelPlace(); });
  listen('pointerup', (e) => {
    if (e.pointerId === s.pointerId) s.point = { x: e.clientX, y: e.clientY };
  });
  listen('contextmenu', onMenu);
  listen('keydown', onKey);
  listen('wheel', () => { if (s.phase === 'press') cancelPlace(); });
  s.off.push(watchHold(s.pointerId, { move: onMove, up: onUp, lost: cancelPlace }));
}

// ---------- with no button held ----------

/** The menu's and the keyboard's way: choose a place, then click or press Enter. */
export function pickPlace(item, el) {
  cancelPlace();
  stepAside(null);
  if (!el) return;
  const placement = prepare(item);
  if (!placement) return;
  const s = begin(item, el, {
    phase: 'pick', type: 'mouse', pointerId: null, placement,
    armed: true, start: { x: 0, y: 0 }, point: null, source: el.getBoundingClientRect(),
  });
  let pressed = null;
  const onBar = (e) => !!e.target.closest?.('[data-place-bar]');
  const track = (e) => {
    s.point = { x: e.clientX, y: e.clientY };
    s.type = e.pointerType || 'mouse';
    s.choice = s.placement.aim(s.choice, s.point);
    draw();
  };
  listen('pointermove', (e) => { if (!onBar(e)) track(e); });
  listen('pointerdown', (e) => {
    if (onBar(e) || e.button !== 0 || e.isPrimary === false) return;
    e.preventDefault();
    pressed = { id: e.pointerId };
    track(e);
  });
  listen('pointerup', (e) => {
    if (!pressed || e.pointerId !== pressed.id) return;
    pressed = null;
    swallowClick();
    track(e);
    commit();
  });
  listen('pointercancel', () => { pressed = null; });
  listen('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); cancelPlace(); });
  listen('keydown', onKey);

  giveWay('pick');
  s.choice = placement.first();
  draw();
}

/** The bar's "Place" button. */
export function confirmPlace() {
  if (session?.phase === 'pick') commit();
}

/**
 * Watch the start screen's tiles for a hold. `itemFor(tileId)` says what a tile
 * stands for: {kind: 'app', app} or {kind: 'layout', entry}.
 */
export function usePlaceHold(rootRef, itemFor) {
  const latest = useRef(itemFor);
  latest.current = itemFor;

  useEffect(() => {
    const root = rootRef.current;
    const onDown = (e) => {
      // A second finger is a pinch.
      if (e.isPrimary === false) {
        if (session?.phase === 'press') cancelPlace();
        return;
      }
      // With a modifier held it is that click, or the menu.
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      if (e.target.closest?.('[data-tile-control], [data-edit-overlay], button, input')) return;
      const el = e.target.closest?.('[data-tile]');
      if (!el || !rootRef.current?.contains(el)) return;
      const item = latest.current(el.dataset.tile);
      if (item) startHold(item, el, e);
    };
    // A finger holding a lifted tile moves it, and must not pan the board too.
    const still = (e) => {
      if (session && session.phase !== 'press' && e.cancelable) e.preventDefault();
    };
    window.addEventListener('pointerdown', onDown, true);
    root?.addEventListener('touchmove', still, { passive: false });
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      root?.removeEventListener('touchmove', still);
      cancelPlace();
    };
  }, [rootRef]);
}
