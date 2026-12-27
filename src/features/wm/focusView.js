/**
 * The shell's side of the focus view. Which window sits where is the kernel's
 * (kernel/focusView.js); here is how a window finds its place, and how the
 * keyboard gets round the miniatures.
 */

import { useCallback } from 'react';
import { useKernel, select } from '../../kernel/index.js';
import { focusablesIn } from '../../utils/focus.js';
import { usePreviewPlace } from './tileDrag.js';
import './focusViewScroll.js';
import './focusSideKeys.js';

/** This window's { index, box, slot, shared } in the view, or null. */
export function useFocusPlace(id) {
  const get = useCallback((state) => select.focusPlaces(state)?.get(id) ?? null, [id]);
  const kept = useKernel(get);
  // While a tile is dragged, the view is drawn as the drag has it.
  return usePreviewPlace(id) ?? kept;
}

/** The miniatures and their widgets' buttons, in ring order. */
const thumbs = () => [...document.querySelectorAll('[data-focus-thumb], [data-focus-action]')]
  .sort((a, b) => (a.dataset.focusThumb ?? a.dataset.focusAction) - (b.dataset.focusThumb ?? b.dataset.focusAction));

/**
 * Tab normally stays inside the focused window. In the view it goes on past
 * either end of the middle one, round the miniatures.
 *
 * @returns {boolean} true when focus was moved to a miniature
 */
export function tabFromCentre(windowEl, event) {
  const ring = thumbs();
  if (!ring.length) return false;
  const items = focusablesIn(windowEl);
  const at = document.activeElement;
  const leaving = event.shiftKey
    ? at === windowEl || at === items[0]
    : at === items.at(-1) || (!items.length && at === windowEl);
  if (!leaving) return false;
  (event.shiftKey ? ring.at(-1) : ring[0]).focus();
  return true;
}

/** Tab on a miniature: the next one, or back into the middle window. */
export function tabFromThumb(thumb, event) {
  const ring = thumbs();
  const next = ring[ring.indexOf(thumb) + (event.shiftKey ? -1 : 1)];
  if (next) {
    next.focus();
    return;
  }
  const middle = '[data-window-id][data-focus-centre]';
  const centre = document.querySelector(`${middle}[data-focused="true"]`) ?? document.querySelector(middle);
  if (!centre) return;
  const items = focusablesIn(centre);
  (items.at(event.shiftKey ? -1 : 0) ?? centre).focus();
}
