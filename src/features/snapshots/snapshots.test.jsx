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
import { resetAppState } from '../session/appState.js';
import * as layouts from '../layouts/savedLayouts.js';
import { describeLayout } from '../layouts/layoutSnapshot.js';
import { seedSample, sampleDesktop, SAMPLE_ID, SAMPLE_NAME } from './sample.js';
import { placeSnapshot, cannotPlace, layerMenu } from './snapshotCommands.js';

const app = (id) => APPS.find((a) => a.id === id);
const desktop = () => reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 }));
const run = (...list) => act(() => { for (const action of list) dispatch(action); });
const open = (...ids) => run(...ids.map((id) => actions.openWindow(app(id))));
const windows = () => store.getState().windows;
const here = () => store.getState().workspaces.current;
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const click = (el) => act(() => { fireEvent.click(el); });
/** The windows drawn on the desktop, by name. */
const drawn = () => $$('[data-window-layer] [data-window]').map((el) => el.getAttribute('aria-label'));
const tile = (name) => windows().find((w) => w.appId === 'snapshot' && w.t === name);
const openTile = (name) => click($(`[data-snapshot-open][aria-label^="Open snapshot ${name}:"]`));
const trail = () => $$('[data-layer-trail] li:not([aria-hidden])').map((el) => el.textContent);
const up = () => click($('[data-layer-up]'));
const chord = (key) => act(() => {
  fireEvent.keyDown(document.activeElement ?? document.body, { key, ctrlKey: true, shiftKey: true });
});
const place = (...args) => { let id; act(() => { id = placeSnapshot(...args); }); return id; };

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

beforeEach(() => {
  localStorage.clear();
  layouts.reload();
  resetAppState();
  resetSession();
  store.replaceState(desktop());
});

afterEach(() => {
  cleanup();
  stopSession();
});

describe('the Workload B sample', () => {
  it('is added once, with Mail, Chat and Calendar', () => {
    expect(seedSample()).toBe(true);
    expect(seedSample()).toBe(false);
    expect(layouts.getLayouts().map((e) => e.name)).toEqual([SAMPLE_NAME]);
    expect(describeLayout(sampleDesktop())).toBe('3 windows: Email, Chat, Calendar');
  });

  it('never goes over a layout of that name, or comes back once deleted', () => {
    const mine = { ...sampleDesktop(), windows: sampleDesktop().windows.slice(0, 1) };
    layouts.addLayout(SAMPLE_NAME, mine);
    expect(seedSample()).toBe(false);
    expect(layouts.getLayouts()).toHaveLength(1);
    expect(layouts.getLayouts()[0].desktop.windows).toHaveLength(1);

    localStorage.clear();
    layouts.reload();
    seedSample();
    layouts.removeLayout(SAMPLE_ID);
    expect(seedSample()).toBe(false);
    expect(layouts.getLayouts()).toEqual([]);
  });
});

describe('a snapshot on the desktop', () => {
  beforeEach(() => {
    seedSample();
    mount();
    open('terminal');
  });

  it('is added from the layout’s menu, as a tile beside the windows', () => {
    run(actions.openLauncher());
    act(() => { fireEvent.contextMenu($(`[data-layout-tile="${SAMPLE_ID}"]`)); });
    click(screen.getByRole('menuitem', { name: /Add to the desktop as a tile/ }));

    expect(drawn()).toEqual(['Terminal', SAMPLE_NAME]);
    const box = tile(SAMPLE_NAME);
    expect(box).toMatchObject({ ws: 1, floating: false, origin: SAMPLE_ID });
    expect(windows().filter((w) => w.ws === box.room).map((w) => w.t)).toEqual(['Email', 'Chat', 'Calendar']);
    // A picture of what is inside, out of reach.
    expect($(`[data-snapshot="${box.id}"] [inert] [data-mini-window="chat"]`)).not.toBeNull();
    expect($(`[data-snapshot="${box.id}"]`).textContent).toContain('Snapshot · 3 windows');
  });

  it('is gone into with Open, and left with Up', () => {
    place(SAMPLE_ID);
    openTile(SAMPLE_NAME);
    expect(drawn()).toEqual(['Email', 'Chat', 'Calendar']);
    expect(trail()).toEqual(['Workspace 1', SAMPLE_NAME]);

    up();
    expect(drawn()).toEqual(['Terminal', SAMPLE_NAME]);
    expect($('[data-layer-trail]')).toBeNull();
    expect(store.getState().activeId).toBe(tile(SAMPLE_NAME).id);
  });

  it('is gone into and left from the keyboard', () => {
    const id = place(SAMPLE_ID);
    run(actions.focusWindow(id));
    chord('Enter');
    expect(here()).toBe(tile(SAMPLE_NAME).room);
    chord('Backspace');
    expect(here()).toBe(1);
  });

  it('keeps what its windows were showing', () => {
    place(null);
    openTile('Snapshot');
    open('calculator');
    // The one in use, not the picture of it on the tile.
    const calculator = () => $$('[data-app-id="calculator"]').find((el) => !el.closest('[data-mini-window]')) ?? null;
    const press = (label) => click([...calculator().querySelectorAll('button')].find((b) => b.textContent === label));
    press('7');
    press('8');
    up();
    expect(calculator()).toBeNull();
    openTile('Snapshot');
    expect(calculator().textContent + [...calculator().querySelectorAll('input')].map((i) => i.value).join()).toContain('78');
  });

  it('nests, with a trail that jumps back', () => {
    place(SAMPLE_ID);
    openTile(SAMPLE_NAME);
    place(null);
    openTile('Snapshot');
    expect(trail()).toEqual(['Workspace 1', SAMPLE_NAME, 'Snapshot']);
    click($('[data-layer="1"]'));
    expect(here()).toBe(1);
    expect(drawn()).toEqual(['Terminal', SAMPLE_NAME]);
  });

  it('offers only what can go there', () => {
    place(SAMPLE_ID);
    openTile(SAMPLE_NAME);
    const entry = layouts.getLayout(SAMPLE_ID);
    expect(cannotPlace(store.getState(), entry)).toContain('can’t go inside itself');
    act(() => { fireEvent.contextMenu($('[data-taskbar]') ?? $('header')); });
    click(screen.getByRole('menuitem', { name: /Add snapshot here/ }));
    expect(screen.getByRole('button', { name: `Add ${SAMPLE_NAME}` }).disabled).toBe(true);
    click(screen.getByRole('button', { name: 'Add Empty snapshot' }));
    expect(drawn()).toContain('Snapshot');
  });

  it('takes a window from its menu, and gives it back', () => {
    const id = place(SAMPLE_ID);
    const terminal = windows().find((w) => w.appId === 'terminal').id;
    const items = () => layerMenu(store.getState(), terminal);
    expect(items().map((i) => i.label)).toEqual([`Move into ${SAMPLE_NAME}`]);
    act(() => { items()[0].run(); });
    expect(drawn()).toEqual([SAMPLE_NAME]);
    expect(windows().find((w) => w.id === terminal).ws).toBe(tile(SAMPLE_NAME).room);

    run(actions.enterSnapshot(id));
    expect(items().map((i) => i.label)).toEqual(['Move up a layer']);
    act(() => { items()[0].run(); });
    expect(windows().find((w) => w.id === terminal).ws).toBe(1);
  });

  it('is renamed from its menu', () => {
    const id = place(SAMPLE_ID);
    act(() => { fireEvent.contextMenu($(`[data-snapshot="${id}"]`)); });
    click(screen.getByRole('menuitem', { name: /Rename/ }));
    fireEvent.change($('#snapshot-name'), { target: { value: 'Night shift' } });
    act(() => { fireEvent.submit($('#snapshot-name').closest('form')); });
    expect(drawn()).toEqual(['Terminal', 'Night shift']);
  });

  it('takes its windows with it when closed', () => {
    const id = place(SAMPLE_ID);
    run(actions.closeWindow(id));
    expect(windows().map((w) => w.t)).toEqual(['Terminal']);
  });

  it('is there after a reload, with you still inside it', () => {
    // The app starts saving once, when first imported; earlier tests stopped it.
    startSession(APPS);
    place(SAMPLE_ID);
    openTile(SAMPLE_NAME);
    place(null);
    openTile('Snapshot');
    open('calculator');
    reload();
    expect(trail()).toEqual(['Workspace 1', SAMPLE_NAME, 'Snapshot']);
    expect(drawn()).toEqual(['Calculator']);
    up();
    up();
    expect(drawn()).toEqual(['Terminal', SAMPLE_NAME]);
  });

  it('is kept inside a layout saved around it', () => {
    place(SAMPLE_ID);
    click($('[data-save-layout]'));
    fireEvent.change($('#layout-name'), { target: { value: 'Both' } });
    act(() => { fireEvent.submit($('#layout-name').closest('form')); });
    const saved = layouts.getLayouts().find((e) => e.name === 'Both');
    expect(describeLayout(saved.desktop)).toBe(`2 windows: Terminal, ${SAMPLE_NAME}`);

    run(...windows().filter((w) => w.ws === 1).map((w) => actions.closeWindow(w.id)));
    expect(windows()).toEqual([]);
    run(actions.openLauncher());
    click($(`[data-layout-tile="${saved.id}"]`));
    expect(drawn()).toEqual(['Terminal', SAMPLE_NAME]);
    openTile(SAMPLE_NAME);
    expect(drawn()).toEqual(['Email', 'Chat', 'Calendar']);
  });

  it('lets each desktop have its own Chat', () => {
    place(SAMPLE_ID);
    open('chat');
    expect(windows().filter((w) => w.appId === 'chat')).toHaveLength(2);
    expect(here()).toBe(1);
    expect(drawn()).toContain('Chat');
  });
});
