import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, useIsPresent } from 'framer-motion';
import { X } from 'lucide-react';
import keymap, { MOD_CHOICES, SCOPES } from '../../services/keymap.js';
import { useMotion } from '../../hooks/useMotion.js';
import { useDialogFocus } from '../../hooks/useDialogFocus.js';
import eventBus from '../../utils/eventBus.js';
import { WindowControlButton } from '../../components/WindowControls.jsx';
import { KEEP_KEY } from '../launcher/keepOpen.js';

/**
 * The hold-to-remember cheatsheet.
 *
 * Hold the window-manager modifier on its own for a moment and the bindings
 * appear; press anything or let go and they leave. It reads the live keymap
 * rather than a written-down copy, so it cannot drift from what the desktop
 * actually does.
 *
 * $mod+/ opens the same sheet as a dialog that stays put, for reading at
 * leisure, scrolling and screen readers.
 */

/** Turn "ctrl+shift+1" into the pieces of a key cap row. */
function chordParts(id) {
  return id.split('+').map((part) => {
    const map = {
      ctrl: 'Ctrl', shift: 'Shift', alt: 'Alt', meta: 'Super',
      escape: 'Esc', '/': '/', up: '↑', down: '↓', left: '←', right: '→', ' ': 'Space',
    };
    return map[part] || part.toUpperCase();
  });
}

/**
 * Bindings that only differ by a digit collapse into one row, so the sheet
 * shows "1–5" rather than five near-identical lines.
 */
function groupBindings(list) {
  const groups = new Map();

  for (const b of list) {
    if (!b.description) continue;
    // Resize mode has its own on-screen bar; listing its eight bindings here
    // would bury the ones you press to get into it.
    if (b.owner === 'resize') continue;
    // A digit key, not the digit on the end of a function key.
    const digit = /(?:^|\+)(\d)$/.exec(b.id);
    const key = digit
      ? `${b.id.slice(0, -1)}#|${b.description.replace(/\d+/, '#')}`
      : b.id;

    if (!groups.has(key)) {
      groups.set(key, {
        id: digit ? `${b.id.slice(0, -1)}1–5` : b.id,
        description: digit ? b.description.replace(/\s*\d+$/, ' 1–5') : b.description,
        digits: digit ? [Number(digit[1])] : null,
      });
    } else if (digit) {
      groups.get(key).digits.push(Number(digit[1]));
    }
  }

  return [...groups.values()];
}

const SECTIONS = [
  { title: 'Workspaces', match: (d) => /workspace/i.test(d) },
  { title: 'Windows', match: (d) => /window|maximize|tiling|snap|unhide|resize/i.test(d) },
  { title: 'Desktop', match: () => true },
];

/** Keys that work inside a particular surface rather than everywhere. */
const LOCAL_KEYS = [
  ['Tab', 'Move between controls; inside a window it stays there'],
  ['Menu or Shift+F10', 'Open the context menu of what has focus'],
  ['Arrows', 'Move around the start screen, menus and the taskbar'],
  [`${KEEP_KEY}+click or ${KEEP_KEY}+Enter`, 'Open from the start screen and keep it up'],
  ['Hold a tile, or Shift+Enter', 'Place it in the layout from the start screen'],
  ['Esc', 'Close the topmost thing'],
  ['~', 'Open the focused app\u2019s agent'],
];

const muted = { color: 'var(--theme-text-muted)' };

function Key({ children }) {
  return (
    <kbd
      className="px-1.5 py-0.5 text-[10px] font-mono whitespace-nowrap"
      style={{
        backgroundColor: 'var(--theme-control-bg)',
        color: 'var(--theme-text)',
        border: '1px solid var(--theme-control-border)',
        borderRadius: 'var(--theme-radius-sm)',
      }}
    >
      {children}
    </kbd>
  );
}

/** The sheet itself. `onClose` is given when it is a dialog rather than a hold. */
function Sheet({ onClose }) {
  const motionSettings = useMotion();
  const rootRef = useRef(null);
  const dialog = !!onClose;
  // Gives the keyboard back as it starts to leave, not once it has gone.
  const present = useIsPresent();
  const onKeyDown = useDialogFocus(rootRef, {
    open: dialog && present, onClose, name: 'shortcuts', holdChords: true,
  });

  const sections = useMemo(() => {
    const grouped = groupBindings(keymap.list().filter((b) => b.scope === SCOPES.DESKTOP));
    const used = new Set();
    return SECTIONS.map((section) => {
      const items = grouped.filter((b) => !used.has(b) && section.match(b.description));
      items.forEach((b) => used.add(b));
      return { ...section, items };
    }).filter((s) => s.items.length > 0);
  }, []);

  const modName = MOD_CHOICES[keymap.getMod()]?.label || keymap.getMod();

  return (
    <motion.div
      data-shortcut-helper
      className={`absolute inset-0 z-[1900] grid place-items-center ${dialog ? '' : 'pointer-events-none'}`}
      style={{ backgroundColor: 'var(--theme-overlay)' }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, pointerEvents: 'none' }}
      transition={motionSettings.tween('fast')}
      onClick={dialog ? (e) => { if (e.target === e.currentTarget) onClose(); } : undefined}
    >
      <motion.div
        ref={rootRef}
        {...(dialog
          ? { role: 'dialog', 'aria-modal': true, 'aria-label': 'Keyboard shortcuts', tabIndex: -1, onKeyDown }
          : { 'aria-hidden': true })}
        /*
          An explicit width, not a max-width. Shrink-to-fit gave the grid
          inside no room to work with, so `repeat(auto-fit, minmax(260px,
          1fr))` resolved to a single column and the sheet came out as one
          tall list — the shape you cannot scan while holding a chord.
        */
        className="flex flex-col border overflow-hidden max-h-[80vh]"
        style={{
          width: 'min(880px, 94vw)',
          backgroundColor: 'var(--theme-surface-elevated)',
          color: 'var(--theme-text)',
          borderColor: 'var(--theme-accent)',
          borderRadius: 'var(--theme-radius)',
          boxShadow: 'var(--theme-shadow)',
        }}
        initial={{ scale: 0.97, y: 8 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.97, y: 8 }}
        transition={motionSettings.spring('fast')}
      >
        <div
          className="px-4 py-2.5 border-b flex items-center gap-3 shrink-0"
          style={{ borderColor: 'var(--theme-border)', backgroundColor: 'var(--theme-surface-alt)' }}
        >
          <h2 className="text-[13px] font-semibold">Keyboard</h2>
          <span className="text-[11px]" style={muted}>
            {dialog ? 'Esc to close' : `Holding ${modName} \u00b7 release to dismiss`}
          </span>
          {dialog && (
            <WindowControlButton label="Close keyboard shortcuts" size="sm" className="ml-auto" onClick={onClose}>
              <X size={14} />
            </WindowControlButton>
          )}
        </div>

        {/* A tab stop, so the arrows can scroll it when it does not fit. */}
        <div className="min-h-0 overflow-y-auto" tabIndex={dialog ? 0 : -1} role="group" aria-label="Shortcut list">
          <div className="p-4 grid gap-x-8 gap-y-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
            {sections.map((section) => (
              <div key={section.title}>
                <h3 className="text-[10px] font-semibold uppercase tracking-wider mb-2" style={muted}>
                  {section.title}
                </h3>
                <ul className="space-y-1.5">
                  {section.items.map((b) => (
                    <li key={b.id} className="flex items-baseline gap-3">
                      <span className="flex items-center gap-1 shrink-0">
                        {chordParts(b.id).map((part, i) => (
                          <React.Fragment key={`${b.id}-${i}`}>
                            {i > 0 && <span className="text-[9px]" style={muted}>+</span>}
                            <Key>{part}</Key>
                          </React.Fragment>
                        ))}
                      </span>
                      <span className="text-[12px] leading-tight" style={muted}>{b.description}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <div>
              <h3 className="text-[10px] font-semibold uppercase tracking-wider mb-2" style={muted}>
                In place
              </h3>
              <ul className="space-y-1.5">
                {LOCAL_KEYS.map(([keys, what]) => (
                  <li key={keys} className="flex items-baseline gap-3">
                    <span className="shrink-0"><Key>{keys}</Key></span>
                    <span className="text-[12px] leading-tight" style={muted}>{what}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="px-4 py-2 border-t text-[11px] shrink-0" style={{ borderColor: 'var(--theme-border)', ...muted }}>
          In resize mode the arrows size the window and Alt+arrows (Shift when Alt is the modifier) move it.
          The desktop agent is an app you can tile like any other.
        </div>
      </motion.div>
    </motion.div>
  );
}

export function ShortcutHelper() {
  const [holding, setHolding] = useState(false);
  const [pinned, setPinned] = useState(false);

  useEffect(() => keymap.onModHold(setHolding), []);
  useEffect(() => eventBus.subscribe('wm.shortcuts.toggle', () => setPinned((p) => !p)), []);

  return (
    <AnimatePresence>
      {pinned && <Sheet key="shortcut-dialog" onClose={() => setPinned(false)} />}
      {holding && !pinned && <Sheet key="shortcut-helper" />}
    </AnimatePresence>
  );
}

export default ShortcutHelper;
