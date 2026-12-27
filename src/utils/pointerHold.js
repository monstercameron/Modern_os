/**
 * Follows a held pointer until it lets go, whether or not the page is told.
 *
 * A release outside the frame, or one lost to a change of focus, sends no
 * pointerup. What gives it away is what comes next: a move with nothing held,
 * a fresh press, or the window losing focus. Each of those calls `lost`.
 *
 * Moving a window, resizing one and dragging a divider all end through here.
 *
 * Returns a function that stops watching and calls neither.
 */
export function watchHold(pointerId, { move, up, lost = up }) {
  const stop = () => {
    for (const [type, fn, capture] of listeners) window.removeEventListener(type, fn, capture);
  };
  const end = (then) => {
    stop();
    then?.();
  };
  const onMove = (e) => {
    if (e.pointerId !== pointerId) return;
    if (e.buttons === 0) end(lost);
    else move?.(e);
  };
  const onUp = (e) => { if (e.pointerId === pointerId) end(up); };
  // A second finger landing is not a fresh press.
  const onDown = (e) => { if (e.isPrimary !== false) end(lost); };
  const onBlur = () => end(lost);
  // Captured, so nothing that stops propagation can keep the end from us. Not
  // blur: that would also hear every element in the page losing focus.
  const listeners = [
    ['pointermove', onMove, true],
    ['pointerup', onUp, true],
    ['pointercancel', onUp, true],
    ['pointerdown', onDown, true],
    ['blur', onBlur, false],
  ];
  for (const [type, fn, capture] of listeners) window.addEventListener(type, fn, capture);
  return stop;
}
