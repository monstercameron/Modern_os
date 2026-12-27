/**
 * Tells the zoom between layers (zoom.js) what the theme and the system allow.
 * Importing it starts the zoom watching, so the shell imports it at the top.
 */

import { useEffect } from 'react';
import { useMotion } from '../../hooks/useMotion.js';
import { setZoomMotion } from './zoom.js';

export function LayerZoom() {
  const motion = useMotion();
  useEffect(() => {
    setZoomMotion({ on: motion.allows('windowTransitions') && !motion.plain, speed: motion.speed });
  }, [motion]);
  return null;
}

export default LayerZoom;
