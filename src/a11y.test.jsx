// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';

import App from './App.jsx';
import { ThemeProvider } from './ThemeContext.jsx';
import { SettingsProvider } from './hooks/useSettings.jsx';
import { store, dispatch, actions } from './kernel/index.js';
import { reducer, initialState } from './kernel/reducer.js';
import eventBus, { TOPICS } from './utils/eventBus.js';
import { APPS } from './config/apps.js';
import { describeChanges } from './features/a11y/Announcer.jsx';

/** The keyboard paths through the shell. */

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

const $ = (selector) => container.querySelector(selector);
const $$ = (selector) => [...container.querySelectorAll(selector)];
const focus = (el) => act(() => { el.focus(); });
const press = (key, init = {}) => act(() => {
  fireEvent.keyDown(document.activeElement, { key, ...init });
});
const opener = (id) => $(`[data-tile="${id}"] [data-tile-open]`);
const openApps = () => store.getState().windows.map((w) => w.appId);

describe('start screen tiles', () => {
  it('puts one tile in the tab order, with its controls', () => {
    const stops = $$('[data-tile] button').filter((b) => b.tabIndex === 0);
    expect(new Set(stops.map((b) => b.closest('[data-tile]'))).size).toBe(1);
    expect($('[data-tile] [data-tile-open]').tabIndex).toBe(0);
  });

  it('is a group around a button, not a button around buttons', () => {
    const tile = $('[data-tile="notes"]');
    expect(tile.getAttribute('role')).toBe('group');
    expect(opener('notes').getAttribute('aria-label')).toBe('Notes');
    expect($$('[role="button"] button')).toHaveLength(0);
  });

  it('leaves focus on a control inside the tile', () => {
    focus(opener('email'));
    const control = $('[data-tile="email"] [data-tile-control][tabindex="0"]');
    expect(control, 'the selected tile offers no control').toBeTruthy();
    focus(control);
    expect(document.activeElement).toBe(control);
  });

  it('moves the selection with the keyboard and opens with Enter', () => {
    focus(opener('terminal'));
    press('End');
    const last = document.activeElement;
    expect(last.hasAttribute('data-tile-open')).toBe(true);
    const id = last.closest('[data-tile]').dataset.tile;
    press('Enter');
    expect(openApps()).toEqual([id]);
  });

  it('runs a quick action on the app the tile is for', () => {
    focus(opener('browser'));
    act(() => { fireEvent.click($('[data-tile="browser"] [aria-label="News"]')); });
    expect(openApps()).toEqual(['browser']);
  });

  it('leaves tile resizing with Escape before closing anything else', () => {
    focus(opener('notes'));
    act(() => { eventBus.publish(TOPICS.TILE_LONG_PRESS, { appId: 'notes' }); });
    const size = $('[data-tile="notes"] [data-edit-overlay] button[tabindex="0"]');
    focus(size);
    press('Escape');
    expect($('[data-edit-overlay]')).toBeNull();
    expect(store.getState().launcherOpen).toBe(true);
    expect(document.activeElement).toBe(opener('notes'));
  });
});

describe('start screen and app list', () => {
  const grid = () => $('[data-launcher-grid]');

  it('takes focus again each time it opens', () => {
    act(() => { dispatch(actions.closeLauncher()); });
    act(() => { dispatch(actions.openLauncher()); });
    expect(document.activeElement).toBe(grid());
  });

  it('moves into the app list and back with the keyboard', () => {
    act(() => { fireEvent.click($('[aria-label="All apps"][data-round-button], [data-launcher-grid] [data-round-button]')); });
    expect($('[data-app-list]').contains(document.activeElement)).toBe(true);
    press('ArrowDown');
    expect(document.activeElement.hasAttribute('data-app-row')).toBe(true);
    press('Escape');
    expect(document.activeElement).toBe(grid());
    expect(store.getState().launcherOpen).toBe(true);
  });

  it('gives the jump grid back to the letter that opened it', () => {
    act(() => { fireEvent.click($('[data-launcher-grid] [data-round-button]')); });
    const letter = $('button[aria-label^="Letter c"]');
    focus(letter);
    act(() => { fireEvent.click(letter); });
    expect($('[data-jump-grid]').contains(document.activeElement)).toBe(true);
    press('ArrowRight');
    expect($('[data-jump-grid]').contains(document.activeElement)).toBe(true);
    press('Escape');
    expect(document.activeElement).toBe(letter);
  });
});

/** A window chord, as the browser reports it. */
const chord = (key, code, extra = {}) => act(() => {
  fireEvent.keyDown(document.activeElement, { key, code, ctrlKey: true, shiftKey: true, ...extra });
});
const open = (id) => act(() => { dispatch(actions.openWindow(APPS.find((a) => a.id === id), {})); });
const run = (action) => act(() => { dispatch(action); });
const windowOf = (appId) => $(`[data-window-id="${store.getState().windows.find((w) => w.appId === appId).id}"]`);

describe('windows', () => {
  beforeEach(() => {
    run(actions.closeLauncher());
    open('notes');
    open('terminal');
  });

  it('names each window as a region and gives the active one focus', () => {
    const notes = windowOf('notes');
    expect(notes.getAttribute('role')).toBe('region');
    expect(notes.getAttribute('aria-label')).toBe('Notes');
    run(actions.focusWindow(notes.dataset.windowId));
    expect(notes.contains(document.activeElement)).toBe(true);
  });

  it('goes round the taskbar and the desktop with F6', () => {
    const taskbar = $('[data-taskbar]');
    act(() => { fireEvent.keyDown(document.activeElement, { key: 'F6', code: 'F6' }); });
    expect(taskbar.contains(document.activeElement)).toBe(true);
    act(() => { fireEvent.keyDown(document.activeElement, { key: 'F6', code: 'F6' }); });
    expect($('[data-desktop-area]').contains(document.activeElement)).toBe(true);
  });

  it('stacks, pages and unstacks from the keyboard', () => {
    const stacked = () => $('[data-stack-strip]') !== null;
    const active = () => store.getState().windows.find((w) => w.id === store.getState().activeId).appId;
    chord('S', 'KeyS', { altKey: true });
    expect(stacked()).toBe(true);
    expect(active()).toBe('terminal');
    expect($('[data-announcer]').textContent).toContain('Terminal stacked with Notes');
    chord('>', 'Period', { altKey: true });
    expect(active()).toBe('notes');
    chord('<', 'Comma', { altKey: true });
    expect(active()).toBe('terminal');
    chord('S', 'KeyS', { altKey: true });
    expect(stacked()).toBe(false);
  });

  it('keeps the keyboard on the stack dot that brought a window up', async () => {
    chord('S', 'KeyS', { altKey: true });
    const notes = windowOf('notes').dataset.windowId;
    const pip = () => $(`[data-window-id="${notes}"] [data-stack-pip="${notes}"]`);
    const other = $(`[data-stack-pip="${notes}"]`);
    focus(other);
    // A click with no pointer behind it, which is what Enter on a button sends.
    act(() => { fireEvent.click(other, { detail: 0 }); });
    await act(() => new Promise((done) => { setTimeout(done, 100); }));
    expect(document.activeElement).toBe(pip());
  });

  it('says what happened to a window that went away', () => {
    const before = store.getState();
    run(actions.closeWindow(before.activeId));
    expect(describeChanges(before, store.getState())).toEqual(['Terminal closed']);
    expect($('[data-announcer]').textContent).toBe('Terminal closed');
    expect(document.activeElement).not.toBe(document.body);
  });

  it('takes the windows behind the start screen out of reach', () => {
    run(actions.openLauncher());
    expect($('[data-window-layer]').hasAttribute('inert')).toBe(true);
    run(actions.closeLauncher());
    expect($('[data-window-layer]').hasAttribute('inert')).toBe(false);
  });
});

describe('panels', () => {
  const byLabel = (label) => $(`button[aria-label^="${label}"]`);

  it('takes focus, names its rows by what they say, and gives focus back', () => {
    const tray = $('button[title="Quick Settings"]');
    focus(tray);
    act(() => { fireEvent.click(tray); });
    const panel = $('[data-notification-center]');
    expect(panel.getAttribute('aria-modal')).toBe('true');
    expect(panel.contains(document.activeElement)).toBe(true);

    const dismiss = panel.querySelector('button[aria-label^="Dismiss:"]');
    focus(dismiss);
    act(() => { fireEvent.click(dismiss); });
    expect(panel.contains(document.activeElement)).toBe(true);

    press('Escape', { code: 'Escape' });
    expect(document.activeElement).toBe(tray);
  });

  it('keeps the shortcut sheet open until it is closed', () => {
    chord('?', 'Slash');
    const sheet = $('[data-shortcut-helper] [role="dialog"]') || $('[data-shortcut-helper][role="dialog"]');
    expect(sheet).toBeTruthy();
    expect(sheet.textContent).toContain('Next window in the stack');
    press('Escape', { code: 'Escape' });
    expect(byLabel('Close shortcuts')).toBeNull();
  });
});
