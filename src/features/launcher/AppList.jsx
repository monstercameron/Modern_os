/**
 * Every app, alphabetically, with a letter jump grid.
 *
 * The phone app list and its semantic zoom: each group is headed by its letter,
 * pressing a letter zooms out to the whole alphabet, and picking one there
 * zooms back in at that place. Letters with nothing under them are shown but
 * dimmed, so the grid never changes shape.
 * https://learn.microsoft.com/en-us/previous-versions/windows/jj883708(v=win.10)
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useIsPresent } from 'framer-motion';
import { ArrowUp } from 'lucide-react';
import { useMotion } from '../../hooks/useMotion.js';
import { wrapTab } from '../../utils/focus.js';
import { holdFocus, keepsOpen } from './keepOpen.js';
import { LaunchMark } from './LaunchFeedback.jsx';

export const ALPHABET = ['#', ...'abcdefghijklmnopqrstuvwxyz'];

const letterOf = (title) => (/^[a-z]/i.test(title) ? title[0].toLowerCase() : '#');

/** `[{ letter, apps }]`, in alphabet order, empty letters left out. */
export function groupByLetter(apps) {
  const sorted = [...apps].sort((a, b) => a.title.localeCompare(b.title));
  return ALPHABET
    .map((letter) => ({ letter, apps: sorted.filter((a) => letterOf(a.title) === letter) }))
    .filter((group) => group.apps.length > 0);
}

/** A round button with its label beside it, as on a phone's app bar. */
export function RoundButton({ icon, label, ...rest }) {
  return (
    <button
      type="button"
      data-round-button
      className="group flex shrink-0 cursor-pointer items-center gap-2 text-[12px] whitespace-nowrap"
      style={{ color: 'var(--theme-text)' }}
      {...rest}
    >
      <span
        className="grid h-[var(--start-control,32px)] w-[var(--start-control,32px)] place-items-center rounded-full border-2 group-hover:bg-[var(--theme-control-hover)] group-active:bg-[var(--theme-control-active)]"
        style={{ borderColor: 'var(--theme-text)' }}
        aria-hidden="true"
      >
        {icon}
      </span>
      <span>{label}</span>
    </button>
  );
}

/** The alphabet, each letter swivelling down into place. */
function JumpGrid({ present, onPick, onClose }) {
  const m = useMotion();
  const animated = m.allows('launcher');
  const rich = animated && !m.plain;
  const ref = useRef(null);
  const isPresent = useIsPresent();
  const enabledLetters = () => [...ref.current.querySelectorAll('button:not(:disabled)')];

  useEffect(() => {
    ref.current?.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
  }, []);

  // Arrows walk the alphabet as it is laid out; Tab stays in the grid.
  const onKeyDown = (e) => {
    if (e.key === 'Tab') {
      if (wrapTab(ref.current, e)) e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (!e.key.startsWith('Arrow') || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
    const all = enabledLetters();
    const from = all[all.indexOf(document.activeElement)];
    if (!from) { all[0]?.focus(); return; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      all[all.indexOf(from) + (e.key === 'ArrowRight' ? 1 : -1)]?.focus();
      return;
    }
    const sign = e.key === 'ArrowDown' ? 1 : -1;
    const beyond = all.filter((b) => (b.offsetTop - from.offsetTop) * sign > 0);
    const off = (b) => [Math.abs(b.offsetTop - from.offsetTop), Math.abs(b.offsetLeft - from.offsetLeft)];
    beyond.sort((a, b) => off(a)[0] - off(b)[0] || off(a)[1] - off(b)[1]);
    beyond[0]?.focus();
  };

  return (
    <motion.div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label="Jump to letter"
      tabIndex={-1}
      inert={!isPresent}
      onKeyDown={onKeyDown}
      data-jump-grid
      className="absolute inset-0 z-10 overflow-y-auto p-6"
      style={{ backgroundColor: 'var(--theme-background)' }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: animated ? 0.12 * m.speed : 0 }}
      onClick={onClose}
    >
      <div
        className="mx-auto grid max-w-xl gap-2"
        style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(72px, 1fr))' }}
      >
        {ALPHABET.map((letter, i) => {
          const enabled = present.has(letter);
          return (
            <motion.button
              key={letter}
              type="button"
              disabled={!enabled}
              onClick={(e) => { e.stopPropagation(); onPick(letter); }}
              data-accent-fill={enabled || undefined}
              className="flex aspect-square cursor-pointer items-end p-2 text-3xl font-light disabled:cursor-default"
              style={{
                backgroundColor: enabled ? 'var(--theme-accent)' : 'var(--theme-surface)',
                color: enabled ? 'var(--theme-accent-text)' : 'var(--theme-text-muted)',
                transformPerspective: 500,
              }}
              initial={rich ? { rotateX: -90, opacity: 0 } : false}
              animate={{ rotateX: 0, opacity: enabled ? 1 : 0.5 }}
              transition={rich
                ? { duration: 0.3 * m.speed, delay: i * 0.012 * m.speed, ease: [0.1, 0.9, 0.2, 1] }
                : { duration: 0 }}
            >
              {letter}
            </motion.button>
          );
        })}
      </div>
    </motion.div>
  );
}

export function AppList({ apps, badges, onOpen, onBack }) {
  const m = useMotion();
  const animated = m.allows('launcher');
  const [jumping, setJumping] = useState(false);
  const scroller = useRef(null);
  const groups = useMemo(() => groupByLetter(apps), [apps]);
  const present = useMemo(() => new Set(groups.map((g) => g.letter)), [groups]);

  const rows = () => [...scroller.current.querySelectorAll('[data-app-row]')];

  useEffect(() => { scroller.current?.focus({ preventScroll: true }); }, []);

  // The letter that opened the grid gets the keyboard back if nothing is picked.
  const openedBy = useRef(null);
  const openGrid = (e) => { openedBy.current = e.currentTarget; setJumping(true); };
  const closeGrid = () => {
    setJumping(false);
    (openedBy.current || scroller.current)?.focus({ preventScroll: true });
  };

  /** Bring a letter to the top and put the keyboard on its first app. */
  const jumpTo = (letter) => {
    const section = scroller.current?.querySelector(`[data-letter="${letter}"]`);
    if (!section) return;
    const top = section.offsetTop - 8;
    if (scroller.current.scrollTo) {
      scroller.current.scrollTo({ top, behavior: animated && !m.plain ? 'smooth' : 'auto' });
    } else scroller.current.scrollTop = top;
    section.querySelector('[data-app-row]')?.focus({ preventScroll: true });
  };

  const launchRow = (row, app, keepOpen) => {
    if (keepOpen) { onOpen(app, { keepOpen }); return; }
    // The window flips open from the icon, as it does from a tile.
    const r = row.firstElementChild.getBoundingClientRect();
    onOpen(app, { tilePosition: { x: r.left, y: r.top, w: r.width, h: r.height } });
  };

  const onKeyDown = (e) => {
    const take = () => { e.preventDefault(); e.stopPropagation(); };
    // Ctrl+Enter (Cmd on a Mac) on a row opens it and stays here. Pressed by
    // hand, as not every browser makes a click of a modified Enter.
    if (e.key === 'Enter' && keepsOpen(e) && !e.altKey) {
      const row = e.target.closest?.('[data-app-row]');
      if (!row) return;
      take();
      if (!e.repeat) launchRow(row, apps.find((a) => a.id === row.dataset.appRow), true);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === 'Escape') {
      take();
      // One level out: the jump grid first, then back to the tiles.
      if (jumping) closeGrid();
      else onBack();
      return;
    }
    if ((e.key === 'Home' || e.key === 'End') && !jumping) {
      take();
      rows().at(e.key === 'Home' ? 0 : -1)?.focus();
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (jumping) return;
      take();
      const all = rows();
      const at = all.indexOf(document.activeElement);
      const next = at < 0 ? 0 : Math.min(all.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)));
      all[next]?.focus();
      return;
    }
    const letter = e.key.toLowerCase();
    if (letter.length === 1 && present.has(letter)) {
      take();
      setJumping(false);
      jumpTo(letter);
    }
  };

  return (
    <div data-app-list role="group" aria-label="All apps" className="absolute inset-0 flex flex-col" onKeyDown={onKeyDown}>
      <div className="flex shrink-0 items-center gap-4 px-4 pt-3 pb-2">
        <RoundButton icon={<ArrowUp size={14} />} label="Back to tiles" onClick={onBack} />
        <span className="text-[11px]" style={{ color: 'var(--theme-text-muted)' }}>
          {apps.length} apps<span className="app-hide-sm ml-2">· press a letter to jump</span>
        </span>
      </div>

      <div ref={scroller} tabIndex={-1} role="group" aria-label="Apps by letter" className="relative min-h-0 flex-1 overflow-y-auto px-6 outline-none">
        {/* The tail lets the last letters reach the top as well. */}
        <div className="mx-auto w-full max-w-md pb-[50vh]">
          {groups.map((group) => (
            <section key={group.letter} data-letter={group.letter} className="pt-3">
              <button
                type="button"
                aria-label={`Letter ${group.letter}, show all letters`}
                onClick={openGrid}
                className="mb-2 flex h-11 w-11 cursor-zoom-out items-end border-2 p-1 text-2xl leading-none font-light"
                style={{ borderColor: 'var(--theme-accent)', color: 'var(--theme-text)' }}
              >
                {group.letter}
              </button>
              {group.apps.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  data-app-row={app.id}
                  className="relative flex w-full cursor-pointer items-center gap-3 py-1 text-left text-[15px] hover:bg-[var(--theme-control-hover)]"
                  style={{ color: 'var(--theme-text)' }}
                  onMouseDown={holdFocus}
                  onClick={(e) => launchRow(e.currentTarget, app, keepsOpen(e))}
                >
                  <span className={`grid h-10 w-10 shrink-0 place-items-center text-white ${app.color}`}>
                    <app.icon size={20} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1 truncate font-light">{app.title}</span>
                  {badges?.[app.id] > 0 && (
                    <span className="pr-2 text-[13px] tabular-nums" style={{ color: 'var(--theme-accent-ink)' }}>
                      {badges[app.id]}<span className="sr-only"> new</span>
                    </span>
                  )}
                  <LaunchMark id={app.id} />
                </button>
              ))}
            </section>
          ))}
        </div>
      </div>

      <AnimatePresence>
        {jumping && (
          <JumpGrid
            present={present}
            onPick={(letter) => { setJumping(false); jumpTo(letter); }}
            onClose={closeGrid}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

export default AppList;
