// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';

import App from '../../App.jsx';
import { ThemeProvider } from '../../ThemeContext.jsx';
import { SettingsProvider } from '../../hooks/useSettings.jsx';
import { store, dispatch, actions } from '../../kernel/index.js';
import { reducer, initialState } from '../../kernel/reducer.js';
import { APPS } from '../../config/apps.js';
import { addLayout, getLayouts, removeLayout } from '../layouts/savedLayouts.js';
import { sampleDesktop } from '../snapshots/sample.js';
import { read } from '../../services/persistence.js';
import { HOLD_MS, HINT_MS } from './placeDrag.js';
import { TB } from '../../utils/constants.js';

const app = (id) => APPS.find((a) => a.id === id);
const run = (action) => act(() => { dispatch(action); });
const pass = (ms) => act(() => { vi.advanceTimersByTime(ms); });
const $ = (selector) => document.querySelector(selector);
const state = () => store.getState();
const windowsOf = (appId) => state().windows.filter((w) => w.appId === appId);
const tile = (id) => $(`[data-launcher-grid] [data-tile="${id}"]`);
const placing = () => document.documentElement.dataset.placing;

/** jsdom has no PointerEvent, so mouse events stand in for pointer ones. */
function pointer(target, type, point, more = {}) {
  const { pointerType, ...init } = more;
  const event = new MouseEvent(type, {
    bubbles: true, cancelable: true, button: 0,
    buttons: type === 'pointerup' ? 0 : 1,
    clientX: point.x, clientY: point.y, ...init,
  });
  if (pointerType) Object.defineProperty(event, 'pointerType', { value: pointerType });
  act(() => { fireEvent(target, event); });
}
const key = (name, init = {}, target = window) => act(() => {
  fireEvent.keyDown(target, { key: name, ...init });
});

const FROM = { x: 40, y: 140 };
const press = (id, more) => pointer(tile(id), 'pointerdown', FROM, more);
const move = (point, more) => pointer(window, 'pointermove', point, more);
/** A release, and the click a browser sends after it. */
const release = (id, point, more) => {
  const el = tile(id);
  pointer(window, 'pointerup', point, more);
  if (el) act(() => { fireEvent.click(el, { detail: 1 }); });
};
const hold = (id, more) => { press(id, more); pass(HOLD_MS); };

/** A point a tenth in from one side of a window. */
const near = (w, side) => {
  const { x, y, w: width, h } = w.b;
  return {
    left: { x: x + width * 0.1, y: y + h / 2 },
    right: { x: x + width * 0.9, y: y + h / 2 },
    top: { x: x + width / 2, y: y + h * 0.1 },
    bottom: { x: x + width / 2, y: y + h * 0.9 },
    center: { x: x + width / 2, y: y + h / 2 },
  }[side];
};

function desktop(...open) {
  render(<SettingsProvider><ThemeProvider><App /></ThemeProvider></SettingsProvider>);
  for (const id of open) run(actions.openWindow(app(id), {}));
  if (open.length) run(actions.openLauncher());
  pass(50);
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  for (const entry of [...getLayouts()]) removeLayout(entry.id);
  store.replaceState(reducer(initialState, actions.setEnv({ viewport: { w: 1024, h: 768 }, gap: 8 })));
});

afterEach(() => {
  // Ends any gesture a test left open.
  pointer(window, 'pointerdown', { x: 0, y: 0 });
  cleanup();
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  delete document.documentElement.dataset.placing;
});

describe('press and hold', () => {
  it('leaves a click to open the app', () => {
    desktop();
    press('notes');
    pass(HINT_MS - 20);
    expect($('[data-place-hint]')).toBeNull();
    release('notes', FROM);
    expect(windowsOf('notes')).toHaveLength(1);
    expect(placing()).toBeUndefined();
  });

  it('shows the hold filling, then lifts the tile and sets the start screen aside', () => {
    desktop('terminal');
    press('notes');
    pass(HINT_MS);
    expect($('[data-place-hint]')).toBeTruthy();
    expect(placing()).toBeUndefined();
    pass(HOLD_MS - HINT_MS);
    expect($('[data-place-hint]')).toBeNull();
    expect(placing()).toBe('on');
    expect(tile('notes').hasAttribute('data-lifted')).toBe(true);
    expect($('[data-place-ghost]').textContent).toContain('Notes');
    // Still the start screen underneath, as far as the desktop knows.
    expect(state().launcherOpen).toBe(true);
    expect(windowsOf('notes')).toHaveLength(0);
  });

  it('previews the slot and places the app where it is let go', () => {
    desktop('terminal');
    const terminal = windowsOf('terminal')[0];
    hold('notes');
    const to = near(terminal, 'left');
    move(to);
    expect($('[data-drop-slot]').textContent).toContain('Notes');
    expect($('[data-place-caption]').textContent).toBe('Left of Terminal');
    release('notes', to);

    expect(state().launcherOpen).toBe(false);
    expect(windowsOf('notes')).toHaveLength(1);
    expect(windowsOf('notes')[0].b.x).toBeLessThan(windowsOf('terminal')[0].b.x);
    expect(state().activeId).toBe(windowsOf('notes')[0].id);
    expect($('[data-place-overlay]')).toBeNull();
    expect(placing()).toBe('dropped');
    pass(1000);
    expect(placing()).toBeUndefined();
  });

  it('takes an empty desktop', () => {
    desktop();
    hold('notes');
    move({ x: 500, y: 400 });
    release('notes', { x: 500, y: 400 });
    expect(windowsOf('notes')).toHaveLength(1);
    expect(state().launcherOpen).toBe(false);
  });

  it('moves a one-window app already open on another workspace', () => {
    desktop('settings');
    const { id } = windowsOf('settings')[0];
    run(actions.switchWorkspace(2));
    run(actions.openWindow(app('terminal'), {}));
    run(actions.openLauncher());
    pass(50);
    hold('settings');
    const to = near(windowsOf('terminal')[0], 'right');
    move(to);
    expect($('[data-place-caption]').textContent).toBe('From workspace 1: Right of Terminal');
    release('settings', to);
    expect(windowsOf('settings')).toEqual([expect.objectContaining({ id, ws: 2 })]);
  });

  it.each([
    ['let go without moving', () => release('notes', FROM)],
    ['let go on the taskbar', () => { move({ x: 300, y: TB - 5 }); release('notes', { x: 300, y: TB - 5 }); }],
    ['Escape', () => { move({ x: 500, y: 400 }); key('Escape'); release('notes', { x: 500, y: 400 }); }],
    ['a release that was never heard', () => { move({ x: 500, y: 400 }); move({ x: 510, y: 400 }, { buttons: 0 }); }],
    ['the window losing focus', () => { move({ x: 500, y: 400 }); act(() => { fireEvent.blur(window); }); }],
    ['the pointer being taken away', () => { move({ x: 500, y: 400 }); pointer(window, 'pointercancel', { x: 500, y: 400 }); }],
  ])('returns to the start screen: %s', (_, end) => {
    desktop('terminal');
    hold('notes');
    end();
    expect(windowsOf('notes')).toHaveLength(0);
    expect(state().launcherOpen).toBe(true);
    expect($('[data-place-overlay]')).toBeNull();
    expect($('[data-drop-slot]')).toBeNull();
    expect(document.documentElement.dataset.cursorLock).toBeUndefined();
    expect(tile('notes').hasAttribute('data-lifted')).toBe(false);
    pass(1000);
    expect(placing()).toBeUndefined();
    // And the tiles answer as before.
    press('notes');
    release('notes', FROM);
    expect(windowsOf('notes')).toHaveLength(1);
  });

  it.each([{ ctrlKey: true }, { metaKey: true }])('leaves a click with %o to open behind the start screen', (mods) => {
    desktop();
    press('notes', mods);
    pass(HOLD_MS);
    expect(placing()).toBeUndefined();
    pointer(window, 'pointerup', FROM, mods);
    act(() => { fireEvent.click(tile('notes'), { detail: 1, ...mods }); });
    expect(windowsOf('notes')).toHaveLength(1);
    expect(state().launcherOpen).toBe(true);
  });
});

describe('holding and reordering are one or the other', () => {
  const order = () => read('tileBoard');
  const layoutId = () => `layout:${getLayouts()[0].id}`;

  /** Where the other tiles are, since jsdom lays nothing out. */
  function spread(dragged, over) {
    const rect = (left) => () => ({
      left, top: 100, width: 100, height: 100, right: left + 100, bottom: 200, x: left, y: 100,
    });
    tile(dragged).getBoundingClientRect = rect(0);
    tile(over).getBoundingClientRect = rect(400);
  }

  it.each([['an app tile', () => 'notes'], ['a layout tile', layoutId]])(
    'reorders %s moved before the hold is up, and never lifts it',
    (_, which) => {
      addLayout('Pair', sampleDesktop());
      desktop();
      const id = which();
      const before = order();
      spread(id, 'terminal');
      press(id);
      pass(HINT_MS + 50);
      move({ x: 470, y: 150 });
      expect($('[data-place-hint]')).toBeNull();
      expect($(`[data-drag-ghost="${id}"]`)).toBeTruthy();
      pass(HOLD_MS);
      expect(placing()).toBeUndefined();
      expect($('[data-place-overlay]')).toBeNull();
      release(id, { x: 470, y: 150 });
      // It now sits beside the tile it was let go on.
      expect(order()).not.toEqual(before);
      expect(Math.abs(order().indexOf(id) - order().indexOf('terminal'))).toBe(1);
      expect(state().windows).toHaveLength(0);
    },
  );

  it.each([['an app tile', () => 'notes'], ['a layout tile', layoutId]])(
    'places %s held until it lifts, and never reorders',
    (_, which) => {
      addLayout('Pair', sampleDesktop());
      desktop('terminal');
      const id = which();
      const before = order();
      spread(id, 'terminal');
      hold(id);
      expect(tile(id).hasAttribute('data-lifted')).toBe(true);
      move({ x: 470, y: 150 });
      move({ x: 480, y: 160 });
      expect($('[data-drag-ghost]')).toBeNull();
      expect($('[data-place-ghost]')).toBeTruthy();
      release(id, { x: 480, y: 160 });
      expect(order()).toEqual(before);
      expect(state().launcherOpen).toBe(false);
    },
  );
});

describe('a layout tile', () => {
  it('goes in as a snapshot tile where it is let go', () => {
    const { entry } = addLayout('Pair', sampleDesktop());
    desktop('terminal');
    hold(`layout:${entry.id}`);
    const to = near(windowsOf('terminal')[0], 'right');
    move(to);
    expect($('[data-place-caption]').textContent).toBe('Right of Terminal');
    release(`layout:${entry.id}`, to);

    const [snapshot] = windowsOf('snapshot');
    expect(snapshot).toMatchObject({ t: 'Pair', ws: 1, origin: entry.id });
    expect(snapshot.b.x).toBeGreaterThan(windowsOf('terminal')[0].b.x);
    // Its own windows are inside it.
    expect(state().windows.filter((w) => w.ws === snapshot.room)).toHaveLength(3);
    expect(state().launcherOpen).toBe(false);
  });

  it('still opens on a click', () => {
    const { entry } = addLayout('Pair', sampleDesktop());
    desktop();
    press(`layout:${entry.id}`);
    release(`layout:${entry.id}`, FROM);
    expect(windowsOf('email')).toHaveLength(1);
    expect(windowsOf('snapshot')).toHaveLength(0);
  });
});

describe('a finger held on a tile', () => {
  const finger = { pointerType: 'touch' };

  it('gets the menu, which stays when it lifts', () => {
    desktop('terminal');
    hold('notes', finger);
    expect($('[role="menu"]').textContent).toContain('Place in layout');
    expect(placing()).toBeUndefined();
    release('notes', FROM, finger);
    expect($('[role="menu"]')).toBeTruthy();
    expect(windowsOf('notes')).toHaveLength(0);
    expect(tile('notes').hasAttribute('data-lifted')).toBe(false);
  });

  it('places the tile when it moves on, and the menu goes', () => {
    desktop('terminal');
    hold('notes', finger);
    const to = near(windowsOf('terminal')[0], 'bottom');
    move(to, finger);
    expect($('[role="menu"]')).toBeNull();
    expect(placing()).toBe('on');
    release('notes', to, finger);
    expect(windowsOf('notes')[0].b.y).toBeGreaterThan(windowsOf('terminal')[0].b.y);
  });

  it('takes the browser’s own long press as the hold', () => {
    desktop('terminal');
    press('notes', finger);
    pass(HINT_MS);
    act(() => { fireEvent.contextMenu(tile('notes'), { clientX: FROM.x, clientY: FROM.y }); });
    expect(tile('notes').hasAttribute('data-lifted')).toBe(true);
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(1);
    release('notes', FROM, finger);
  });

  it('pans, not lifts, if it moves first', () => {
    desktop();
    press('notes', finger);
    move({ x: FROM.x + 40, y: FROM.y }, finger);
    pass(HOLD_MS);
    expect(tile('notes').hasAttribute('data-lifted')).toBe(false);
    expect($('[role="menu"]')).toBeNull();
  });
});

describe('Place in layout', () => {
  const chooseFromMenu = (id) => {
    act(() => { fireEvent.contextMenu(tile(id), { clientX: 50, clientY: 150 }); });
    const item = [...document.querySelectorAll('[data-menu-item]')]
      .find((el) => el.textContent.includes('Place in layout'));
    act(() => { fireEvent.click(item); });
    pass(20);
  };

  it('places with the arrows and Enter', () => {
    desktop('terminal');
    chooseFromMenu('notes');
    expect(placing()).toBe('on');
    expect($('[data-place-bar]').getAttribute('aria-label')).toBe('Place Notes in the layout');
    expect(document.activeElement).toBe($('[data-place-bar]'));
    key('ArrowUp');
    expect($('[data-place-choice]').textContent).toBe('Above Terminal');
    key(' ');
    expect($('[data-place-choice]').textContent).toBe('Stack on Terminal');
    key('ArrowLeft');
    key('Enter');
    expect(windowsOf('notes')[0].b.x).toBeLessThan(windowsOf('terminal')[0].b.x);
    expect(state().launcherOpen).toBe(false);
  });

  it('places with a pointer, on a click', () => {
    desktop('terminal');
    chooseFromMenu('notes');
    const to = near(windowsOf('terminal')[0], 'right');
    const scrim = $('[data-place-scrim]');
    pointer(window, 'pointermove', to, { buttons: 0 });
    expect($('[data-place-choice]').textContent).toBe('Right of Terminal');
    pointer(scrim, 'pointerdown', to);
    pointer(scrim, 'pointerup', to);
    expect(windowsOf('notes')[0].b.x).toBeGreaterThan(windowsOf('terminal')[0].b.x);
  });

  it.each([
    ['Escape', () => key('Escape')],
    ['its Cancel button', () => act(() => {
      fireEvent.click([...document.querySelectorAll('[data-place-bar] button')].at(-1));
    })],
  ])('is given up with %s', (_, end) => {
    desktop('terminal');
    chooseFromMenu('notes');
    end();
    expect($('[data-place-bar]')).toBeNull();
    expect(windowsOf('notes')).toHaveLength(0);
    expect(state().launcherOpen).toBe(true);
  });

  it('keeps other keys from the start screen behind it', () => {
    desktop('terminal');
    chooseFromMenu('notes');
    key('t', {}, $('[data-place-bar]'));
    expect($('[aria-label="Filter apps"]').value).toBe('');
    expect($('[data-place-bar]')).toBeTruthy();
  });

  it('is on Shift+Enter for the chosen tile', () => {
    desktop('terminal');
    const grid = $('[data-launcher-grid]');
    key('n', {}, grid);
    key('o', {}, grid);
    key('t', {}, grid);
    key('e', {}, grid);
    key('Enter', { shiftKey: true }, grid);
    expect($('[data-place-bar]').getAttribute('aria-label')).toMatch(/Place Notes/);
    expect(windowsOf('notes')).toHaveLength(0);
  });

  it('works for a layout tile too', () => {
    const { entry } = addLayout('Pair', sampleDesktop());
    desktop('terminal');
    chooseFromMenu(`layout:${entry.id}`);
    key('Enter');
    expect(windowsOf('snapshot')).toHaveLength(1);
  });
});
