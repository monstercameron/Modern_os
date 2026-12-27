import { useEffect, useLayoutEffect, useRef } from 'react';
import { useMotion } from '../../hooks/useMotion.js';
import { playStackMotion, stopStackMotion, useStackBatch } from './stackMotion.js';

/**
 * Plays the transitions of stacked tiles. Draws nothing; it must be rendered
 * after the windows so their changes are in the DOM when it runs.
 */
export function StackMotion() {
  const batch = useStackBatch();
  const motion = useMotion();
  // Whatever happened before this mounted is not news.
  const played = useRef(batch?.n ?? 0);

  useLayoutEffect(() => {
    if (!batch || batch.n === played.current) return;
    played.current = batch.n;
    playStackMotion(batch, motion);
  }, [batch, motion]);

  useEffect(() => stopStackMotion, []);

  return null;
}

export default StackMotion;
