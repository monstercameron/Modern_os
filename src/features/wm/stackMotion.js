/**
 * Motion for stacked window tiles, after the Windows 8 animation library
 * (WinJS `Animations.js`; see section 7 of plan.md). Decelerating, no bounce.
 *
 * Nothing here touches React state inside a window, so apps never remount.
 * Everything is a Web Animation layered over the real styles with no forward
 * fill: cancel one, or let it end, and the window is exactly where the kernel
 * says it is.
 *
 * Geometry is the one exception. Windows already animate their own rectangles,
 * so for a stack or unstack they are told which transition to use.
 */

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { store } from '../../kernel/index.js';
import { diffStacks } from './stackDiff.js';

export const EASE = [0.1, 0.9, 0.2, 1];
const CSS_EASE = `cubic-bezier(${EASE.join(', ')})`;

/** Milliseconds at speed 1, each the WinJS figure it is named for. */
export const TIMING = {
  exit: 117, // exitContent
  enter: 550, // enterContent, travel
  enterFade: 170, // enterContent, opacity
  move: 367, // reposition, showPopup
  stagger: 33, // reposition, second element
  popDelay: 83, // showPopup, before its fade
  popFade: 83, // showPopup, opacity
  leave: 167, // fadeOut
};

/** enterContent travels 28px; what is leaving only needs to lean away. */
const ENTER_PX = 28;
const EXIT_PX = 12;
/** How far the stack's pill travels in from the edge it sits against. */
const PILL_PX = 12;

/** How long a window keeps the transition chosen for it: covers speed 3. */
const PLACING_MS = 1500;

// ---------- what changed ----------

let seen = store.getState();
let placing = new Map(); // window id -> 'jump' | 'move' | 'late'
let batch = null; // { n, effects, ghosts }
let count = 0;
let hint = 0;
let expiry = 0;
const listeners = new Set();

const emit = () => { for (const listener of [...listeners]) listener(); };
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Say which way the next focus change steps through a stack. */
export function hintStackDirection(step) {
  hint = Math.sign(step);
  queueMicrotask(() => { hint = 0; });
}

const rectOf = (w) => (w?.b ? `${w.b.x},${w.b.y},${w.b.w},${w.b.h}` : '');

function placements(prev, next, effects, moved) {
  const map = new Map();
  if (!effects.some((e) => e.kind === 'stack' || e.kind === 'unstack')) return map;
  for (const id of moved) map.set(id, 'move');
  for (const e of effects) {
    // The dropped window settles where it lands rather than flying from where it was.
    if (e.kind === 'stack') map.set(e.top, 'jump');
    if (e.kind === 'unstack') map.set(e.out, 'move').set(e.stays, 'late');
  }
  return map;
}

/** Keep a copy looking as the original did, hovered or not. */
function freeze(original, copy) {
  const look = getComputedStyle(original);
  copy.style.transition = 'none';
  for (const name of ['opacity', 'color', 'backgroundColor']) copy.style[name] = look[name];
  if (look.position !== 'absolute') return;
  for (const name of ['top', 'right', 'bottom', 'left']) copy.style[name] = look[name];
}

/** A stack's controls about to be unmounted, copied while still on screen. */
function snapshot(effects) {
  const ghosts = new Map();
  if (typeof document === 'undefined') return ghosts;
  for (const e of effects) {
    if (e.kind !== 'pillOut') continue;
    const pill = document.querySelector(`[data-window-id="${e.from}"] > [data-stack-strip]`);
    if (!pill) continue;
    const ghost = pill.cloneNode(true);
    const originals = [pill, ...pill.querySelectorAll('*')];
    // A picture of the controls: nothing should find, focus or press it.
    [ghost, ...ghost.querySelectorAll('*')].forEach((node, i) => {
      // The root keeps its own position classes; it may be centred by margins.
      if (i > 0) freeze(originals[i], node);
      for (const { name } of [...node.attributes]) {
        if (name.startsWith('data-stack') || name === 'id') node.removeAttribute(name);
      }
    });
    ghost.setAttribute('aria-hidden', 'true');
    ghost.setAttribute('inert', '');
    ghost.setAttribute('data-pill-ghost', '');
    ghost.style.pointerEvents = 'none';
    ghosts.set(e.from, ghost);
  }
  return ghosts;
}

/*
 * Subscribed on import, so this runs before React hears about the change: the
 * windows render with their transition already chosen, and the old pill is
 * still there to copy.
 */
store.subscribe(() => {
  const prev = seen;
  const next = store.getState();
  seen = next;
  if (listeners.size === 0) return;

  const effects = diffStacks(prev, next, hint);
  const switched = prev.workspaces.current !== next.workspaces.current;
  const before = new Map(prev.windows.map((w) => [w.id, rectOf(w)]));
  const moved = next.windows
    .filter((w) => before.has(w.id) && before.get(w.id) !== rectOf(w))
    .map((w) => w.id);
  if (!effects.length && !moved.length && !switched) return;

  placing = placements(prev, next, effects, moved);
  clearTimeout(expiry);
  if (placing.size) expiry = setTimeout(() => { placing = new Map(); emit(); }, PLACING_MS);
  if (effects.length || switched) {
    count += 1;
    batch = { n: count, effects, ghosts: snapshot(effects) };
  }
  emit();
});

// ---------- hooks ----------

/** The framer-motion transition a window should move with, or null for its usual one. */
export function useStackPlacement(id, motion) {
  const get = useCallback(() => placing.get(id) ?? null, [id]);
  const kind = useSyncExternalStore(subscribe, get);
  return useMemo(() => placementTransition(kind, motion), [kind, motion]);
}

export function placementTransition(kind, motion) {
  if (!kind) return null;
  if (kind === 'jump' || motion.systemReduced || !motion.allows('windowTransitions')) return { duration: 0 };
  return {
    duration: (TIMING.move * motion.speed) / 1000,
    delay: kind === 'late' ? (TIMING.stagger * motion.speed) / 1000 : 0,
    ease: EASE,
  };
}

const getBatch = () => batch;
export const useStackBatch = () => useSyncExternalStore(subscribe, getBatch);

// ---------- playing ----------

/** Cancel functions for everything still running. */
const running = new Set();

/** Put every window back to its real styles. */
export function stopStackMotion() {
  for (const cancel of [...running]) cancel();
  running.clear();
}

function run(element, frames, options, done) {
  if (!element?.animate) return;
  const animation = element.animate(frames, { easing: CSS_EASE, ...options });
  const cancel = () => { animation.cancel(); done?.(); };
  running.add(cancel);
  animation.finished?.then(
    () => { running.delete(cancel); done?.(); },
    () => {},
  );
}

const windowEl = (id) => document.querySelector(`[data-window-id="${id}"]`);
const bodyOf = (win) => win?.querySelector('[data-window-body]');
const pillOf = (win) => win?.querySelector(':scope > [data-stack-strip]');

/** The offset from an element's place toward the nearest edge of its window. */
function towardEdge(element, win) {
  const a = element.getBoundingClientRect();
  const b = win.getBoundingClientRect();
  const [, x, y] = [
    [b.right - a.right, 1, 0], [a.left - b.left, -1, 0],
    [b.bottom - a.bottom, 0, 1], [a.top - b.top, 0, -1],
  ].sort((p, q) => p[0] - q[0])[0];
  return `${x * PILL_PX}px ${y * PILL_PX}px`;
}

/**
 * Play one batch of effects. Call after React has committed the change and
 * before the browser paints it.
 *
 * "reduced" keeps the fades and the windows' own moves, and drops the travel
 * and scaling.
 */
export function playStackMotion({ effects, ghosts }, motion) {
  stopStackMotion();
  if (motion.systemReduced || !motion.allows('windowTransitions')) return;
  const full = motion.level === 'full';
  const ms = (name) => Math.round(TIMING[name] * motion.speed);

  /** enterContent: fade in, rising from below going forward, dropping going back. */
  const enter = (body, dir, delay) => {
    run(body, [{ opacity: 0 }, { opacity: 1 }],
      { duration: ms('enterFade'), delay, fill: 'backwards' });
    if (!full) return;
    run(body, [{ translate: `0 ${dir * ENTER_PX}px` }, { translate: '0 0' }],
      { duration: ms('enter'), delay, fill: 'backwards' });
  };

  /** The two dots that swap states trade places, so the lit one is seen to move. */
  const slideDot = (win, fromIndex, toIndex) => {
    const pips = win?.querySelectorAll('[data-stack-pip]');
    const from = pips?.[fromIndex];
    const to = pips?.[toIndex];
    if (!from || !to) return;
    const x = from.offsetLeft - to.offsetLeft;
    const y = from.offsetTop - to.offsetTop;
    // The lit dot passes over the other. Dots are grid items, so z-index works.
    for (const [pip, sign, zIndex] of [[to, 1, 1], [from, -1, 0]]) {
      run(pip.firstElementChild, [
        { translate: `${sign * x}px ${sign * y}px`, zIndex, composite: 'add' },
        { translate: '0px 0px', zIndex, composite: 'add' },
      ], { duration: ms('move') });
    }
  };

  const pillAppearing = new Set(effects.filter((e) => e.kind === 'pillIn').map((e) => e.on));

  for (const e of effects) {
    if (e.kind === 'cycle') {
      const incoming = windowEl(e.to);
      const outgoing = windowEl(e.from);
      if (!incoming) continue;
      if (outgoing) {
        /*
         * exitContent. The window that was showing stays put underneath, and
         * the new one is see-through until the old content has gone, so its
         * frame and controls never leave the top.
         */
        const held = { visibility: 'visible', pointerEvents: 'none' };
        const clear = { backgroundColor: 'transparent' };
        const timing = { duration: ms('exit'), easing: 'linear' };
        run(outgoing, [held, held], timing);
        run(incoming, [clear, clear], timing);
        run(bodyOf(outgoing), [
          { opacity: 1, translate: '0 0' },
          { opacity: 0, translate: full ? `0 ${-e.dir * EXIT_PX}px` : '0 0' },
        ], timing);
      }
      enter(bodyOf(incoming), e.dir, outgoing ? ms('exit') : 0);
      slideDot(incoming, e.fromIndex, e.toIndex);
    }

    if (e.kind === 'heir') enter(bodyOf(windowEl(e.id)), 1, 0);

    if (e.kind === 'stack') {
      const top = windowEl(e.top);
      // Settles down into the slot from just above it…
      // A linear fade, so the one falling back is seen through it for a moment.
      // 3%, not dragSourceEnd's 5%: that figure is for a tile, not a whole pane.
      run(top, [{ opacity: 0 }, { opacity: 1 }], { duration: ms('enterFade'), easing: 'linear' });
      if (full) run(top, [{ scale: '1.03' }, { scale: '1' }], { duration: ms('move') });
      // …while the one it covers falls back and dims.
      const held = { visibility: 'visible', pointerEvents: 'none' };
      run(windowEl(e.under), [
        { ...held, scale: '1', filter: 'brightness(1)' },
        { ...held, scale: full ? '0.94' : '1', filter: 'brightness(0.65)' },
      ], { duration: ms('move') });
      if (!pillAppearing.has(e.top)) slideDot(top, e.fromIndex, e.toIndex);
    }

    if (e.kind === 'pillIn') {
      // showPopup: it travels at once and fades up a moment later.
      const win = windowEl(e.on);
      const pill = pillOf(win);
      if (!pill) continue;
      run(pill, [{ opacity: 0 }, { opacity: 1 }], {
        duration: ms('popFade'), delay: ms('popDelay'), easing: 'linear', fill: 'backwards',
      });
      if (full) {
        run(pill, [{ translate: towardEdge(pill, win) }, { translate: '0px 0px' }],
          { duration: ms('move'), composite: 'add' });
      }
    }

    if (e.kind === 'pillOut') {
      const ghost = ghosts.get(e.from);
      const win = windowEl(e.on);
      if (!ghost || !win?.animate) continue;
      win.appendChild(ghost);
      // Held at the end only until it is removed, so it cannot flash back.
      const timing = { duration: ms('leave'), fill: 'forwards' };
      run(ghost, [{ opacity: 1 }, { opacity: 0 }], timing, () => ghost.remove());
      if (full) {
        run(ghost, [{ translate: '0px 0px' }, { translate: towardEdge(ghost, win) }],
          { ...timing, composite: 'add' });
      }
    }
  }
}
