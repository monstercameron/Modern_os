import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useIsPresent } from 'framer-motion';
import { EyeOff } from 'lucide-react';
import { useKernel, dispatch, actions, select } from '../../kernel/index.js';
import { useMotion } from '../../hooks/useMotion.js';
import keymap, { SCOPES } from '../../services/keymap.js';
import eventBus from '../../utils/eventBus.js';
import { wrapTab } from '../../utils/focus.js';

export const HIDDEN_PICKER_TOGGLE = 'wm.hiddenPicker.toggle';

const optionId = (id) => `hidden-window-${id}`;

function AppMark({ win }) {
  const Icon = win.icon;
  return (
    <span
      aria-hidden="true"
      className={`grid h-6 w-6 shrink-0 place-items-center text-white ${win.ax || ''}`}
      style={{ borderRadius: 'var(--theme-radius-sm)' }}
    >
      {typeof Icon === 'string' ? Icon : Icon ? <Icon size={14} /> : null}
    </span>
  );
}

/** The dialog itself. Mounted only while open, so its bindings live as long. */
function Picker({ items, onClose, onRestore }) {
  const motionSettings = useMotion();
  const isPresent = useIsPresent();
  const [index, setIndex] = useState(0);
  const rootRef = useRef(null);
  const listRef = useRef(null);
  const selected = Math.max(0, Math.min(index, items.length - 1));

  // Key handlers are bound once and read the current list through this.
  const latest = useRef({});
  latest.current = { items, selected, onClose, onRestore };

  useEffect(() => {
    const offScope = keymap.pushScope(SCOPES.MODAL);
    const move = (to) => () => {
      const { items: list, selected: at } = latest.current;
      if (list.length) setIndex((to(at, list.length) + list.length) % list.length);
    };
    const current = () => latest.current.items[latest.current.selected];
    const bind = (chord, handler, description) =>
      keymap.bind(chord, handler, { scope: SCOPES.MODAL, description, owner: 'hidden-windows' });

    const offs = [
      bind('escape', () => latest.current.onClose(), 'Close the hidden window list'),
      bind('up', move((at) => at - 1), 'Previous hidden window'),
      bind('down', move((at) => at + 1), 'Next hidden window'),
      bind('home', move(() => 0), 'First hidden window'),
      bind('end', move((at, n) => n - 1), 'Last hidden window'),
      bind('enter', () => { const w = current(); if (w) latest.current.onRestore(w.id); }, 'Restore hidden window'),
      bind('delete', () => { const w = current(); if (w) dispatch(actions.closeWindow(w.id)); }, 'Close hidden window'),
    ];
    return () => { offs.forEach((off) => off()); offScope(); };
  }, []);

  // Take the keyboard on open, and keep it if the last row is closed.
  useEffect(() => {
    (listRef.current || rootRef.current)?.focus({ preventScroll: true });
  }, [items.length === 0]);

  const activeId = items[selected]?.id;

  return (
    <motion.div
      className="absolute inset-0 z-[1850] grid place-items-center"
      style={{ backgroundColor: 'var(--theme-overlay)' }}
      data-hidden-picker
      inert={!isPresent}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, pointerEvents: 'none' }}
      transition={motionSettings.tween('fast')}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <motion.div
        ref={rootRef}
        role="dialog"
        aria-modal="true"
        aria-label="Hidden windows"
        tabIndex={-1}
        onKeyDown={(e) => {
          // One tab stop: keep focus here instead of walking into the desktop.
          if (e.key === 'Tab') { wrapTab(rootRef.current, e); e.preventDefault(); }
        }}
        className="overflow-hidden border outline-none"
        style={{
          width: 'min(360px, 92vw)',
          backgroundColor: 'var(--theme-surface)',
          borderColor: 'var(--theme-accent)',
          borderRadius: 'var(--theme-radius)',
          boxShadow: 'var(--theme-shadow)',
        }}
        initial={{ scale: 0.97, y: 8 }}
        animate={{ scale: 1, y: 0 }}
        transition={motionSettings.spring('fast')}
      >
        <div
          className="border-b px-3 py-2 text-[13px] font-semibold"
          style={{ borderColor: 'var(--theme-border)', color: 'var(--theme-text)' }}
        >
          Hidden windows
        </div>

        {items.length === 0 ? (
          <div className="px-3 py-6 text-center text-[12px]" style={{ color: 'var(--theme-text-muted)' }}>
            No hidden windows on this workspace.
          </div>
        ) : (
          <div
            ref={listRef}
            role="listbox"
            aria-label="Hidden windows, most recent first"
            aria-activedescendant={optionId(activeId)}
            tabIndex={0}
            className="max-h-[50vh] overflow-y-auto p-1 outline-none"
          >
            {items.map((w, i) => (
              <div
                key={w.id}
                id={optionId(w.id)}
                ref={i === selected ? (el) => el?.scrollIntoView?.({ block: 'nearest' }) : undefined}
                role="option"
                aria-selected={i === selected}
                className="flex cursor-pointer items-center gap-2.5 px-2 py-1.5 text-[12px]"
                style={{
                  color: 'var(--theme-text)',
                  backgroundColor: i === selected ? 'var(--theme-accent-soft)' : 'transparent',
                  borderRadius: 'var(--theme-radius-sm)',
                }}
                onMouseMove={() => setIndex(i)}
                onClick={() => onRestore(w.id)}
              >
                <AppMark win={w} />
                <span className="truncate">{w.t}</span>
              </div>
            ))}
          </div>
        )}

        <div
          className="border-t px-3 py-1.5 text-[10px]"
          style={{ borderColor: 'var(--theme-border)', color: 'var(--theme-text-muted)' }}
        >
          {items.length > 0 ? '↑↓ choose · Enter restore · Del close · Esc dismiss' : 'Esc dismiss'}
        </div>
      </motion.div>
    </motion.div>
  );
}

/**
 * What has been hidden, and a way to get any of it back.
 *
 * $mod+U only returns the most recent one; this shows the rest.
 */
export function HiddenWindows() {
  const hidden = useKernel(select.hiddenWindows);
  const launcherOpen = useKernel(select.isLauncherOpen);
  // In the focus view the tiles fill the desktop, so the chip goes up into the
  // taskbar rather than lie over one of them.
  const inFocusView = useKernel(select.focusViewOn);
  const [slot, setSlot] = useState(null);
  useLayoutEffect(() => {
    setSlot(inFocusView ? document.querySelector('[data-hidden-slot]') : null);
  }, [inFocusView]);
  const [open, setOpen] = useState(false);
  const returnFocusTo = useRef(null);
  const openRef = useRef(open);
  openRef.current = open;

  // The kernel lists the most recently hidden last; the picker wants it first.
  const items = useMemo(() => [...hidden].reverse(), [hidden]);

  const show = useCallback(() => {
    returnFocusTo.current = document.activeElement;
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    const back = returnFocusTo.current;
    returnFocusTo.current = null;
    if (back && document.contains(back)) back.focus({ preventScroll: true });
  }, []);

  // Focus is left alone here: the restored window takes it.
  const restore = useCallback((id) => {
    returnFocusTo.current = null;
    setOpen(false);
    dispatch(actions.restoreWindow(id));
  }, []);

  useEffect(
    () => eventBus.subscribe(HIDDEN_PICKER_TOGGLE, () => (openRef.current ? close() : show())),
    [show, close],
  );

  // Opening the start screen puts the picker away.
  useEffect(() => {
    if (launcherOpen) setOpen(false);
  }, [launcherOpen]);

  const chip = !launcherOpen && items.length > 0 && (
    <button
      type="button"
      data-hidden-chip
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={show}
      className={`${slot ? 'shrink-0 whitespace-nowrap' : 'absolute bottom-1 left-1 z-[1350]'} flex items-center gap-1.5 border px-2 py-1 text-[11px] opacity-80 hover:opacity-100 focus-visible:opacity-100`}
      style={{
        backgroundColor: 'var(--theme-surface)',
        borderColor: 'var(--theme-border)',
        borderRadius: 'var(--theme-radius)',
        color: 'var(--theme-text-muted)',
      }}
    >
      <EyeOff size={12} aria-hidden="true" />
      {/* On a phone's taskbar the eye and the number are enough. */}
      {items.length}<span className={slot ? 'max-sm:sr-only' : undefined}> hidden</span><span className="sr-only"> {items.length === 1 ? 'window' : 'windows'}</span>
    </button>
  );

  return (
    <>
      {slot ? createPortal(chip, slot) : chip}

      <AnimatePresence>
        {open && <Picker key="picker" items={items} onClose={close} onRestore={restore} />}
      </AnimatePresence>
    </>
  );
}

export default HiddenWindows;
