/**
 * Holds one cursor across the whole document for the length of a gesture.
 *
 * During a drag or resize the pointer routinely outruns the element it started
 * on, and whatever it passes over would otherwise show its own cursor. The
 * rules that read the attribute live in index.css.
 *
 * Returns the release function.
 */
export function lockCursor(cursor) {
  const root = document.documentElement;
  root.dataset.cursorLock = cursor;
  return () => {
    if (root.dataset.cursorLock === cursor) delete root.dataset.cursorLock;
  };
}
