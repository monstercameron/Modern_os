import { useEffect, useRef } from 'react';
import { store } from '../kernel/index.js';

/** Targets whose keys are their own: fields, and whatever pops up over an app. */
const ELSEWHERE = 'input, textarea, select, [contenteditable="true"], [data-app-console], [data-snap-picker], [role="dialog"]';

/**
 * Keys pressed anywhere in an app's window.
 *
 * Focus lands on the window itself (Win.jsx), above the app, so a listener
 * inside the app hears nothing until something in it is clicked. This listens
 * on the window instead. It focuses nothing by itself: a focused field would
 * raise a touch keyboard nobody asked for.
 *
 * Chords are never passed on: they are the desktop's and the browser's, as is
 * every key in resize mode. Nor is a key another listener has already claimed.
 *
 * @param {React.RefObject} ref    anything in the app; used alone outside a window
 * @param {Function}        onKey  gets the native keydown event
 * @param {React.RefObject} [ownField]  a field of the app's whose keys are wanted too
 */
export function useWindowKeys(ref, onKey, ownField) {
  const latest = useRef(onKey);
  latest.current = onKey;

  useEffect(() => {
    const host = ref.current.closest('[data-window]') ?? ref.current;
    const listen = (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || store.getState().resizeMode) return;
      if (e.target !== ownField?.current && e.target.closest(ELSEWHERE)) return;
      latest.current(e);
    };
    host.addEventListener('keydown', listen);
    return () => host.removeEventListener('keydown', listen);
  }, [ref, ownField]);
}
