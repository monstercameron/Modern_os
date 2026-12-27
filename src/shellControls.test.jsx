// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';

import App from './App.jsx';
import { ThemeProvider } from './ThemeContext.jsx';
import { SettingsProvider } from './hooks/useSettings.jsx';
import { store, dispatch, actions } from './kernel/index.js';
import { reducer, initialState } from './kernel/reducer.js';
import { APPS } from './config/apps.js';
import { resetExampleData } from './features/apps/exampleData.js';
import { clearIntents } from './features/apps/intents.js';
import { getPlayback } from './features/apps/playback.js';

/**
 * No dead controls outside the apps either: the buttons on tile faces and every
 * entry of every right-click menu. (Inside the apps: features/apps/controls.test.jsx.)
 */

const app = (id) => APPS.find((a) => a.id === id);
const wait = (ms = 30) => act(() => new Promise((r) => { setTimeout(r, ms); }));
const run = (action) => act(() => { dispatch(action); });
const textOf = (el) => (el.getAttribute('aria-label') || el.textContent).replace(/\s+/g, ' ').trim();

function desktop() {
  cleanup();
  localStorage.clear();
  resetExampleData();
  clearIntents();
  store.replaceState(reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 })));
  return render(
    <SettingsProvider><ThemeProvider><App /></ThemeProvider></SettingsProvider>,
  ).container;
}

/** What a button or menu entry could be expected to change. */
const effects = () => JSON.stringify([
  store.getState(),
  getPlayback(),
  Array.from({ length: localStorage.length }, (_, i) => localStorage.getItem(localStorage.key(i))),
  [...document.querySelectorAll('[role="dialog"]')].map((d) => d.textContent),
]);

afterEach(cleanup);

describe('every button on a tile face does something', () => {
  const faceButtons = (tile) =>
    [...tile.querySelectorAll('button[data-tile-control]')].filter((el) => !textOf(el).startsWith('Tile menu'));

  async function hovered(id) {
    const container = desktop();
    run(actions.setTileSize(id, 'col-span-2 row-span-2'));
    const tile = container.querySelector(`[data-tile="${id}"]`);
    act(() => {
      const e = new MouseEvent('pointerenter', { bubbles: true });
      Object.defineProperty(e, 'pointerType', { value: 'mouse' });
      tile.dispatchEvent(e);
    });
    await wait();
    return tile;
  }

  /** "Open Notes" and "Open Mail" are one button; checking it once is enough. */
  const checked = new Set();

  for (const { id, title } of APPS) {
    it(id, async () => {
      const count = faceButtons(await hovered(id)).length;
      const dead = [];
      for (let i = 0; i < count; i += 1) {
        const tile = await hovered(id);
        const button = faceButtons(tile)[i];
        if (!button || button.disabled) continue;
        const name = textOf(button);
        const kind = name.replace(title, '*');
        if (kind.startsWith('Open *') && checked.has(kind)) continue;
        checked.add(kind);
        // The face's own words too, but not the flourish every press leaves behind.
        const face = () => [...tile.querySelectorAll('[data-tile-face] *')]
          .map((el) => `${el.getAttribute('aria-label') ?? ''}${el.childElementCount ? '' : el.textContent}`)
          .join('|');
        const before = effects() + face();
        act(() => { fireEvent.click(button); });
        await wait();
        if (effects() + face() === before) dead.push(name);
      }
      expect(dead, `${id} tile: buttons that did nothing`).toEqual([]);
    }, 60000);
  }
});

describe('every right-click menu entry does something', () => {
  /** Reloading is real, and jsdom cannot do it. */
  const REAL_BROWSER_ONLY = ['Refresh'];

  const twoWindows = () => {
    run(actions.closeLauncher());
    run(actions.openWindow(app('notes'), {}));
    run(actions.openWindow(app('terminal'), {}));
  };
  const menus = {
    desktop: () => '[data-launcher-grid]',
    taskbar: () => { twoWindows(); return '[data-taskbar]'; },
    'taskbar button': () => { twoWindows(); return '[data-taskbar-window]'; },
    'window title bar': () => {
      twoWindows();
      const { id } = store.getState().windows[1];
      run(actions.toggleFloating(id));
      // Off centre, or "Center on screen" would rightly have nothing to do.
      run(actions.moveWindowTo(id, 300, 200));
      return '[data-titlebar]';
    },
    tile: () => { run(actions.setBadge('email', 2)); return '[data-tile="email"]'; },
    'tile of an open app': () => {
      twoWindows();
      run(actions.openLauncher());
      return '[data-tile="notes"]';
    },
  };

  const entries = () => [...document.querySelectorAll('[data-menu-item]')];
  const label = (el) => textOf(el);

  /** Open the menu and walk down `path`, returning the last entry unclicked. */
  async function reach(setUp, path) {
    const container = desktop();
    const target = container.querySelector(setUp());
    act(() => { fireEvent.contextMenu(target, { clientX: 100, clientY: 100 }); });
    await wait();
    for (const name of path.slice(0, -1)) {
      act(() => { fireEvent.click(entries().find((el) => label(el) === name)); });
      await wait();
    }
    return entries().find((el) => label(el) === path.at(-1));
  }

  for (const [where, setUp] of Object.entries(menus)) {
    it(where, async () => {
      await reach(setUp, ['nothing']);
      const queue = entries().map((el) => [label(el)]);
      expect(queue.length, `no ${where} menu opened`).toBeGreaterThan(0);
      const dead = [];
      for (const path of queue) {
        if (REAL_BROWSER_ONLY.some((n) => path.at(-1).includes(n))) continue;
        const entry = await reach(setUp, path);
        if (!entry || entry.disabled || entry.getAttribute('aria-disabled') === 'true'
          || entry.getAttribute('aria-checked') === 'true') continue;
        const listed = new Set(entries().map(label));
        const before = effects();
        act(() => { fireEvent.click(entry); });
        await wait(60);
        // An entry that opened a submenu is judged by what is inside it.
        const opened = entries().map(label).filter((n) => !listed.has(n));
        if (opened.length) queue.push(...opened.map((n) => [...path, n]));
        else if (effects() === before) dead.push(path.join(' > '));
      }
      expect(dead, `${where} menu: entries that did nothing`).toEqual([]);
    }, 120000);
  }
});
