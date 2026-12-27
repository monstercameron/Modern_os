/**
 * The settings you can see: brightness dims (or lifts) the whole screen, and
 * compact mode tightens the apps. The screen is the only thing they touch.
 */
import React, { useEffect } from 'react';
import { useSettings } from '../../hooks/useSettings.jsx';
import './systemEffects.css';

/** Where the brightness slider leaves the screen as designed. */
export const NEUTRAL_BRIGHTNESS = 80;

export function SystemEffects() {
  const { settings } = useSettings();
  const { brightness } = settings.system;
  const { compactMode } = settings.layout;

  useEffect(() => {
    document.documentElement.dataset.compact = String(Boolean(compactMode));
    return () => { delete document.documentElement.dataset.compact; };
  }, [compactMode]);

  if (brightness === NEUTRAL_BRIGHTNESS) return null;
  const dim = brightness < NEUTRAL_BRIGHTNESS;
  return (
    <div
      data-brightness-veil
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none"
      style={{
        zIndex: 5000,
        backgroundColor: dim ? '#000' : '#fff',
        mixBlendMode: dim ? 'normal' : 'soft-light',
        opacity: dim
          ? ((NEUTRAL_BRIGHTNESS - brightness) / NEUTRAL_BRIGHTNESS) * 0.65
          : ((brightness - NEUTRAL_BRIGHTNESS) / (100 - NEUTRAL_BRIGHTNESS)) * 0.35,
      }}
    />
  );
}
