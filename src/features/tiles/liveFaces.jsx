/**
 * Whole-face live tile templates: cycle, peek, mosaic and flip.
 *
 * The phone's flip / cycle templates and the desktop's peek templates:
 * https://learn.microsoft.com/en-us/previous-versions/windows/apps/hh202948(v=vs.105)
 * https://learn.microsoft.com/en-us/previous-versions/windows/apps/hh761491(v=win.10)
 *
 * None of these keeps a timer. Each moves only when its feed publishes, so the
 * scheduler's limit on tiles updating at once covers them too.
 *
 * The pictures are drawn here; there are no photos to ship.
 */

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useMotion } from '../../hooks/useMotion.js';

/** How many times `value` has changed since this face appeared. */
export function useChangeCount(value) {
  const [seen, setSeen] = useState({ value, count: 0 });
  if (seen.value !== value) setSeen({ value, count: seen.count + 1 });
  return seen.count;
}

function useFaceMotion() {
  const m = useMotion();
  return { speed: m.speed, rich: m.allows('tileContent') && !m.plain };
}

const EASE = [0.1, 0.9, 0.2, 1];

/** Reach past the frame's padding so art runs to the tile's edges. */
const bleed = ({ padding, faceZoom }) => ({ inset: -(padding / faceZoom) });

/** Keeps white text legible over whatever is under it. */
export const Scrim = () => (
  <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent" />
);

/* ------------------------------------------------------------------ art */

const SCENES = [
  { id: 'dunes', sky: ['#f6a65a', '#f9d29d'], sun: [120, 30, 14, '#fff3c4'], land: [['M0 62Q45 40 90 62T180 56V90H0Z', '#c9713f'], ['M0 76Q60 54 110 74T180 70V90H0Z', '#8f4527']] },
  { id: 'sea', sky: ['#2b3a67', '#e8836b'], sun: [80, 52, 17, '#ffd27d'], land: [['M0 54H180V90H0Z', '#1f4e6b'], ['M0 68Q45 62 90 68T180 68V90H0Z', '#133247']] },
  { id: 'peaks', sky: ['#5b8fc7', '#cfe3f2'], sun: [34, 22, 9, '#ffffff'], land: [['M0 72L48 26L78 58L112 18L180 74V90H0Z', '#46617d'], ['M0 80L40 58L86 78L132 52L180 80V90H0Z', '#27394d']] },
  { id: 'forest', sky: ['#1f6f6b', '#a8d8b9'], sun: [142, 24, 10, '#f4ffe0'], land: [['M0 58L12 40L24 58L36 36L50 60L66 42L80 62L96 34L112 60L128 44L142 62L158 38L180 60V90H0Z', '#17513f'], ['M0 76Q60 62 120 76T180 74V90H0Z', '#0d3328']] },
  { id: 'night', sky: ['#0d1033', '#4a3a78'], sun: [138, 22, 8, '#e8e6ff'], land: [['M0 90V54H20V40H38V62H54V30H70V58H90V46H108V66H124V36H142V56H160V48H180V90Z', '#14132b']] },
];

export function Scene({ index }) {
  const scene = SCENES[((index % SCENES.length) + SCENES.length) % SCENES.length];
  const [cx, cy, r, fill] = scene.sun;
  const gradient = `sky-${scene.id}`;
  return (
    <svg
      data-scene={scene.id}
      aria-hidden="true"
      className="h-full w-full"
      viewBox="0 0 180 90"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={scene.sky[0]} />
          <stop offset="1" stopColor={scene.sky[1]} />
        </linearGradient>
      </defs>
      <rect width="180" height="90" fill={`url(#${gradient})`} />
      <circle cx={cx} cy={cy} r={r} fill={fill} />
      {scene.land.map(([d, colour]) => <path key={d} d={d} fill={colour} />)}
    </svg>
  );
}

/* ---------------------------------------------------------------- cycle */

/** One picture after another, each pushing the last one off the top. */
export function CycleArt({ step, liveliness }) {
  const { speed, rich } = useFaceMotion();
  return (
    <div data-live-template="cycle" className="absolute overflow-hidden" style={bleed(liveliness)}>
      <AnimatePresence initial={false}>
        <motion.div
          key={step}
          className="absolute inset-0"
          initial={rich ? { y: '100%' } : { opacity: 0 }}
          animate={rich ? { y: 0 } : { opacity: 1 }}
          exit={rich ? { y: '-100%' } : { opacity: 0 }}
          transition={{ duration: rich ? 0.7 * speed : 0, ease: EASE }}
        >
          <Scene index={step} />
        </motion.div>
      </AnimatePresence>
      <Scrim />
    </div>
  );
}

/* ----------------------------------------------------------------- peek */

/**
 * A picture with words underneath it. The pair scrolls up to show the words
 * and, on the next update, back down to the picture.
 */
export function PeekPanels({ up, front, back, liveliness }) {
  const { speed, rich } = useFaceMotion();
  return (
    <div data-live-template="peek" data-peek={up ? 'up' : 'down'} className="absolute overflow-hidden" style={bleed(liveliness)}>
      <motion.div
        className="absolute inset-x-0 top-0 h-[200%]"
        initial={false}
        animate={{ y: up ? '-50%' : '0%' }}
        transition={{ duration: rich ? 0.8 * speed : 0, ease: EASE }}
      >
        <div className="relative h-1/2" aria-hidden={up}>{front}</div>
        <div className="relative h-1/2" aria-hidden={!up}>{back}</div>
      </motion.div>
    </div>
  );
}

/* --------------------------------------------------------------- mosaic */

export const PEOPLE = ['SC', 'MW', 'PR', 'TA', 'DO', 'SJ', 'MC', 'AL', 'JK', 'RB', 'NV', 'EH', 'LM', 'KS', 'FY', 'GB', 'IT', 'CW', 'OP', 'ZH', 'AV', 'BD', 'QU', 'YN', 'HR', 'WE', 'UG', 'XI', 'VK', 'ML', 'DS', 'PF'];

/** Tints of the tile's own colour, so the mosaic reads as one tile. */
const SHADES = ['rgba(255,255,255,.28)', 'rgba(0,0,0,.18)', 'rgba(255,255,255,.14)', 'rgba(0,0,0,.06)', 'rgba(255,255,255,.06)'];

/**
 * A wall of faces where a couple of squares turn over at each update. It stops
 * `foot` short of the face's bottom edge, which leaves the label its own strip.
 */
export function Mosaic({ step, liveliness, foot = 24 }) {
  const { speed, rich } = useFaceMotion();
  const columns = Math.min(8, Math.max(3, Math.round(liveliness.pixelWidth / 46)));
  const above = liveliness.pixelHeight - (foot + liveliness.padding);
  const rows = Math.min(8, Math.max(1, Math.round(above / 36)));
  const count = Math.min(columns * rows, PEOPLE.length);

  // Which person each square shows, as a number of turns taken.
  const turns = useRef([]);
  const done = useRef(0);
  if (done.current !== step) {
    done.current = step;
    for (const square of [(step * 7 + 3) % count, (step * 11 + 8) % count]) {
      turns.current[square] = (turns.current[square] || 0) + 1;
    }
  }

  return (
    <div
      data-live-template="mosaic"
      aria-hidden="true"
      className="absolute grid overflow-hidden"
      style={{
        ...bleed(liveliness),
        bottom: foot,
        gridTemplateColumns: `repeat(${columns}, 1fr)`,
        gridTemplateRows: `repeat(${rows}, 1fr)`,
      }}
    >
      {Array.from({ length: count }, (_, i) => {
        const person = (i + (turns.current[i] || 0) * 13) % PEOPLE.length;
        return (
          <div key={i} className="relative" style={{ perspective: 300 }}>
            <AnimatePresence initial={false}>
              <motion.span
                key={person}
                className="absolute inset-0 grid place-items-center text-[11px] font-light"
                style={{ backgroundColor: SHADES[person % SHADES.length], backfaceVisibility: 'hidden' }}
                initial={rich ? { rotateY: -180 } : { opacity: 0 }}
                animate={rich ? { rotateY: 0 } : { opacity: 1 }}
                exit={rich ? { rotateY: 180 } : { opacity: 0 }}
                transition={{ duration: rich ? 0.6 * speed : 0, ease: EASE }}
              >
                {PEOPLE[person]}
              </motion.span>
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}

/* ----------------------------------------------------------------- flip */

/**
 * Turn the whole tile over, frame and all.
 *
 * Returns the side to draw, which changes while the tile is edge-on. While
 * `hold` is true (pointer or keyboard on the tile) it stays as it is, so a
 * control never turns away from under you. Without movement the tile stays on
 * its front, where the new value is.
 *
 * @param {{current: HTMLElement|null}} ref - any element inside the tile
 * @param {boolean} turned - whether it should be showing its back
 * @param {boolean} hold
 */
export function useTileFlip(ref, turned, hold) {
  const { speed, rich } = useFaceMotion();
  const wantBack = rich && turned;
  const [back, setBack] = useState(wantBack);

  useEffect(() => {
    if (hold || wantBack === back) return undefined;
    const tile = ref.current?.closest('[data-tile]');
    if (!rich || !tile?.animate) { setBack(wantBack); return undefined; }

    const turn = (from, to, easing) => tile.animate(
      [from, to].map((deg) => ({ transform: `perspective(600px) rotateX(${deg}deg)` })),
      { duration: 220 * speed, easing },
    );
    let animation = turn(0, 90, 'ease-in');
    animation.onfinish = () => {
      setBack(wantBack);
      animation = turn(-90, 0, 'cubic-bezier(0.1, 0.9, 0.2, 1)');
    };
    return () => { animation.onfinish = null; };
    // `back` is read, not watched: changing it mid-turn must not restart.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantBack, hold, rich, speed, ref]);

  return back;
}
