/**
 * Press feedback after the phone's tilt effect: a held tile tips further toward
 * the pointer than it does on hover, sinks more the nearer the middle it was
 * pressed, and keeps the pose for a moment after release.
 *
 * The 0.3 rad maximum and 200ms release delay are TiltEffect's own:
 * https://github.com/microsoftarchive/WindowsPhoneToolkit/blob/master/Microsoft.Phone.Controls.Toolkit/Effects/TiltEffect.cs
 */

import { useEffect } from 'react';
import { useSpring } from 'framer-motion';

export const PRESS_TILT_DEGREES = 17; // 0.3 rad
const RELEASE_DELAY_MS = 200;

/** A multiplier on the hover tilt, sprung up while pressed. */
export function usePressBoost(pressed, hoverDegrees, speed = 1) {
  const boost = useSpring(1, { stiffness: 700, damping: 40, mass: 0.5 });
  useEffect(() => {
    if (pressed) {
      boost.set(PRESS_TILT_DEGREES / hoverDegrees);
      return undefined;
    }
    const t = setTimeout(() => boost.set(1), RELEASE_DELAY_MS * speed);
    return () => clearTimeout(t);
  }, [pressed, hoverDegrees, speed, boost]);
  return boost;
}

/** The scale of a tile pressed at (x, y), each -0.5..0.5 from its middle. */
export const pressScale = (x, y) => 1 - 0.035 * (1 - Math.min(1, Math.abs(x) + Math.abs(y)));
