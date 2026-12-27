// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';

import App from './App.jsx';
import { ThemeProvider } from './ThemeContext.jsx';
import { SettingsProvider } from './hooks/useSettings.jsx';
import { store, dispatch, actions } from './kernel/index.js';
import { reducer, initialState } from './kernel/reducer.js';
import { APPS } from './config/apps.js';
import { SN } from './utils/constants.js';
import { fitActions, flattenActions, isPrimaryAction } from './components/headerActions.js';
import { AppHeader } from './components/AppHeader.jsx';

/**
 * An app's header and its window's title bar are one row. jsdom lays nothing
 * out, so widths here are stubbed; real overlaps were checked in a browser.
 */

/** Apps that draw no header: their window keeps a bar of its own. */
const HEADERLESS = ['settings', 'tileconfig'];

let container;

function desktop() {
  localStorage.clear();
  store.replaceState(reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 })));
  ({ container } = render(
    <SettingsProvider><ThemeProvider><App /></ThemeProvider></SettingsProvider>,
  ));
  run(actions.closeLauncher());
}

afterEach(cleanup);

function run(action) { act(() => { dispatch(action); }); }
const win = () => store.getState().windows[0];
const el = () => container.querySelector('[data-window]');
const bar = () => el().querySelector('[data-titlebar]');
const header = () => el().querySelector('[data-app-header]');
const content = () => el().querySelector('[data-window-body]').parentElement;
const open = (id, floating = true) => {
  run(actions.openWindow(APPS.find((a) => a.id === id), {}));
  if (floating) run(actions.toggleFloating(win().id));
};

describe('every app, floating, has exactly one top row', () => {
  beforeEach(desktop);

  for (const { id } of APPS) {
    it(id, () => {
      open(id);
      const headers = el().querySelectorAll('[data-app-header]');
      if (HEADERLESS.includes(id)) {
        expect(headers).toHaveLength(0);
        expect(content().className).toContain('pt-10');
        expect(bar().className).toContain('border-b');
        expect(bar().querySelector('[data-window-title]').textContent).toBe(win().t);
        return;
      }
      expect(headers).toHaveLength(1);
      expect(headers[0].dataset.windowBar).toBe('floating');
      // The header is the bar: nothing above it, and the bar draws nothing over it.
      expect(content().className).not.toContain('pt-10');
      expect(bar().className).toContain('pointer-events-none');
      expect(bar().className).not.toContain('border-b');
      expect(bar().querySelector('[data-window-title]')).toBeNull();
      // Icon and controls stay; the header holds the middle free for the latter.
      expect(bar().querySelector('[data-window-icon]')).toBeTruthy();
      expect(bar().querySelector('.wc-group [data-drag-handle]')).toBeTruthy();
      expect(headers[0].querySelector(':scope > [data-cluster-room]')).toBeTruthy();
    });
  }
});

describe('the combined bar', () => {
  beforeEach(desktop);

  it('is shared by a tiled window too, where the controls float over the header', () => {
    open('disk', false);
    expect(header().dataset.windowBar).toBe('tiled');
    expect(header().querySelector('[data-cluster-room]')).toBeTruthy();
  });

  it('follows the window from tiled to floating and back', () => {
    open('disk', false);
    run(actions.toggleFloating(win().id));
    expect(header().dataset.windowBar).toBe('floating');
    run(actions.toggleFloating(win().id));
    expect(header().dataset.windowBar).toBe('tiled');
  });

  it('keeps an app’s own stacking under the window controls', () => {
    open('disk');
    expect(el().querySelector('[data-window-body]').classList.contains('isolate')).toBe(true);
  });

  it('maximises on a double-click of its empty space or title, not of an action', () => {
    open('disk');
    act(() => { fireEvent.doubleClick(header().querySelector('[data-header-actions] button')); });
    expect(win().sn).not.toBe(SN.FULL);
    act(() => { fireEvent.doubleClick(header().querySelector('h2')); });
    expect(win().sn).toBe(SN.FULL);
    act(() => { fireEvent.doubleClick(header()); });
    expect(win().sn).not.toBe(SN.FULL);
  });

  it('opens the window menu on a right-click', () => {
    open('disk');
    act(() => { fireEvent.contextMenu(header(), { clientX: 100, clientY: 100 }); });
    expect(document.querySelector('[data-menu-item]')).toBeTruthy();
  });

  it('does neither while tiled, when there is no title bar to speak for', () => {
    open('disk', false);
    act(() => { fireEvent.doubleClick(header()); });
    act(() => { fireEvent.contextMenu(header(), { clientX: 100, clientY: 100 }); });
    expect(win().sn).not.toBe(SN.FULL);
    expect(document.querySelector('[data-menu-item]')).toBeNull();
  });

  // The CSS counts the buttons beside the handle; adding one must update it.
  it('keeps as much room as the cluster has buttons', () => {
    const css = readFileSync('src/index.css', 'utf8');
    const counted = (name) => Number(css.match(
      new RegExp(`--wc-room-${name}: calc\\(var\\(--wc-grab-w\\) \\+ (\\d+) \\* 26px`),
    )[1]);
    const others = () => el().querySelectorAll('.wc-group > button:not(.wc-grab)').length;
    open('disk', false);
    expect(counted('tiled')).toBe(others());
    run(actions.toggleFloating(win().id));
    expect(counted('floating')).toBe(others());
  });
});

describe('outside a window', () => {
  it('is an ordinary header, with no room kept for controls', () => {
    ({ container } = render(<AppHeader title="Notes" subtitle="3 notes" actions={<button type="button">Add</button>} />));
    const h = container.querySelector('[data-app-header]');
    expect(h.dataset.windowBar).toBeUndefined();
    expect(h.querySelector('[data-cluster-room]')).toBeNull();
    expect(h.querySelector('h2').textContent).toBe('Notes');
    expect(h.querySelector('[data-header-actions] button').textContent).toBe('Add');
    expect(h.querySelector('[data-header-more]')).toBeNull();
  });
});

describe('which actions go into the menu', () => {
  const fit = (widths, available, primary = []) => fitActions(widths, widths.map((_, i) => primary.includes(i)), available, 6, 24);

  it('none, when they all fit', () => {
    expect(fit([40, 40], 86)).toEqual([]);
  });

  it('the ones from the end, leaving room for the menu button', () => {
    expect(fit([40, 40, 40], 115)).toEqual([1, 2]);
  });

  it('secondary ones before a primary one, wherever it is', () => {
    expect(fit([80, 80, 40], 100, [2])).toEqual([0, 1]);
  });

  it('all of them, when even the first is too wide', () => {
    expect(fit([60], 27)).toEqual([0]);
  });

  it('does not let a small action jump past a wide one', () => {
    expect(fit([40, 200, 20], 130)).toEqual([1, 2]);
  });

  it('reads actions out of fragments, and knows which lead', () => {
    const items = flattenActions(
      <>
        <button type="button">a</button>
        {false}
        <><button type="button" data-primary>b</button></>
        <span variant="accent">c</span>
      </>,
    );
    expect(items.map((i) => i.node.props.children)).toEqual(['a', 'b', 'c']);
    expect(new Set(items.map((i) => i.key)).size).toBe(3);
    expect(items.map((i) => isPrimaryAction(i.node))).toEqual([false, true, true]);
  });
});

describe('the overflow menu', () => {
  /** Every action is 60px wide; outside a window 220 - 120 is left for them. */
  const stubs = {
    offsetWidth() { return this.hasAttribute('data-header-item') ? 60 : 0; },
    clientWidth() {
      return this.hasAttribute('data-app-header') ? 220 : 0;
    },
  };
  let pressed;

  beforeEach(() => {
    for (const [name, get] of Object.entries(stubs)) {
      Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get });
    }
    pressed = [];
    const button = (name, extra) => (
      <button type="button" onClick={() => pressed.push(name)} {...extra}>{name}</button>
    );
    ({ container } = render(
      <AppHeader title="Test" actions={<>{button('One')}{button('Two')}{button('Main', { 'data-primary': true })}</>} />,
    ));
  });

  afterEach(() => {
    delete HTMLElement.prototype.offsetWidth;
    delete HTMLElement.prototype.clientWidth;
  });

  const inStrip = () => [...container.querySelectorAll('[data-header-strip] > [data-header-item]:not([data-overflowed])')]
    .map((i) => i.textContent);
  const more = () => container.querySelector('[data-header-more]');
  const menu = () => container.querySelector('[data-header-menu]');
  const press = (target) => act(() => { fireEvent.click(target); });

  it('takes what does not fit, keeping the primary action in the bar', () => {
    expect(inStrip()).toEqual(['Main']);
    expect(menu()).toBeNull();
    press(more());
    expect(more().getAttribute('aria-expanded')).toBe('true');
    expect([...menu().querySelectorAll('button')].map((b) => b.textContent)).toEqual(['One', 'Two']);
    press(menu().querySelector('button'));
    expect(pressed).toEqual(['One']);
  });

  it('closes on Escape, handing focus back, and on a press elsewhere', () => {
    press(more());
    act(() => { fireEvent.keyDown(menu().querySelector('button'), { key: 'Escape' }); });
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(more());
    press(more());
    act(() => { fireEvent.pointerDown(document.body); });
    expect(menu()).toBeNull();
  });
});
