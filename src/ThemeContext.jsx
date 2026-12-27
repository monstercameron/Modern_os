import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import {
  PRESETS,
  DEFAULT_THEME,
  applyTheme,
  normalizeTheme,
  SHADOW_LEVELS,
  MOTION_LEVELS,
  MOTION_EFFECTS,
  isHexColor,
} from './services/theme.js';
import { read, write } from './services/persistence.js';
import { dispatch, actions } from './kernel/index.js';

/**
 * Theme state for React.
 *
 * The engine in services/theme.js owns the token schema and the CSS variable
 * write; this provider owns which theme is current and persists it.
 */

/**
 * Legacy shape kept for callers that only ever wanted the five colours.
 * New code should read the full theme object or the CSS variables.
 */
export const themes = {
  light: PRESETS.light.colors,
  dark: PRESETS.dark.colors,
};

export const themeVar = (property) => `var(--theme-${property})`;
export const themeStyle = (...styles) => styles.reduce((acc, s) => ({ ...acc, ...s }), {});
export const themedBg = (property = 'surface') => ({ backgroundColor: themeVar(property) });
export const themedText = (property = 'text') => ({ color: themeVar(property) });
export const themedBorder = (property = 'border') => ({ borderColor: themeVar(property) });

const ThemeContext = createContext(null);

const STORAGE_SLICE = 'theme';

const switchPreset = (prev, key) =>
  normalizeTheme({ ...PRESETS[key], accentOverride: prev.accentOverride, motion: prev.motion });

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(() => {
    const saved = read(STORAGE_SLICE, null);
    return normalizeTheme(saved || DEFAULT_THEME);
  });

  // One write per change; every consumer reads CSS variables.
  useEffect(() => {
    applyTheme(theme);
    write(STORAGE_SLICE, theme);
  }, [theme]);

  // The window gap is a theme token, so tiled windows need new rectangles.
  // Keyed on the geometry alone: dragging a colour picker must not retile.
  useEffect(() => {
    dispatch(actions.retileAll());
  }, [theme.windowGap, theme.tileGap, theme.borderWidth]);

  /**
   * Replace the theme. A preset key keeps what belongs to the user rather than
   * to the look: a chosen accent and the motion settings.
   */
  const setTheme = useCallback((next) => {
    if (typeof next !== 'string') {
      setThemeState(normalizeTheme(next));
      return;
    }
    if (!PRESETS[next]) {
      console.warn(`[theme] unknown preset "${next}"`);
      return;
    }
    setThemeState((prev) => switchPreset(prev, next));
  }, []);

  /** Choose an accent for every theme; null returns to the preset's own. */
  const setAccent = useCallback((value) => {
    if (value !== null && !isHexColor(value)) return;
    setThemeState((prev) => {
      if (value !== null) return normalizeTheme({ ...prev, accentOverride: value });
      const { accent, accentText } = (PRESETS[prev.preset] || DEFAULT_THEME).colors;
      return normalizeTheme({
        ...prev,
        accentOverride: null,
        colors: { ...prev.colors, accent, accentText },
      });
    });
  }, []);

  /** Patch part of the theme — colors merge, everything else replaces. */
  const updateTheme = useCallback((patch) => {
    setThemeState((prev) =>
      normalizeTheme({
        ...prev,
        ...patch,
        name: patch.name ?? (prev.name.endsWith('(edited)') ? prev.name : `${prev.name} (edited)`),
        colors: { ...prev.colors, ...(patch.colors || {}) },
      })
    );
  }, []);

  /** Set one colour token. */
  const setColor = useCallback((key, value) => {
    if (key === 'accent') setAccent(value);
    // A hand-picked label colour has to outrank the computed one.
    else if (key === 'accentText') updateTheme({ accentOverride: null, colors: { accentText: value } });
    else updateTheme({ colors: { [key]: value } });
  }, [setAccent, updateTheme]);

  const resetTheme = useCallback(() => setThemeState(normalizeTheme(DEFAULT_THEME)), []);

  const toggleLightDark = useCallback(() => {
    setThemeState((prev) => switchPreset(prev, prev.mode === 'light' ? 'dark' : 'light'));
  }, []);

  const getColor = useCallback((key) => theme.colors[key], [theme]);

  const value = useMemo(() => ({
    theme,
    currentTheme: theme.mode,
    presets: PRESETS,
    shadowLevels: SHADOW_LEVELS,
    motionLevels: MOTION_LEVELS,
    motionEffects: MOTION_EFFECTS,

    setTheme,
    updateTheme,
    setColor,
    setAccent,
    resetTheme,
    toggleLightDark,

    // Kept for existing callers.
    applyPreset: setTheme,
    updateCustomTheme: updateTheme,
    isLight: theme.mode === 'light',
    isDark: theme.mode === 'dark',
    getColor,
    themes,
  }), [theme, setTheme, updateTheme, setColor, setAccent, resetTheme, toggleLightDark, getColor]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within a ThemeProvider');
  return context;
}
