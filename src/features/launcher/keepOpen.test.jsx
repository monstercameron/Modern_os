// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';

import App from '../../App.jsx';
import { ThemeProvider } from '../../ThemeContext.jsx';
import { SettingsProvider } from '../../hooks/useSettings.jsx';
import { store, dispatch, actions } from '../../kernel/index.js';
import { reducer, initialState } from '../../kernel/reducer.js';
import { openSnapshot } from '../../kernel/savedLayout.js';
import { getMaxInstances } from '../../config/manifests.js';
import { APPS } from '../../config/apps.js';
import { createKeymap } from '../../services/keymap.js';
import * as layouts from '../layouts/savedLayouts.js';
import { captureLayout } from '../layouts/layoutSnapshot.js';
import { focusWindowElement } from '../../utils/shellFocus.js';
import { describeLaunch } from './keepOpen.js';

/** Ctrl/Cmd+click and Ctrl+Enter open things and leave the start screen up. */

const app = (id) => APPS.find((a) => a.id === id);
const desktop = () => reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 }));
const run = (...list) => act(() => { for (const action of list) dispatch(action); });
const windows = () => store.getState().windows;
const $ = (selector) => document.querySelector(selector);
const tile = (id) => $(`[data-tile="${id}"]`);
const toast = () => $('[data-launch-toast]');
const stillUp = () => store.getState().launcherOpen;

const mount = () => render(
  <SettingsProvider>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </SettingsProvider>,
);

/** A press as a mouse makes it, with whatever modifier. */
const press = (el, keys = { ctrlKey: true }) => act(() => {
  fireEvent.click(el, { detail: 1, ...keys });
});
const key = (el, init) => {
  let allowed;
  act(() => { allowed = fireEvent.keyDown(el, init); });
  return allowed;
};

/** Where each app's window is, whatever the ids are. */
const arrangement = (state) => state.windows.map((w) => ({ app: w.appId, ws: w.ws, b: w.b, z: w.z }));

beforeEach(() => {
  localStorage.clear();
  layouts.reload();
  store.replaceState(desktop());
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the kernel, asked to keep the start screen', () => {
  const openAll = (ids, options) => ids.reduce(
    (state, id) => reducer(state, actions.openWindow(app(id), {}, options)),
    desktop(),
  );

  it('arranges windows as opening them one by one does', () => {
    const ids = ['terminal', 'notes', 'calculator', 'terminal'];
    const kept = openAll(ids, { keepLauncher: true });
    const plain = openAll(ids);
    expect(kept.launcherOpen).toBe(true);
    expect(plain.launcherOpen).toBe(false);
    expect(arrangement(kept)).toEqual(arrangement(plain));
    expect(kept.windows.at(-1).id).toBe(kept.activeId);
  });

  it('leaves an app open on another workspace where it is', () => {
    let state = openAll(['settings']);
    state = reducer(state, actions.switchWorkspace(2));
    const after = reducer(state, actions.openWindow(app('settings'), {}, { keepLauncher: true }));
    expect(after).toBe(state);
    expect(describeLaunch(state, after, app('settings')).detail).toBe('Already open on workspace 1');
  });

  it('restores a hidden single-instance app here, without leaving', () => {
    let state = openAll(['settings', 'notes'], { keepLauncher: true });
    state = reducer(state, actions.minimizeWindow(state.windows[0].id));
    const after = reducer(state, actions.openWindow(app('settings'), {}, { keepLauncher: true }));
    expect(after.launcherOpen).toBe(true);
    expect(after.windows).toHaveLength(2);
    expect(after.windows[0].m).toBe(false);
    expect(after.activeId).toBe(after.windows[0].id);
    expect(describeLaunch(state, after, app('settings')).detail).toBe('Restored behind Start');
  });

  it('says so when an app can have no more windows', () => {
    const limit = getMaxInstances('terminal');
    const state = openAll(Array(limit).fill('terminal'), { keepLauncher: true });
    const after = reducer(state, actions.openWindow(app('terminal'), {}, { keepLauncher: true }));
    expect(after).toBe(state);
    expect(describeLaunch(state, after, app('terminal')))
      .toMatchObject({ ok: false, detail: `Not opened: ${limit} windows is the limit` });
  });

  it('opens a layout bound for another workspace without going there', () => {
    let saved = reducer(desktop(), actions.openWindow(app('terminal')));
    store.replaceState(saved);
    const layout = captureLayout();
    // Something else is on screen, so the layout needs a workspace of its own.
    const state = reducer(desktop(), actions.openWindow(app('notes'), {}, { keepLauncher: true }));
    const result = openSnapshot(state, layout, { apps: APPS, follow: false });
    expect(result.workspace).toBe(2);
    expect(result.state.workspaces.current).toBe(1);
    expect(result.state.launcherOpen).toBe(true);
    expect(result.state.activeId).toBe(state.activeId);
    expect(result.state.windows.map((w) => [w.appId, w.ws]).sort())
      .toEqual([['notes', 1], ['terminal', 2]]);
  });
});

describe('on the start screen', () => {
  it('Ctrl+click opens a tile and stays, telling and marking it', () => {
    mount();
    press(tile('calculator'));
    press(tile('notes'), { metaKey: true });

    expect(windows().map((w) => w.appId)).toEqual(['calculator', 'notes']);
    expect(stillUp()).toBe(true);
    // No tile to flip out of: the window opens out of sight.
    expect(windows()[0].tilePosition).toBeUndefined();
    expect($('[data-launch-status]').getAttribute('role')).toBe('status');
    expect(toast().textContent).toBe('Notes Opened behind Start');
    expect(tile('notes').querySelector('[data-launch-mark]')).not.toBeNull();
  });

  it('takes the toast and the tick away again', () => {
    vi.useFakeTimers();
    mount();
    press(tile('calculator'));
    expect(toast()).not.toBeNull();
    act(() => { vi.advanceTimersByTime(5000); });
    expect(tile('calculator').querySelector('[data-launch-mark]')).toBeNull();
    // Still there for a screen reader to watch.
    expect($('[data-launch-status]')).not.toBeNull();
  });

  it('a plain click still opens and leaves', () => {
    mount();
    press(tile('calculator'), {});
    expect(windows()).toHaveLength(1);
    expect(stillUp()).toBe(false);
    expect(windows()[0].tilePosition).toBeDefined();
  });

  it('neither leaves nor changes workspace for an app open elsewhere', () => {
    mount();
    run(actions.openWindow(app('settings')), actions.switchWorkspace(2));
    press(tile('settings'));
    expect(stillUp()).toBe(true);
    expect(store.getState().workspaces.current).toBe(2);
    expect(toast().textContent).toContain('Already open on workspace 1');
  });

  it('keeps the keyboard where it was on a modified mouse-down', () => {
    mount();
    const down = (el, init) => fireEvent.mouseDown(el, init);
    expect(down(tile('terminal'), { ctrlKey: true })).toBe(false);
    expect(down(tile('terminal'), { metaKey: true })).toBe(false);
    expect(down(tile('terminal'), {})).toBe(true);
    // A control in the tile is left to itself.
    expect(down(tile('terminal').querySelector('[data-tile-control]'), { ctrlKey: true })).toBe(true);
  });

  it('leaves Ctrl+click on a control in a tile to the control', () => {
    mount();
    press(tile('terminal').querySelector('[aria-label="Tile menu for Terminal"]'));
    expect($('[role="menu"]')).not.toBeNull();
    expect(windows()).toHaveLength(0);
    expect(stillUp()).toBe(true);
  });

  it('holds the window bar back from under the pointer until it leaves', () => {
    mount();
    const el = tile('terminal');
    press(el);
    // Keyboard focus is what shows the bar in jsdom.
    act(() => { el.querySelector('[data-tile-open]').focus(); });
    expect(el.querySelector('[data-window-bar]')).toBeNull();
    act(() => { fireEvent.pointerOut(el, { relatedTarget: document.body }); });
    expect(el.querySelector('[data-window-bar]')).not.toBeNull();
  });

  it('Ctrl+Enter opens the focused tile and stays, once per press', () => {
    mount();
    const open = tile('calculator').querySelector('[data-tile-open]');
    act(() => { open.focus(); });
    // Handled here, so the button does not click itself as well.
    expect(key(open, { key: 'Enter', ctrlKey: true })).toBe(false);
    key(open, { key: 'Enter', ctrlKey: true, repeat: true });
    expect(windows().map((w) => w.appId)).toEqual(['calculator']);
    expect(stillUp()).toBe(true);
  });

  it('keeps the filter while Ctrl+Enter opens what it found', () => {
    mount();
    const search = $('input[aria-label="Filter apps"]');
    act(() => { fireEvent.change(search, { target: { value: 'calcu' } }); });
    key(search, { key: 'Enter', ctrlKey: true });
    key(search, { key: 'Enter', metaKey: true });
    expect(windows().every((w) => w.appId === 'calculator')).toBe(true);
    expect(windows().length).toBeGreaterThan(0);
    expect(search.value).toBe('calcu');
    expect(stillUp()).toBe(true);
  });

  it('does the same from the list of all apps', () => {
    mount();
    press($('[data-round-button]'), {});
    const row = (id) => $(`[data-app-row="${id}"]`);
    press(row('notes'));
    expect(fireEvent.mouseDown(row('notes'), { ctrlKey: true })).toBe(false);
    act(() => { row('terminal').focus(); });
    expect(key(row('terminal'), { key: 'Enter', ctrlKey: true })).toBe(false);
    expect(windows().map((w) => w.appId)).toEqual(['notes', 'terminal']);
    expect(stillUp()).toBe(true);
    expect($('[data-app-list]')).not.toBeNull();
    expect(row('terminal').querySelector('[data-launch-mark]')).not.toBeNull();
  });

  it('gives an app opened behind it its input, once the window has the keyboard', () => {
    mount();
    press(tile('agent'));
    act(() => { dispatch(actions.closeLauncher()); });
    const frame = $('[data-window-id]');
    // jsdom lets focus into an inert window; a browser does not.
    act(() => { document.activeElement.blur(); });
    act(() => { focusWindowElement(frame); });
    expect(document.activeElement.getAttribute('aria-label')).toBe('Desktop agent input');
  });

  it('opens a saved layout and stays', () => {
    mount();
    run(actions.openWindow(app('terminal')), actions.openWindow(app('notes')));
    const { entry } = layouts.addLayout('Work', captureLayout());
    run(...windows().map((w) => actions.closeWindow(w.id)), actions.openLauncher());

    press($(`[data-layout-tile="${entry.id}"]`));
    expect(windows().map((w) => w.appId).sort()).toEqual(['notes', 'terminal']);
    expect(stillUp()).toBe(true);
    expect(toast().textContent).toBe('Work Layout opened behind Start');
  });

  it('lists the chord with the other shortcuts', () => {
    mount();
    const keys = [...$('[data-launcher-grid]').querySelectorAll('[data-start-help] dt')];
    const row = keys.find((dt) => dt.textContent === 'Ctrl+Enter or Ctrl+click');
    expect(row.nextElementSibling.textContent).toContain('Open and keep Start up');
  });
});

describe('a modifier used for a click', () => {
  const tapped = (...between) => {
    const keymap = createKeymap({ mod: 'control' });
    const detach = keymap.attach(window);
    const taps = vi.fn();
    keymap.onModTap(taps);
    fireEvent.keyDown(window, { key: 'Control', ctrlKey: true });
    between.forEach((step) => step());
    fireEvent.keyUp(window, { key: 'Control' });
    detach();
    return taps.mock.calls.length;
  };

  it('is not a tap of it, even as the held key repeats', () => {
    expect(tapped()).toBe(1);
    expect(tapped(
      () => fireEvent.pointerDown(document.body, { ctrlKey: true }),
      () => fireEvent.keyDown(window, { key: 'Control', ctrlKey: true, repeat: true }),
    )).toBe(0);
  });
});
