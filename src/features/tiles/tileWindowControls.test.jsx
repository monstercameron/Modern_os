// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';

import App from '../../App.jsx';
import { ThemeProvider } from '../../ThemeContext.jsx';
import { SettingsProvider } from '../../hooks/useSettings.jsx';
import { store, dispatch, actions } from '../../kernel/index.js';
import { reducer, initialState } from '../../kernel/reducer.js';
import { APPS } from '../../config/apps.js';
import { resolveTileLiveliness } from './tileLiveliness.js';

/** Window controls on the start screen's tiles, and their part of the tile menu. */

let container;

beforeEach(() => {
  store.replaceState(reducer(initialState, actions.setEnv({
    viewport: { w: 1400, h: 900 }, gap: 8,
  })));
  ({ container } = render(
    <SettingsProvider>
      <ThemeProvider>
        <App />
      </ThemeProvider>
    </SettingsProvider>,
  ));
});

afterEach(cleanup);

const run = (action) => act(() => { dispatch(action); });
const tile = (id) => container.querySelector(`[data-tile="${id}"]`);
const windows = () => store.getState().windows;
/** Open `n` windows of an app, then come back to the start screen. */
const open = (id, n = 1) => {
  for (let i = 0; i < n; i += 1) run(actions.openWindow(APPS.find((a) => a.id === id), {}));
  run(actions.openLauncher());
};

/** The bar shows for keyboard focus, which jsdom reports for any focus. */
const reach = (id) => act(() => { tile(id).querySelector('[data-tile-open]').focus(); });
const button = (id, action) => tile(id).querySelector(`[data-window-bar] [data-window-action="${action}"]`);
const buttons = (id) => [...tile(id).querySelectorAll('[data-window-bar] button')].map((b) => b.dataset.windowAction);
const use = (id, action) => act(() => {
  const el = button(id, action);
  fireEvent.pointerDown(el);
  fireEvent.pointerUp(el);
  fireEvent.click(el);
});

const items = () => [...document.querySelectorAll('[role="menu"] [data-menu-item]')];
const item = (text) => items().reverse().find((el) => el.textContent.includes(text));
const pick = (...path) => path.forEach((text) => act(() => { fireEvent.click(item(text)); }));
const rootLabels = () => [...document.querySelector('[role="menu"]').querySelectorAll('[data-menu-item]')]
  .map((el) => el.querySelectorAll('span')[1].textContent);
const rightClick = (id) => act(() => { fireEvent.contextMenu(tile(id), { clientX: 40, clientY: 40 }); });

describe('window controls on a tile', () => {
  it('marks a running app, counting from two', () => {
    expect(tile('terminal').querySelector('[data-window-mark]')).toBeNull();
    open('terminal');
    expect(tile('terminal').querySelector('[data-window-mark]').textContent).toBe('');
    open('terminal');
    expect(tile('terminal').querySelector('[data-window-mark]').textContent).toBe('2');
    expect(tile('terminal').querySelector('[data-tile-open]').getAttribute('aria-description'))
      .toContain('2 open windows');
  });

  it('offers open and open floating when there is no window', () => {
    reach('terminal');
    expect(buttons('terminal')).toEqual(['open', 'openFloating']);
    use('terminal', 'openFloating');
    expect(windows().map((w) => [w.appId, w.floating])).toEqual([['terminal', true]]);
  });

  it('minimizes and closes without leaving the start screen or opening another', () => {
    open('terminal');
    reach('terminal');
    use('terminal', 'minimize');
    expect(windows().map((w) => w.m)).toEqual([true]);
    expect(store.getState().launcherOpen).toBe(true);
    expect(button('terminal', 'minimize').getAttribute('aria-label')).toBe('Restore Terminal');
    use('terminal', 'close');
    expect(windows()).toHaveLength(0);
    expect(store.getState().launcherOpen).toBe(true);
  });

  it('goes to the window it focuses, floats, tiles or maximizes', () => {
    open('terminal');
    for (const [action, check] of [
      ['maximize', (w) => w.sn === 'FULL'],
      ['float', (w) => w.floating && w.sn !== 'FULL'],
      ['float', (w) => !w.floating],
      ['focus', (w) => store.getState().activeId === w.id],
    ]) {
      run(actions.openLauncher());
      reach('terminal');
      use('terminal', action);
      expect(check(windows()[0]), action).toBe(true);
      expect(store.getState().launcherOpen, action).toBe(false);
      expect(windows()).toHaveLength(1);
    }
  });

  it('names the window it will hit and lets another be picked', () => {
    open('terminal', 2);
    const [first, second] = windows().map((w) => w.id);
    reach('terminal');
    expect(button('terminal', 'close').getAttribute('aria-label')).toBe('Close Terminal window 2');
    use('terminal', 'pick');
    expect(button('terminal', 'close').getAttribute('aria-label')).toBe('Close Terminal window 1');
    // Hiding the aimed-at window must not move the aim to the other one.
    use('terminal', 'minimize');
    expect(button('terminal', 'minimize').getAttribute('aria-label')).toBe('Restore Terminal window 1');
    use('terminal', 'close');
    expect(windows().map((w) => w.id)).toEqual([second]);
    expect(first).not.toBe(second);
  });

  it('ignores the second click of a double-click', () => {
    open('terminal', 2);
    reach('terminal');
    act(() => { fireEvent.click(button('terminal', 'close'), { detail: 2 }); });
    expect(windows()).toHaveLength(2);
  });
});

describe('the window part of the tile menu', () => {
  it('adds one entry to the menu', () => {
    rightClick('terminal');
    expect(rootLabels()).toEqual(['Open', 'Open Floating', 'Place in layout…', 'Resize', 'Open on Workspace', 'Configure Tile']);
    open('terminal');
    rightClick('terminal');
    expect(rootLabels()).toEqual(['Open', 'Float Window', 'Place in layout…', 'Resize', 'Window', 'Configure Tile']);
    open('terminal');
    rightClick('terminal');
    expect(rootLabels()).toEqual(['Open', 'Float Window 2', 'Place in layout…', 'Resize', 'Windows (2)', 'Configure Tile']);
  });

  it('offers no second window of a single-window app', () => {
    open('settings');
    rightClick('settings');
    pick('Window');
    expect(item('New Window')).toBeUndefined();
    expect(item('Open on Workspace')).toBeUndefined();
    expect(item('Close All')).toBeUndefined();
  });

  it('snaps, moves and closes the chosen window', () => {
    open('terminal', 2);
    const [first, second] = windows().map((w) => w.id);
    const byId = (id) => windows().find((w) => w.id === id);

    rightClick('terminal');
    pick('Windows (2)', 'Window 1', 'Move to Workspace', 'Workspace 3');
    expect([byId(first).ws, byId(second).ws]).toEqual([3, 1]);
    expect(store.getState().launcherOpen).toBe(true);

    rightClick('terminal');
    pick('Windows (2)', 'Window 1', 'Snap Left');
    expect(byId(first).sn).toBe('LEFT');
    expect(store.getState().workspaces.current).toBe(3);

    run(actions.openLauncher());
    rightClick('terminal');
    pick('Windows (2)', 'Window 2', 'Close');
    expect(windows().map((w) => w.id)).toEqual([first]);
  });

  it('opens new windows, here or elsewhere, and closes them all', () => {
    rightClick('terminal');
    pick('Open on Workspace', 'Workspace 2');
    expect(windows().map((w) => w.ws)).toEqual([2]);

    run(actions.openLauncher());
    rightClick('terminal');
    pick('Window', 'New Window');
    expect(windows()).toHaveLength(2);

    run(actions.openLauncher());
    rightClick('terminal');
    pick('Windows (2)', 'Close All Windows');
    expect(windows()).toHaveLength(0);
  });
});

describe('how much of the bar a tile has room for', () => {
  const at = (span, zoom) => {
    const [cols, rows] = span.split('x');
    return resolveTileLiveliness({
      size: `col-span-${cols} row-span-${rows}`,
      colWidth: Math.round(168 * zoom),
      rowHeight: Math.round(96 * zoom),
      zoom,
    }).windows;
  };

  it('has none zoomed out, fewer when small and all five otherwise', () => {
    expect(at('1x1', 0.5).buttons).toBe(0);
    expect(at('1x1', 0.75).buttons).toBe(4);
    expect(at('1x1', 1).buttonsBesidePicker).toBe(5);
  });

  it('keeps off the title and the controls along the bottom', () => {
    expect(at('1x1', 1).place).toBe('bottom');
    expect(at('1x2', 1).place).toBe('middle');
    expect(at('2x1', 1).place).toBe('top');
  });
});
