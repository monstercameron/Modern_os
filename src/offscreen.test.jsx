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

/*
 * A floating window may hang off the screen. "Center on screen" is the way
 * back: from its title bar, from its taskbar button, or from the keyboard.
 * Real drags are checked in a browser; jsdom has no layout.
 */

beforeEach(() => {
  localStorage.clear();
  store.replaceState(reducer(initialState, actions.setEnv({ viewport: { w: 1024, h: 768 }, gap: 8 })));
  render(<SettingsProvider><ThemeProvider><App /></ThemeProvider></SettingsProvider>);
  run(actions.closeLauncher());
  run(actions.openWindow(APPS.find((a) => a.id === 'notes'), {}));
});

afterEach(cleanup);

function run(action) { act(() => { dispatch(action); }); }
const win = () => store.getState().windows[0];
const wait = () => act(() => new Promise((resolve) => setTimeout(resolve, 60)));
const hang = () => {
  run(actions.toggleFloating(win().id));
  run(actions.setWindowBounds(win().id, { x: 980, y: 720, w: 600, h: 400 }));
};
const HUNG = { x: 980, y: 720, w: 600, h: 400 };
const CENTRED = { x: 212, y: 204, w: 600, h: 400 };

const entry = () => [...document.querySelectorAll('[data-menu-item]')]
  .find((el) => el.textContent.includes('Center on screen'));
async function rightClick(selector) {
  act(() => { fireEvent.contextMenu(document.querySelector(selector), { clientX: 100, clientY: 20 }); });
  await wait();
}

describe('Center on screen', () => {
  for (const [where, selector] of [['title bar', '[data-titlebar]'], ['taskbar button', '[data-taskbar-window]']]) {
    it(`is in the right-click menu of the ${where}`, async () => {
      hang();
      expect(win().b).toEqual(HUNG);
      await rightClick(selector);
      act(() => { fireEvent.click(entry()); });
      expect(win().b).toEqual(CENTRED);
    });
  }

  it('unhides a hidden window from its taskbar button', async () => {
    hang();
    run(actions.minimizeWindow(win().id));
    await rightClick('[data-taskbar-window]');
    act(() => { fireEvent.click(entry()); });
    expect(win().m).toBe(false);
    expect(win().b).toEqual(CENTRED);
    expect(store.getState().launcherOpen).toBe(false);
  });

  it('is not offered for a tiled or a maximized window', async () => {
    await rightClick('[data-taskbar-window]');
    expect(document.querySelector('[data-menu-item]')).toBeTruthy();
    expect(entry()).toBeUndefined();
    act(() => { fireEvent.keyDown(window, { key: 'Escape' }); });

    hang();
    run(actions.maximizeWindow(win().id));
    await rightClick('[data-taskbar-window]');
    expect(entry()).toBeUndefined();
  });

  it('has a chord, Ctrl+Shift+Alt+C', () => {
    hang();
    act(() => {
      fireEvent.keyDown(window, { key: 'C', code: 'KeyC', ctrlKey: true, shiftKey: true, altKey: true });
    });
    expect(win().b).toEqual(CENTRED);
  });
});
