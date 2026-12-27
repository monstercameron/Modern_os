// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent, screen } from '@testing-library/react';

import App from '../../App.jsx';
import { ThemeProvider } from '../../ThemeContext.jsx';
import { SettingsProvider } from '../../hooks/useSettings.jsx';
import { store, dispatch, actions } from '../../kernel/index.js';
import { reducer, initialState } from '../../kernel/reducer.js';
import { snapshotWorkspace, readWorkspace } from '../../kernel/session.js';
import { openSnapshot } from '../../kernel/savedLayout.js';
import * as bsp from '../../kernel/layout/bsp.js';
import { APPS } from '../../config/apps.js';
import { startSession, stopSession, resetSession } from '../session/session.js';
import { resetAppState } from '../session/appState.js';
import * as layouts from './savedLayouts.js';

const KEY = 'modernos:v1:savedLayouts';
const app = (id) => APPS.find((a) => a.id === id);
const desktop = () => reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 }));
const run = (...list) => act(() => { for (const action of list) dispatch(action); });
const stored = (name) => JSON.parse(localStorage.getItem(KEY)).find((e) => e.name === name);
const $ = (selector) => document.querySelector(selector);

/** A workspace holding these apps, as a layout keeps it. */
function workspace(ids, ...more) {
  const state = [...ids.map((id) => actions.openWindow(app(id))), ...more].reduce(reducer, desktop());
  return JSON.parse(JSON.stringify(snapshotWorkspace(state, 1)));
}
const add = (name, ...ids) => layouts.addLayout(name, workspace(ids), { id: name.toLowerCase() }).entry;

/** The saved layout's windows in tiling order, as apps or snapshot names. */
function order(name) {
  const read = readWorkspace(stored(name).desktop, { apps: APPS, ws: 1 });
  const named = (id) => {
    const win = read.windows.find((w) => w.id === id);
    return win.appId === 'snapshot' ? win.t : win.appId;
  };
  return {
    tree: bsp.ids(read.layouts[1]).map(named),
    view: read.focusViews[1]?.order.map(named),
    boxes: Object.fromEntries(read.windows.filter((w) => w.ws === 1).map((w) => [named(w.id), w.b])),
  };
}

const mount = () => render(
  <SettingsProvider>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </SettingsProvider>,
);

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

const click = (el) => act(() => { fireEvent.click(el); });
const press = (key) => act(() => { fireEvent.keyDown(document.activeElement, { key }); });
const item = (name) => screen.getByRole('menuitem', { name });
const openMenu = (name) => click(screen.getByRole('button', { name: `Layout menu for ${name}` }));
const openEmbed = (name) => {
  openMenu(name);
  click(item(/^Embed in another layout/));
};
/** The submenu's entries, as the text each reads and whether it can be chosen. */
const targets = () => [...document.querySelectorAll('[role="menu"]:last-of-type [role="menuitem"]')]
  .map((el) => [el.textContent.replace('▣', ''), el.getAttribute('aria-disabled') === 'true']);
const submenuOf = () => {
  const menus = [...document.querySelectorAll('[role="menu"]')];
  return menus.length > 1 ? menus.at(-1) : null;
};
const tileShapes = (id) => [...document.querySelectorAll(`[data-layout-tile="${id}"] [data-shape]`)]
  .map((el) => el.getAttribute('data-shape'));

beforeEach(() => {
  resetSession();
  resetAppState();
  localStorage.clear();
  layouts.reload();
  // The sample layout would be one more target.
  localStorage.setItem('modernos:v1:snapshots.sample', 'true');
  store.replaceState(desktop());
  startSession(APPS);
});

afterEach(() => {
  cleanup();
  stopSession();
});

describe('embedding a layout in another from its menu', () => {
  beforeEach(() => {
    add('Alpha', 'terminal', 'notes');
    add('Beta', 'email', 'chat');
  });

  it('lists the other layouts, and puts this one first in the one chosen', () => {
    mount();
    openEmbed('Beta');
    expect(targets()).toEqual([['Alpha', false]]);
    click(item('Alpha'));

    const { tree, boxes } = order('Alpha');
    expect(tree).toEqual(['Beta', 'terminal', 'notes']);
    expect(boxes.Beta.x).toBe(Math.min(...Object.values(boxes).map((b) => b.x)));
    expect(boxes.Beta.y).toBe(Math.min(...Object.values(boxes).map((b) => b.y)));
    expect(order('Beta').tree).toEqual(['email', 'chat']);
    expect($('[data-layout-notice]').textContent).toContain('Put “Beta” in “Alpha”.');
    expect(tileShapes('alpha')).toContain('snapshot');
    // It opened nothing.
    expect(store.getState().windows).toHaveLength(0);
    expect(submenuOf()).toBeNull();

    reload();
    expect(order('Alpha').tree).toEqual(['Beta', 'terminal', 'notes']);
    expect(tileShapes('alpha')).toContain('snapshot');
  });

  it('can be undone from the notice', () => {
    mount();
    const before = stored('Alpha').desktop;
    openEmbed('Beta');
    click(item('Alpha'));
    click(screen.getByRole('button', { name: 'Undo' }));
    expect(stored('Alpha').desktop).toEqual(before);
    expect(tileShapes('alpha')).not.toContain('snapshot');
  });

  it('works from the keyboard', () => {
    mount();
    const tile = screen.getByRole('button', { name: 'Open layout Beta' });
    act(() => { tile.focus(); });
    // What the Menu key and Shift+F10 send.
    act(() => { fireEvent.contextMenu(tile); });
    const onEntry = () => document.activeElement.getAttribute('aria-haspopup') === 'menu';
    for (let i = 0; i < 12 && !onEntry(); i += 1) press('ArrowDown');
    expect(document.activeElement.textContent).toContain('Embed in another layout');
    press('ArrowRight');
    expect(document.activeElement.textContent).toContain('Alpha');
    press('Enter');
    expect(order('Alpha').tree[0]).toBe('Beta');
  });

  it('leaves a desktop that has the target open as it is', () => {
    mount();
    click(screen.getByRole('button', { name: 'Open layout Alpha' }));
    const before = store.getState().windows;
    run(actions.openLauncher());
    openEmbed('Beta');
    click(item('Alpha'));
    expect(store.getState().windows).toBe(before);
    expect(order('Alpha').tree[0]).toBe('Beta');
  });

  it('will not put a layout in twice, or inside itself', () => {
    add('Gamma', 'calendar');
    mount();
    openEmbed('Beta');
    click(item('Alpha'));

    openEmbed('Beta');
    expect(targets()).toEqual([['AlphaAlready in it', true], ['Gamma', false]]);
    const was = stored('Alpha').desktop;
    click(item(/^Alpha ?Already in it/));
    press('Escape');
    press('Escape');
    expect(stored('Alpha').desktop).toEqual(was);

    // Alpha holds Beta, so Beta cannot take Alpha.
    openEmbed('Alpha');
    expect(targets()).toEqual([['BetaIs inside this layout', true], ['Gamma', false]]);
    click(item('Gamma'));

    // Nor can Beta take Gamma, which now holds it at two removes.
    openEmbed('Gamma');
    expect(targets()).toEqual([['AlphaIs inside this layout', true], ['BetaIs inside this layout', true]]);
  });

  it('keeps the entry reachable but dead when there is nowhere to embed', () => {
    layouts.removeLayout('alpha');
    mount();
    openMenu('Beta');
    const entry = item(/Embed in another layout/);
    expect(entry.textContent).toContain('There is no other layout yet');
    expect(entry.getAttribute('aria-disabled')).toBe('true');
    expect(entry.getAttribute('aria-haspopup')).toBeNull();
    click(entry);
    // Still up, with nothing done.
    expect(screen.getByRole('menu', { name: 'Beta menu' })).toBeTruthy();
    expect(submenuOf()).toBeNull();
  });

  it('comes first in a layout saved in focus view, and stays first once opened', () => {
    const focused = workspace(['terminal', 'notes', 'calculator'], actions.toggleFocusView());
    layouts.addLayout('Focused', focused, { id: 'focused' });
    mount();
    openEmbed('Beta');
    click(item('Focused'));
    const saved = order('Focused');
    expect(saved.tree).toEqual(['Beta', 'terminal', 'notes', 'calculator']);
    expect(saved.view[0]).toBe('Beta');

    const opened = openSnapshot(desktop(), stored('Focused').desktop, { apps: APPS }).state;
    const first = opened.focusViews[opened.workspaces.current].order[0];
    expect(opened.windows.find((w) => w.id === first).t).toBe('Beta');
    expect(opened.activeId).toBe(first);
  });
});
