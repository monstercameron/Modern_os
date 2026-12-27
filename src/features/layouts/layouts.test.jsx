// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent, screen } from '@testing-library/react';

import App from '../../App.jsx';
import { ThemeProvider } from '../../ThemeContext.jsx';
import { SettingsProvider } from '../../hooks/useSettings.jsx';
import { store, dispatch, actions } from '../../kernel/index.js';
import { reducer, initialState } from '../../kernel/reducer.js';
import { APPS } from '../../config/apps.js';
import { startSession, stopSession, resetSession } from '../session/session.js';
import { resetAppState, getField, putField } from '../session/appState.js';
import * as layouts from './savedLayouts.js';
import { captureLayout, previewShapes, describeLayout } from './layoutSnapshot.js';

const KEY = 'modernos:v1:savedLayouts';
const app = (id) => APPS.find((a) => a.id === id);
const desktop = () => reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 }));
const run = (...list) => act(() => { for (const action of list) dispatch(action); });
const open = (...ids) => run(...ids.map((id) => actions.openWindow(app(id))));
const windows = () => store.getState().windows;
const idOf = (appId) => windows().find((w) => w.appId === appId).id;
const stored = () => JSON.parse(localStorage.getItem(KEY));
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const layoutTiles = () => $$('[data-layout-tile]');
const boardOrder = () => $$('[data-tile]').map((el) => el.getAttribute('data-tile'));

const mount = () => render(
  <SettingsProvider>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </SettingsProvider>,
);

/** A reload: everything in memory goes, storage stays. */
function reload() {
  act(() => { window.dispatchEvent(new Event('pagehide')); });
  cleanup();
  stopSession();
  resetAppState();
  layouts.reload();
  store.replaceState(desktop());
  startSession(APPS);
  mount();
}

/** Close every window, as someone clearing up would. */
const closeAll = () => run(...windows().map((w) => actions.closeWindow(w.id)));

const click = (el) => act(() => { fireEvent.click(el); });
const nameField = () => $('#layout-name');
/** Save what is on screen, the way the taskbar button does it. */
function saveAs(name) {
  click($('[data-save-layout]'));
  if (name !== undefined) fireEvent.change(nameField(), { target: { value: name } });
  act(() => { fireEvent.submit(nameField().closest('form')); });
}

const openFromTile = (name) => {
  run(actions.openLauncher());
  click(screen.getByRole('button', { name: `Open layout ${name}` }));
};

/** The workspace as apps and places, whatever the ids are. */
function arrangement(ws = store.getState().workspaces.current) {
  return windows()
    .filter((w) => w.ws === ws)
    .map((w) => ({ app: w.appId, b: w.b, floating: w.floating, m: w.m }))
    .sort((a, b) => a.app.localeCompare(b.app) || a.b.x - b.b.x || a.b.y - b.b.y);
}

beforeEach(() => {
  resetSession();
  resetAppState();
  localStorage.clear();
  layouts.reload();
  store.replaceState(desktop());
  startSession(APPS);
});

afterEach(() => {
  cleanup();
  stopSession();
});

describe('the store of layouts', () => {
  const snapshot = () => {
    open('terminal', 'notes');
    return captureLayout();
  };

  it('keeps layouts in browser storage, with names told apart', () => {
    const data = snapshot();
    const first = layouts.addLayout('  Work   desk ', data).entry;
    const second = layouts.addLayout('work desk', data).entry;
    expect([first.name, second.name]).toEqual(['Work desk', 'work desk 2']);
    expect(stored().map((e) => e.name)).toEqual(['Work desk', 'work desk 2']);
    layouts.reload();
    expect(layouts.getLayouts().map((e) => e.id)).toEqual([first.id, second.id]);
  });

  it('renames, updates, deletes and puts back', () => {
    const data = snapshot();
    const { entry } = layouts.addLayout('One', data);
    layouts.addLayout('Two', data);

    expect(layouts.renameLayout(entry.id, '   ')).toBeNull();
    layouts.renameLayout(entry.id, 'two');
    expect(layouts.getLayout(entry.id).name).toBe('two 2');

    open('calculator');
    const was = layouts.updateLayout(entry.id, captureLayout());
    expect(layouts.getLayout(entry.id).desktop.windows).toHaveLength(3);
    layouts.putBack(was);
    expect(layouts.getLayout(entry.id).desktop.windows).toHaveLength(2);

    const gone = layouts.removeLayout(entry.id);
    expect(stored().map((e) => e.name)).toEqual(['Two']);
    layouts.putBack(gone.entry, gone.index);
    expect(stored().map((e) => e.name)).toEqual(['two 2', 'Two']);
  });

  it('suggests a name from what is open', () => {
    expect(layouts.suggestName(['Terminal'])).toBe('Terminal');
    expect(layouts.suggestName(['Terminal', 'Notes'])).toBe('Terminal + Notes');
    expect(layouts.suggestName(['Terminal', 'Notes', 'Files', 'Terminal'])).toBe('Terminal + 2 more');
    layouts.addLayout('Terminal', snapshot());
    expect(layouts.suggestName(['Terminal'])).toBe('Terminal 2');
  });

  it('leaves out stored data it cannot read, and keeps the rest', () => {
    const good = layouts.addLayout('Good', snapshot()).entry;
    localStorage.setItem(KEY, JSON.stringify([
      null,
      'nonsense',
      { id: 'a', name: 'No desktop' },
      { id: 'b', name: 'From the future', desktop: { v: 99, windows: [] } },
      { id: 'c', name: 'Gone app', desktop: { v: 1, windows: [{ id: 'x', appId: 'gone' }] } },
      good,
      good,
    ]));
    layouts.reload();
    expect(layouts.getLayouts().map((e) => e.name)).toEqual(['Good']);

    for (const bad of ['{', '{"not":"a list"}', 'null']) {
      localStorage.setItem(KEY, bad);
      layouts.reload();
      expect(layouts.getLayouts()).toEqual([]);
    }
  });

  it('describes and draws a layout', () => {
    open('terminal', 'terminal', 'notes');
    const data = captureLayout();
    expect(describeLayout(data)).toMatch(/^3 windows: .*Terminal ×2/);
    const { shapes } = previewShapes(data);
    expect(shapes).toHaveLength(3);
    for (const s of shapes) {
      for (const n of [s.x, s.y, s.w, s.h]) expect(n).toBeGreaterThanOrEqual(0);
      expect(s.x + s.w).toBeLessThanOrEqual(1);
      expect(s.y + s.h).toBeLessThanOrEqual(1);
    }
  });
});

describe('saving and opening on the desktop', () => {
  it('has nothing to save on an empty workspace', () => {
    mount();
    expect($('[data-save-layout]').getAttribute('aria-disabled')).toBe('true');
    click($('[data-save-layout]'));
    expect(nameField()).toBeNull();
  });

  it('saves under a name and puts a tile first on the start screen', () => {
    mount();
    open('terminal', 'notes');
    click($('[data-save-layout]'));
    expect(nameField().value).toMatch(/\+/);
    fireEvent.change(nameField(), { target: { value: 'Writing' } });
    act(() => { fireEvent.submit(nameField().closest('form')); });

    expect(nameField()).toBeNull();
    expect(stored().map((e) => e.name)).toEqual(['Writing']);
    run(actions.openLauncher());
    expect(layoutTiles()).toHaveLength(1);
    expect(boardOrder()[0]).toBe(`layout:${stored()[0].id}`);
    expect($$('[data-layout-preview] [data-shape]').map((el) => el.getAttribute('data-shape')).sort())
      .toEqual(['notes', 'terminal']);
  });

  it('can be given up on, leaving nothing behind', () => {
    mount();
    open('terminal');
    click($('[data-save-layout]'));
    act(() => { fireEvent.keyDown(nameField(), { key: 'Escape' }); });
    expect(nameField()).toBeNull();
    expect(layouts.getLayouts()).toEqual([]);
  });

  it('is on the keyboard too', () => {
    mount();
    open('terminal');
    act(() => {
      fireEvent.keyDown(window, { key: 'l', code: 'KeyL', ctrlKey: true, shiftKey: true, altKey: true });
    });
    expect(nameField()).not.toBeNull();
  });

  it('brings the arrangement and what the windows showed back after a reload', () => {
    mount();
    open('terminal', 'notes', 'calculator');
    run(actions.setSplitRatio(1, '', 0.3), actions.toggleFloating(idOf('calculator')));
    act(() => { putField(idOf('terminal'), 'probe', 'kept'); });
    saveAs('Writing');
    const before = arrangement();

    closeAll();
    reload();
    expect(windows()).toEqual([]);
    openFromTile('Writing');

    expect(arrangement()).toEqual(before);
    expect(getField(idOf('terminal'), 'probe')).toBe('kept');
    expect(store.getState().launcherOpen).toBe(false);
  });

  it('takes an empty workspace and says so, leaving what is open alone', () => {
    mount();
    open('terminal', 'notes');
    saveAs('Writing');
    closeAll();
    open('calculator', 'files');
    const mine = arrangement(1);

    openFromTile('Writing');
    expect(store.getState().workspaces.current).toBe(2);
    expect(arrangement(1)).toEqual(mine);
    expect(arrangement(2).map((w) => w.app)).toEqual(['notes', 'terminal']);
    expect($('[data-layout-notice]').textContent).toContain('on workspace 2');
  });

  it('is renamed from its tile', () => {
    mount();
    open('terminal');
    saveAs('Writing');
    run(actions.openLauncher());
    const tile = screen.getByRole('button', { name: 'Open layout Writing' });
    act(() => { fireEvent.keyDown(tile, { key: 'F2' }); });
    expect(nameField().value).toBe('Writing');
    fireEvent.change(nameField(), { target: { value: 'Reading' } });
    act(() => { fireEvent.submit(nameField().closest('form')); });
    expect(screen.getByRole('button', { name: 'Open layout Reading' })).toBeTruthy();
    expect(stored().map((e) => e.name)).toEqual(['Reading']);
  });

  it('is updated and deleted from its menu, either undoably', () => {
    mount();
    open('terminal');
    saveAs('Writing');
    open('notes');
    run(actions.openLauncher());
    const menu = (label) => {
      click(screen.getByRole('button', { name: 'Layout menu for Writing' }));
      click(screen.getByRole('menuitem', { name: label }));
    };
    const saved = () => stored()[0].desktop.windows.map((w) => w.appId).sort();
    const undo = () => click(screen.getByRole('button', { name: 'Undo' }));

    menu('Update with current arrangement');
    expect(saved()).toEqual(['notes', 'terminal']);
    undo();
    expect(saved()).toEqual(['terminal']);

    menu('Delete');
    expect(layoutTiles()).toHaveLength(0);
    expect(stored()).toEqual([]);
    undo();
    expect(layoutTiles()).toHaveLength(1);
    expect(stored().map((e) => e.name)).toEqual(['Writing']);
    // Neither closed anything.
    expect(windows()).toHaveLength(2);
  });
});
