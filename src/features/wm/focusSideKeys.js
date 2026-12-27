/**
 * The keyboard's way to put a small tile on a side of the focus view: with the
 * miniature focused, an arrow sends it to that side, and Shift with an arrow
 * moves it earlier (left, up) or later along the side it is on.
 *
 * Listening from import, as focusViewScroll.js does: the miniatures need no
 * handler of their own. Capturing, because the miniature sits in the app's
 * window, and an app's window keys (useWindowKeys) would otherwise take them.
 */

import { store, dispatch, actions } from '../../kernel/index.js';

const ARROWS = {
  ArrowUp: { side: 'top', step: -1 },
  ArrowRight: { side: 'right', step: 1 },
  ArrowDown: { side: 'bottom', step: 1 },
  ArrowLeft: { side: 'left', step: -1 },
};

function onKeyDown(e) {
  const arrow = ARROWS[e.key];
  if (!arrow || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  const thumb = e.target?.closest?.('[data-focus-thumb]');
  if (!thumb || store.getState().resizeMode) return;
  e.preventDefault();
  e.stopPropagation();
  const id = thumb.closest('[data-window-id]').getAttribute('data-window-id');
  dispatch(e.shiftKey ? actions.stepOnSide(id, arrow.step) : actions.putOnSide(id, arrow.side));
}

if (typeof document !== 'undefined') document.addEventListener('keydown', onKeyDown, true);
