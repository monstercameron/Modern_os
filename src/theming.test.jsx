// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';

import App from './App.jsx';
import { ThemeProvider, useTheme } from './ThemeContext.jsx';
import { SettingsProvider } from './hooks/useSettings.jsx';
import { store, dispatch, actions } from './kernel/index.js';
import { reducer, initialState } from './kernel/reducer.js';
import { APPS } from './config/apps.js';
import { read } from './services/persistence.js';
import {
  ACCENT_SWATCHES, PRESETS, contrastRatio, readableText, themeToCssVars,
} from './services/theme.js';

const cssVar = (name) => document.documentElement.style.getPropertyValue(`--theme-${name}`);
const q = (selector) => document.querySelector(selector);
const click = (selector) => fireEvent.click(q(selector));

let api;
function Probe() {
  api = useTheme();
  return null;
}

const mount = () => render(
  <SettingsProvider>
    <ThemeProvider>
      <Probe />
      <App />
    </ThemeProvider>
  </SettingsProvider>,
);

beforeEach(() => {
  localStorage.clear();
  store.replaceState(reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 })));
  mount();
});

afterEach(cleanup);

const openPicker = () => click('button[aria-label="Theme and accent"]');

describe('theme tokens', () => {
  it('gives every preset and accent swatch a readable label colour', () => {
    for (const [key, preset] of Object.entries(PRESETS)) {
      const { accent, accentText } = preset.colors;
      expect(contrastRatio(accent, accentText), key).toBeGreaterThanOrEqual(4.5);
    }
    for (const { id, value } of ACCENT_SWATCHES) {
      expect(contrastRatio(value, readableText(value)), id).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('writes the whole token set for every preset', () => {
    const names = [
      'background', 'surface', 'surface-alt', 'surface-elevated', 'chrome-bg', 'chrome-border',
      'border', 'text', 'text-muted', 'control-bg', 'control-hover', 'control-active',
      'control-border', 'focus-ring', 'accent', 'accent-text', 'accent-soft', 'accent-hover',
      'danger', 'danger-text', 'success', 'radius', 'radius-sm', 'border-width', 'shadow',
      'window-gap', 'tile-gap',
    ];
    for (const preset of Object.values(PRESETS)) {
      const vars = themeToCssVars(preset);
      for (const name of names) expect(vars[`--theme-${name}`], `${preset.name} ${name}`).toBeTruthy();
    }
  });

  it('updates accent, tint and label colour together', () => {
    act(() => api.setAccent('#fde047'));
    expect(cssVar('accent')).toBe('#fde047');
    expect(cssVar('accent-soft')).toContain('#fde047');
    expect(cssVar('accent-text')).toBe('#0b1220');

    act(() => api.setAccent('#1e1b4b'));
    expect(cssVar('accent-text')).toBe('#ffffff');
    expect(cssVar('accent-hover')).not.toBe('#1e1b4b');
  });

  it('keeps a chosen accent across presets until the theme accent is restored', () => {
    act(() => api.setAccent('#e11d48'));
    act(() => api.setTheme('nord'));
    expect(cssVar('accent')).toBe('#e11d48');
    act(() => api.setAccent(null));
    expect(cssVar('accent')).toBe(PRESETS.nord.colors.accent);
  });
});

describe('light theme in the shell', () => {
  it('draws taskbar and window controls from tokens', () => {
    act(() => { dispatch(actions.openWindow(APPS.find((a) => a.id === 'calculator'), {})); });
    act(() => api.setTheme('light'));

    expect(document.documentElement.dataset.themeMode).toBe('light');
    expect(cssVar('surface')).toBe('#ffffff');
    expect(cssVar('text')).toBe('#111111');
    expect(cssVar('chrome-bg')).toBe('#ffffff');
    expect(contrastRatio(cssVar('text'), cssVar('chrome-bg'))).toBeGreaterThanOrEqual(4.5);

    const pill = q('.wc-pill');
    expect(pill.dataset.state).toBe('active');
    expect(pill.getAttribute('style')).toBeNull();

    click('[data-tiled-action="float"]');
    const titlebar = q('[data-titlebar]');
    expect(titlebar.querySelector('.wc-group')).toBeTruthy();
    const controls = [...titlebar.querySelectorAll('button')];
    expect(controls.length).toBe(4);
    for (const b of controls) {
      expect(b.className).toContain('wc-btn');
      expect(b.className).not.toMatch(/text-white|bg-white/);
    }
    expect(titlebar.querySelector('button[aria-label="Close"]').dataset.variant).toBe('danger');
  });
});

describe('taskbar theme popover', () => {
  it('switches preset, accent and corners live and persists them', () => {
    expect(q('[data-theme-popover]')).toBeNull();
    openPicker();

    click('[data-theme-popover] [data-preset="warmPaper"]');
    expect(cssVar('background')).toBe(PRESETS.warmPaper.colors.background);
    expect(q('[data-preset="warmPaper"]').getAttribute('aria-pressed')).toBe('true');

    click('[data-theme-popover] [data-accent="violet"]');
    expect(cssVar('accent')).toBe('#7c3aed');
    expect(cssVar('accent-text')).toBe('#ffffff');

    fireEvent.change(q('[aria-label="Custom accent color"]'), { target: { value: '#aaff00' } });
    expect(cssVar('accent')).toBe('#aaff00');
    expect(cssVar('accent-text')).toBe('#0b1220');

    click('[data-theme-popover] [data-radius="4"]');
    expect(cssVar('radius')).toBe('4px');

    const saved = read('theme', null);
    expect(saved.preset).toBe('warmPaper');
    expect(saved.accentOverride).toBe('#aaff00');
    expect(saved.radius).toBe(4);

    cleanup();
    mount();
    expect(cssVar('accent')).toBe('#aaff00');
    expect(cssVar('radius')).toBe('4px');
  });

  it('closes on Escape and on an outside click', () => {
    openPicker();
    act(() => { fireEvent.keyDown(document.activeElement, { key: 'Escape' }); });
    expect(q('[data-theme-popover]')).toBeNull();

    openPicker();
    click('[data-theme-backdrop]');
    expect(q('[data-theme-popover]')).toBeNull();
  });
});
