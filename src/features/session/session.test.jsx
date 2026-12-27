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
import * as persistence from '../../services/persistence.js';
import {
  startSession, stopSession, resetSession, flushSession, noteCrash,
  captureWorkspace, openWorkspaceSnapshot,
} from './session.js';
import { resetAppState, getField } from './appState.js';
import { getPlayback, play, resetPlayback } from '../apps/playback.js';
import { SessionSettings } from './SessionSettings.jsx';

const KEY = 'modernos:v1:session';
const APPS_KEY = 'modernos:v1:session.apps';
const app = (id) => APPS.find((a) => a.id === id);
const desktop = () => reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 }));
const open = (...ids) => act(() => { for (const id of ids) dispatch(actions.openWindow(app(id))); });
const idOf = (appId) => store.getState().windows.find((w) => w.appId === appId).id;
const appIds = () => store.getState().windows.map((w) => w.appId);
const savedSession = () => JSON.parse(localStorage.getItem(KEY));
/** The store is a Storage under jsdom's own origin and a stand-in without it. */
const storageHost = () => (localStorage instanceof window.Storage ? window.Storage.prototype : localStorage);

/** A reload: the page goes, everything in memory with it, and it boots again. */
function reload() {
  act(() => { window.dispatchEvent(new Event('pagehide')); });
  cleanup();
  stopSession();
  resetAppState();
  resetPlayback();
  store.replaceState(desktop());
  startSession(APPS);
}

const mount = () => render(
  <SettingsProvider>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </SettingsProvider>,
);

beforeEach(() => {
  resetSession();
  resetPlayback();
  store.replaceState(desktop());
  startSession(APPS);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('saving', () => {
  it('writes once for a run of changes, not once for each', () => {
    open('calculator');
    act(() => { dispatch(actions.toggleFloating(idOf('calculator'))); });
    flushSession();
    vi.useFakeTimers();
    const write = vi.spyOn(storageHost(), 'setItem');
    const writes = () => write.mock.calls.filter(([key]) => key === KEY).length;
    // Anything already waiting is rescheduled on the fake clock by this.
    for (let x = 0; x < 60; x += 1) {
      dispatch(actions.setWindowBounds(idOf('calculator'), { x, y: 80, w: 400, h: 300 }));
      vi.advanceTimersByTime(16);
    }
    expect(writes()).toBe(0);
    vi.advanceTimersByTime(1000);
    expect(writes()).toBe(1);
    expect(savedSession().workspaces[1].windows[0].b.x).toBe(59);
  });

  it('keeps a change made just before the page goes', () => {
    open('terminal');
    window.dispatchEvent(new Event('pagehide'));
    expect(savedSession().workspaces[1].windows.map((w) => w.appId)).toEqual(['terminal']);
  });

  it('does not let a tab with nothing new overwrite the session', () => {
    open('terminal');
    flushSession();
    localStorage.setItem(KEY, 'from another tab');
    window.dispatchEvent(new Event('pagehide'));
    expect(localStorage.getItem(KEY)).toBe('from another tab');
  });
});

describe('restoring', () => {
  it('brings the windows back after a reload', () => {
    open('terminal', 'browser', 'notes');
    act(() => { dispatch(actions.switchWorkspace(2)); });
    open('music');
    const before = store.getState();
    reload();
    const after = store.getState();
    expect(appIds()).toEqual(['terminal', 'browser', 'notes', 'music']);
    expect(after.layouts).toEqual(before.layouts);
    expect(after.workspaces.current).toBe(2);
    expect(after.activeId).toBe(before.activeId);
  });

  it('leaves a desktop that already has windows alone', () => {
    open('terminal');
    flushSession();
    stopSession();
    store.replaceState(desktop());
    act(() => { dispatch(actions.openWindow(app('browser'))); });
    startSession(APPS);
    expect(appIds()).toEqual(['browser']);
  });

  it('leaves alone what is saved elsewhere, such as tile sizes', () => {
    open('terminal');
    flushSession();
    stopSession();
    store.replaceState(desktop());
    dispatch(actions.setTileSize('terminal', 'col-span-2 row-span-2'));
    startSession(APPS);
    expect(appIds()).toEqual(['terminal']);
    expect(store.getState().tiles.sizes).toEqual({ terminal: 'col-span-2 row-span-2' });
  });

  it('forgets it all when the address asks for a fresh start', () => {
    open('terminal');
    window.history.replaceState(null, '', '/?fresh');
    reload();
    expect(appIds()).toEqual([]);
    expect(window.location.search).toBe('');
  });

  it.each([
    ['cut off', '{"v":1,"workspaces":{'],
    ['not a session', '[1,2,3]'],
    ['far too long', JSON.stringify({ v: 1, workspaces: {}, pad: 'x'.repeat(1_100_000) })],
  ])('starts clean when what is stored is %s', (_, text) => {
    stopSession();
    localStorage.setItem(KEY, text);
    startSession(APPS);
    expect(store.getState().windows).toEqual([]);
    expect(store.getState().launcherOpen).toBe(true);
  });

  it('brings the windows back even when what they showed is corrupt', () => {
    open('terminal');
    flushSession();
    localStorage.setItem(APPS_KEY, '{nonsense');
    reload();
    expect(appIds()).toEqual(['terminal']);
  });

  it('carries on when storage is full', () => {
    vi.spyOn(storageHost(), 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    open('terminal');
    expect(() => flushSession()).not.toThrow();
    expect(appIds()).toEqual(['terminal']);
  });

  it('carries on when storage is blocked', () => {
    stopSession();
    vi.spyOn(storageHost(), 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    expect(() => startSession(APPS)).not.toThrow();
    open('terminal');
    expect(() => flushSession()).not.toThrow();
  });

  it('sets a session aside that twice brought the desktop down', () => {
    open('terminal');
    reload();
    noteCrash();
    reload();
    expect(appIds()).toEqual(['terminal']);
    noteCrash();
    reload();
    expect(appIds()).toEqual([]);
    expect(persistence.read('session.setAside').workspaces[1].windows).toHaveLength(1);
  });
});

describe('what a window was showing', () => {
  const inWindow = (appId, selector) => document.querySelector(`[data-window-id="${idOf(appId)}"] ${selector}`);
  const type = (element, value) => act(() => { fireEvent.change(element, { target: { value } }); });
  const press = (element) => act(() => { fireEvent.click(element); });
  const button = (appId, name) => [...inWindow(appId, '').querySelectorAll('button')]
    .find((b) => (b.getAttribute('aria-label') ?? b.textContent).trim() === name);
  const visit = (address) => {
    const bar = inWindow('browser', 'input[aria-label]');
    type(bar, address);
    act(() => { fireEvent.submit(bar.closest('form')); });
  };

  beforeEach(() => {
    store.replaceState(desktop());
  });

  it('is still there after switching workspaces and after a reload', () => {
    mount();
    open('browser', 'calculator', 'terminal');
    visit('modernos:docs');
    for (const key of ['7', '8']) press(button('calculator', key));
    type(inWindow('terminal', 'input'), 'half a comm');

    const shows = () => {
      expect(inWindow('browser', 'input[aria-label]').value).toBe('modernos:docs');
      expect(inWindow('calculator', '').textContent + [...inWindow('calculator', '').querySelectorAll('input')].map((i) => i.value)).toContain('78');
      expect(inWindow('terminal', 'input').value).toBe('half a comm');
    };
    shows();
    act(() => { dispatch(actions.switchWorkspace(2)); });
    expect(document.querySelectorAll('[data-window-id]')).toHaveLength(0);
    act(() => { dispatch(actions.switchWorkspace(1)); });
    shows();

    reload();
    mount();
    shows();
  });

  it('includes the console drawer and its tabs', () => {
    mount();
    open('terminal', 'browser');
    const terminal = () => inWindow('terminal', '');
    press(terminal().querySelector('[title="Open the app console"]'));
    const prompt = () => terminal().querySelector('input[aria-label="Ask Terminal something"]');
    type(prompt(), '/about');
    act(() => { fireEvent.submit(prompt().closest('form')); });
    press(terminal().querySelector('[aria-label="New tab"], [aria-label="New console tab"]'));
    type(prompt(), 'unsent words');
    act(() => { dispatch(actions.focusWindow(idOf('browser'))); });

    reload();
    mount();
    expect(terminal().querySelectorAll('[data-app-console] [role="tab"]')).toHaveLength(2);
    expect(prompt().value).toBe('unsent words');
    // Coming back open does not take the keyboard from the focused window.
    expect(document.activeElement).not.toBe(prompt());
    expect(store.getState().activeId).toBe(idOf('browser'));
    expect(inWindow('browser', '[data-app-console]')).toBeNull();
    press([...terminal().querySelectorAll('[data-app-console] [role="tab"]')][0]);
    expect(terminal().querySelector('[role="log"]').textContent).toContain('/about');
  });

  it('leaves the keyboard with the focused window, whatever else comes back open', () => {
    mount();
    open('email', 'agent', 'terminal');
    press(button('email', 'New'));
    act(() => { dispatch(actions.focusWindow(idOf('terminal'))); });
    reload();
    mount();
    expect(inWindow('email', '[role="dialog"]')).not.toBeNull();
    expect(store.getState().activeId).toBe(idOf('terminal'));
    expect(document.activeElement.closest('[data-window-id]')?.dataset.windowId).toBe(idOf('terminal'));
  });

  it('includes what was playing', () => {
    open('music');
    act(() => { play('music', 3); });
    reload();
    expect(getPlayback().music).toMatchObject({ id: 3, playing: true });
    expect(getPlayback().last).toBe('music');
  });

  it('is dropped when it no longer fits the app', () => {
    open('calculator', 'code', 'chat');
    flushSession();
    localStorage.setItem(APPS_KEY, JSON.stringify({
      windows: {
        [idOf('calculator')]: { history: 'no', memory: 'NaN' },
        [idOf('code')]: { file: '../../etc/passwd', line: -4 },
        [idOf('chat')]: { channel: 'nope' },
      },
      playback: { music: { id: 'nope' }, last: 7 },
    }));
    reload();
    mount();
    expect(document.querySelectorAll('[data-window-id]')).toHaveLength(3);
    expect(document.body.textContent).not.toContain('crashed');
    expect(getField(idOf('code'), 'file')).toBe('bsp.js');
    expect(getField(idOf('chat'), 'channel')).toBe('standup');
  });

  it('goes with the window when it is closed', () => {
    mount();
    open('terminal');
    const id = idOf('terminal');
    expect(getField(id, 'cwd')).toBe('~');
    act(() => { dispatch(actions.closeWindow(id)); });
    expect(getField(id, 'cwd')).toBeUndefined();
  });

  it('travels with a captured workspace onto another', () => {
    mount();
    open('browser');
    visit('modernos:docs');
    const snapshot = JSON.parse(JSON.stringify(captureWorkspace(1)));
    let result;
    act(() => { result = openWorkspaceSnapshot(snapshot, 3); });
    expect(result.skipped).toEqual([]);
    expect(store.getState().workspaces.current).toBe(3);
    const [copy] = [...result.ids.values()];
    expect(getField(copy, 'url')).toBe('modernos:docs');
    expect(document.querySelector(`[data-window-id="${copy}"] input[aria-label]`).value).toBe('modernos:docs');
  });
});

describe('clearing', () => {
  it('asks first, then forgets the windows and reloads', () => {
    open('terminal');
    flushSession();
    const reloaded = vi.fn();
    const { getByRole } = render(<SessionSettings reload={reloaded} />);
    fireEvent.click(getByRole('button', { name: 'Clear Saved Session' }));
    expect(savedSession()).toBeTruthy();
    fireEvent.click(getByRole('button', { name: 'Forget windows and reload' }));
    expect(reloaded).toHaveBeenCalled();
    window.dispatchEvent(new Event('pagehide'));
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(localStorage.getItem(APPS_KEY)).toBeNull();
  });
});
