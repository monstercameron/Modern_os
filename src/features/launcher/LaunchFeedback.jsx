/**
 * What shows that a launch which stayed on the start screen happened: a toast
 * that says what, and a tick on what was pressed. See keepOpen.js.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check } from 'lucide-react';
import eventBus from '../../utils/eventBus.js';
import { useMotion } from '../../hooks/useMotion.js';
import { OPENED_BEHIND } from './keepOpen.js';

const TOAST_MS = 2600;
const MARK_MS = 1400;

const EASE = [0.1, 0.9, 0.2, 1];

/** The latest report that passes `wanted`, numbered, until `ms` have passed. */
function useReport(ms, wanted) {
  const [shown, setShown] = useState(null);
  useEffect(() => eventBus.subscribe(OPENED_BEHIND, (report) => {
    if (wanted(report)) setShown((was) => ({ ...report, n: (was?.n ?? 0) + 1 }));
  }), [wanted]);
  useEffect(() => {
    if (!shown) return undefined;
    const timer = setTimeout(() => setShown(null), ms);
    return () => clearTimeout(timer);
  }, [shown, ms]);
  return shown;
}

/** Whether things may move: not under reduced motion. */
function useMoves() {
  const settings = useMotion();
  return {
    moves: settings.allows('launcher') && !settings.plain && !settings.systemReduced,
    speed: settings.speed,
  };
}

// Something with its own notice says nothing twice.
const spoken = (report) => !report.quiet;

/** A Windows 8 toast in the corner of the start screen. */
export function LaunchToast() {
  const shown = useReport(TOAST_MS, spoken);
  const { moves, speed } = useMoves();
  const Icon = shown?.icon;

  return (
    // Always there, so that what appears in it is read out.
    <div role="status" aria-atomic="true" data-launch-status className="pointer-events-none absolute right-4 bottom-6 z-10">
      <AnimatePresence>
        {shown && (
          <motion.div
            data-launch-toast
            className="flex w-72 max-w-[calc(100vw-2rem)] items-center gap-3 border p-2.5"
            style={{
              background: 'var(--theme-surface-elevated)',
              color: 'var(--theme-text)',
              borderColor: 'var(--theme-accent)',
              borderRadius: 'var(--theme-radius-sm)',
              boxShadow: 'var(--theme-shadow)',
            }}
            initial={moves ? { x: 64, opacity: 0 } : false}
            animate={{ x: 0, opacity: 1 }}
            exit={moves ? { x: 32, opacity: 0 } : { opacity: 0, transition: { duration: 0 } }}
            transition={{ duration: moves ? 0.28 * speed : 0, ease: EASE }}
          >
            <span aria-hidden="true" className={`grid h-10 w-10 shrink-0 place-items-center text-white ${shown.color}`}>
              {Icon && <Icon size={20} />}
            </span>
            {/* Keyed, so that the same words a second time are read a second time. */}
            <span key={shown.n} className="min-w-0 leading-tight">
              <span className="block truncate text-[13px] font-semibold">{shown.title}</span>{' '}
              <span className="block text-[11px]" style={{ color: 'var(--theme-text-muted)' }}>{shown.detail}</span>
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Windows 8's selection tick, for a moment, over what was just opened. */
export function LaunchMark({ id }) {
  const wanted = useCallback((report) => report.id === id && report.ok, [id]);
  const shown = useReport(MARK_MS, wanted);
  const { moves, speed } = useMoves();
  if (!shown) return null;

  return (
    <motion.span
      key={shown.n}
      data-launch-mark
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[6]"
      style={{ boxShadow: 'inset 0 0 0 3px var(--theme-accent), inset 0 0 0 4px rgba(255,255,255,.85)' }}
      initial={moves ? { opacity: 0, scale: 1.08 } : false}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: moves ? 0.2 * speed : 0, ease: EASE }}
    >
      <span
        className="absolute top-0 right-0 h-7 w-7"
        style={{ background: 'var(--theme-accent)', clipPath: 'polygon(0 0, 100% 0, 100% 100%)' }}
      />
      <Check size={13} strokeWidth={3} className="absolute top-0.5 right-0.5" style={{ color: 'var(--theme-accent-text)' }} />
    </motion.span>
  );
}
