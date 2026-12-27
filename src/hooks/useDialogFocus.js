import { useCallback, useContext, useEffect, useLayoutEffect, useRef } from 'react';
import keymap, { SCOPES } from '../services/keymap.js';
import { Miniature } from '../components/miniature.js';
import { focusablesIn, wrapTab } from '../utils/focus.js';

/**
 * What a modal surface owes the keyboard: take focus on open, keep Tab inside,
 * close on Escape, and hand focus back afterwards.
 *
 * Escape goes through the keymap's modal scope, so it closes this and nothing
 * underneath. Returns the onKeyDown for the dialog element.
 *
 * @param {{current: HTMLElement|null}} ref - the dialog
 * @param {object} options
 * @param {boolean} [options.open]
 * @param {() => void} options.onClose
 * @param {string} options.name - used in the keymap's listing
 * @param {boolean} [options.holdChords] - keep window chords from reaching the
 *   desktop behind, for a dialog that has to stay where it is
 */
export function useDialogFocus(ref, { open = true, onClose, name, holdChords = false }) {
  const close = useRef(onClose);
  useLayoutEffect(() => { close.current = onClose; });
  // A dialog seen in a snapshot's picture of an app takes no keys from anyone.
  const pictured = useContext(Miniature);

  useEffect(() => {
    if (!open || pictured) return undefined;
    const opener = document.activeElement;
    const root = ref.current;
    // One coming back with its window does not take the keyboard from another.
    const behind = root?.closest('[data-window][data-focused="false"]');
    if (root && !behind && !root.contains(opener)) {
      (focusablesIn(root)[0] || root).focus({ preventScroll: true });
    }

    const offScope = keymap.pushScope(SCOPES.MODAL);
    const offBind = keymap.bind('escape', () => close.current?.(), {
      scope: SCOPES.MODAL, description: `Close ${name}`, owner: name,
    });

    return () => {
      offBind();
      offScope();
      // Only if the keyboard is still here: closing because something else
      // took over must not drag it back.
      const at = document.activeElement;
      const here = !at || at === document.body || root?.contains(at);
      if (here && opener?.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
    };
  }, [ref, open, name, pictured]);

  return useCallback((e) => {
    if (e.key === 'Tab') {
      if (wrapTab(ref.current, e)) e.preventDefault();
      // The window around this dialog has a Tab trap of its own.
      e.stopPropagation();
      return;
    }
    // $mod+/ is let through: it is what shuts the shortcut sheet again.
    if (holdChords && (e.ctrlKey || e.altKey || e.metaKey) && e.code !== 'Slash') e.stopPropagation();
  }, [ref, holdChords]);
}

export default useDialogFocus;
