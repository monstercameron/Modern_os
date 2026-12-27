/**
 * Scroll positions across the focus view.
 *
 * In the view a window is laid out at another size: on the way in, on the way
 * out, and on every move inside it. A box that grows cuts short a scroll
 * position that no longer fits, and nothing puts it back when the box shrinks
 * again. So each position is held here and put back once a move has come to
 * rest. One that has been scrolled in the meantime is the new one to hold. The
 * positions outlast the view, for the next visit.
 *
 * Subscribed on import, so it reads the windows before React has changed them.
 */

import { store } from '../../kernel/index.js';
import { TIMING } from './stackMotion.js';

/** workspace -> { held: Map<element, { top, left, set }>, timer } */
const notes = new Map();

/** The move, and a little for the layout to come to rest behind it. */
const restMs = () => {
  const speed = parseFloat(document.documentElement.style.getPropertyValue('--motion-speed'));
  return TIMING.move * (Number.isFinite(speed) ? speed : 1) + 120;
};

function scrolledIn(ids) {
  const found = [];
  for (const id of ids) {
    const body = document.querySelector(`[data-window-id="${id}"] [data-window-body]`);
    for (const el of body ? [body, ...body.querySelectorAll('*')] : []) {
      if (el.scrollTop || el.scrollLeft) found.push(el);
    }
  }
  return found;
}

/** Called before React has changed anything, with windows about to change size. */
function carry(workspace, state) {
  let kept = notes.get(workspace);
  if (!kept) notes.set(workspace, (kept = { held: new Map() }));
  clearTimeout(kept.timer);
  for (const [el, mark] of kept.held) {
    if (!el.isConnected) {
      kept.held.delete(el);
      continue;
    }
    // Not where it was last put: scrolled since. Without `set` the last move
    // has not come to rest, and what was held for it still stands.
    if (mark.set && (el.scrollTop !== mark.set[0] || el.scrollLeft !== mark.set[1])) {
      mark.top = el.scrollTop;
      mark.left = el.scrollLeft;
    }
    delete mark.set;
  }
  const ids = state.windows.filter((w) => w.ws === workspace && !w.m).map((w) => w.id);
  for (const el of scrolledIn(ids)) {
    if (!kept.held.has(el)) kept.held.set(el, { top: el.scrollTop, left: el.scrollLeft });
  }
  kept.timer = setTimeout(() => {
    for (const [el, mark] of kept.held) {
      el.scrollTop = mark.top;
      el.scrollLeft = mark.left;
      mark.set = [el.scrollTop, el.scrollLeft];
    }
  }, restMs());
}

/** What decides the boxes: which window is where, not which has focus. */
const layoutOf = (view) => (view ? JSON.stringify([view.order, view.centre, view.sides]) : '');

let before = store.getState();
store.subscribe(() => {
  const prev = before;
  before = store.getState();
  if (typeof document === 'undefined' || prev.focusViews === before.focusViews) return;
  for (const key of Object.keys({ ...prev.focusViews, ...before.focusViews })) {
    const was = prev.focusViews?.[key];
    const is = before.focusViews?.[key];
    if (was === is || layoutOf(was) === layoutOf(is)) continue;
    carry(Number(key), before);
  }
});
