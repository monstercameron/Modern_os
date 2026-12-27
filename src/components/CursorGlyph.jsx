import React, { useEffect, useState } from 'react';
import { motion, useMotionValue } from 'framer-motion';
import { Menu, ZoomIn } from 'lucide-react';
import { useMotion } from '../hooks/useMotion.js';

const SIZE = { idle: 8, tile: 34, control: 22, menu: 30, zoom: 30 };

const modeAt = (target) => {
  if (target.closest?.('[data-tile-control], button, input')) return 'control';
  return target.closest?.('[data-tile]') ? 'tile' : 'idle';
};

/**
 * A mark that trails the mouse or pen over the start screen and says what a
 * click would do. It never takes events and the system cursor stays visible.
 */
export function CursorGlyph({ boardRef }) {
  const { level } = useMotion();
  const off = level === 'none';
  const full = level === 'full';
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const [mode, setMode] = useState(null); // null while there is no mouse
  const [flash, setFlash] = useState(null); // 'menu' | 'zoom', briefly
  const [down, setDown] = useState(false);
  const [pulse, setPulse] = useState(0);

  useEffect(() => {
    const board = boardRef.current;
    if (!board || off) return undefined;
    let timer = 0;
    const show = (name) => {
      clearTimeout(timer);
      setFlash(name);
      timer = setTimeout(() => setFlash(null), 500);
    };
    const track = (e) => {
      if (e.pointerType === 'touch') { setMode(null); return false; }
      const box = board.getBoundingClientRect();
      x.set(e.clientX - box.left);
      y.set(e.clientY - box.top);
      setMode(modeAt(e.target));
      return true;
    };
    const onDown = (e) => {
      if (!track(e) || e.button !== 0) return;
      setDown(true);
      setPulse((n) => n + 1);
    };
    const onUp = () => setDown(false);
    const onLeave = () => { setMode(null); setDown(false); };
    const onMenu = () => show('menu');
    const onWheel = (e) => { if (e.ctrlKey || e.metaKey) show('zoom'); };
    const onGesture = () => show('zoom');

    const listeners = [
      ['pointermove', track], ['pointerdown', onDown], ['pointerup', onUp],
      ['pointercancel', onLeave], ['pointerleave', onLeave],
      ['contextmenu', onMenu], ['wheel', onWheel], ['gesturechange', onGesture],
    ];
    // Capture: tile controls stop their pointerdown from bubbling.
    for (const [type, fn] of listeners) board.addEventListener(type, fn, type === 'pointerleave' ? false : { capture: true, passive: true });
    return () => {
      clearTimeout(timer);
      for (const [type, fn] of listeners) board.removeEventListener(type, fn, type !== 'pointerleave');
    };
  }, [boardRef, off, x, y]);

  if (off || mode === null) return null;

  const shown = flash || mode;
  const size = SIZE[shown];
  const spring = full ? { type: 'spring', stiffness: 520, damping: 34, mass: 0.5 } : { duration: 0 };

  return (
    <motion.div
      data-cursor-glyph={shown}
      aria-hidden="true"
      className="pointer-events-none absolute left-0 top-0 z-[20]"
      style={{ x, y, filter: 'drop-shadow(0 0 1px rgba(0,0,0,.9))', color: 'var(--theme-accent)' }}
    >
      <motion.div
        initial={false}
        animate={{ width: size, height: size, x: -size / 2, y: -size / 2, scale: down ? 0.75 : 1 }}
        transition={spring}
      >
        <svg viewBox="0 0 32 32" width="100%" height="100%" fill="none" stroke="currentColor" strokeWidth="2">
          {shown === 'idle' && <circle cx="16" cy="16" r="9" fill="currentColor" stroke="none" />}
          {/* Corner brackets around a tile. */}
          {shown === 'tile' && <path d="M2 9V2h7M23 2h7v7M30 23v7h-7M9 30H2v-7" />}
          {shown === 'control' && <circle cx="16" cy="16" r="13" strokeWidth="3" />}
          {(shown === 'menu' || shown === 'zoom') && <circle cx="16" cy="16" r="14" />}
        </svg>
        {/* The mode badge sits clear of the system cursor. */}
        {shown === 'menu' && <Menu size={12} className="absolute -right-3 -top-1" />}
        {shown === 'zoom' && <ZoomIn size={12} className="absolute -right-3 -top-1" />}
      </motion.div>
      {full && pulse > 0 && (
        <motion.span
          key={pulse}
          data-cursor-pulse
          className="absolute -left-4 -top-4 w-8 h-8 rounded-full border-2"
          style={{ borderColor: 'currentColor' }}
          initial={{ scale: 0.3, opacity: 1 }}
          animate={{ scale: 1.4, opacity: 0 }}
          transition={{ duration: 0.36, ease: 'easeOut' }}
        />
      )}
    </motion.div>
  );
}

export default CursorGlyph;
