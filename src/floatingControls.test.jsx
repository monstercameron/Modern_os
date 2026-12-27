// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';

import App from './App.jsx';
import { ThemeProvider } from './ThemeContext.jsx';
import { SettingsProvider } from './hooks/useSettings.jsx';
import { store, dispatch, actions } from './kernel/index.js';
import { reducer, initialState } from './kernel/reducer.js';
import { APPS } from './config/apps.js';
import { SN } from './utils/constants.js';

/**
 * A floating window's controls sit in the middle of its title bar and look like
 * a tiled window's. jsdom lays nothing out, so this holds the structure; the
 * positions themselves were checked in a real browser.
 */

let container;

beforeEach(() => {
  localStorage.clear();
  store.replaceState(reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 })));
  ({ container } = render(
    <SettingsProvider><ThemeProvider><App /></ThemeProvider></SettingsProvider>,
  ));
  run(actions.closeLauncher());
  run(actions.openWindow(APPS.find((a) => a.id === 'notes'), {}));
});

afterEach(cleanup);

function run(action) { act(() => { dispatch(action); }); }
const win = () => store.getState().windows[0];
const el = () => container.querySelector('[data-window]');
const float = () => run(actions.toggleFloating(win().id));
const control = (label) => el().querySelector(`.wc-group button[aria-label="${label}"]`);
const press = (label) => act(() => { fireEvent.click(control(label)); });
const placement = () => el().querySelector('.wc-group').className
  .split(' ').filter((c) => ['absolute', 'top-1.5', 'inset-x-0', 'mx-auto', 'w-max'].includes(c));

describe('floating window controls', () => {
  it('sit where a tiled window has its controls', () => {
    const tiled = placement();
    expect(tiled).toEqual(['absolute', 'top-1.5', 'inset-x-0', 'mx-auto', 'w-max']);
    float();
    expect(placement()).toEqual(tiled);
  });

  it('use the tiled size and glyphs, and share the cluster with nothing else', () => {
    const glyph = (label) => control(label).querySelector('svg').outerHTML;
    const tiledMin = glyph('Minimize');
    const tiledClose = glyph('Close');
    float();
    expect(glyph('Minimize')).toBe(tiledMin);
    expect(glyph('Close')).toBe(tiledClose);
    for (const label of ['Return to tiling', 'Minimize', 'Maximize / Snap', 'Close']) {
      expect(control(label).dataset.size, label).toBe('sm');
    }
    // The app icon identifies the window; it is not one of its controls.
    expect(el().querySelector('.wc-group [data-window-icon]')).toBeNull();
    expect(el().querySelector('[data-titlebar] [data-window-icon]')).toBeTruthy();
  });

  it('have a bar of their own above an app with no header, so they never cover it', () => {
    run(actions.closeWindow(win().id));
    run(actions.openWindow(APPS.find((a) => a.id === 'settings'), {}));
    const content = () => el().querySelector('[data-window-body]').parentElement.classList;
    expect(content().contains('pt-10')).toBe(false);
    float();
    expect(content().contains('pt-10')).toBe(true);
    expect(el().querySelector('[data-titlebar]').classList.contains('h-10')).toBe(true);
  });

  it('all still work', () => {
    float();
    press('Maximize / Snap');
    expect(win().sn).toBe(SN.FULL);
    press('Restore / Snap');
    expect(win().sn).not.toBe(SN.FULL);
    press('Minimize');
    expect(win().m).toBe(true);
    run(actions.restoreWindow(win().id));
    press('Return to tiling');
    expect(win().floating).toBe(false);
    float();
    press('Close');
    expect(store.getState().windows).toHaveLength(0);
  });
});
