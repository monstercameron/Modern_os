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
import { resetPlayback } from '../apps/playback.js';
import { resetExampleData } from '../apps/exampleData.js';
import { tileWindowMenu } from './tileWindows.js';

/**
 * A small tile of the focus view is a button over an app out of reach: typing
 * on it must not reach the app, and its menus offer nothing to snap it with.
 */

let container;

beforeEach(() => {
  localStorage.clear();
  resetExampleData();
  resetPlayback();
  store.replaceState(reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 })));
  ({ container } = render(
    <SettingsProvider><ThemeProvider><App /></ThemeProvider></SettingsProvider>,
  ));
  run(actions.closeLauncher());
});

afterEach(cleanup);

function run(action) { act(() => { dispatch(action); }); }
const open = (id) => {
  run(actions.openWindow(APPS.find((a) => a.id === id), {}));
  return store.getState().activeId;
};
const el = (id) => container.querySelector(`[data-window-id="${id}"]`);
const thumb = (id) => el(id).querySelector('[data-focus-thumb]');
const win = (id) => store.getState().windows.find((w) => w.id === id);
const toggle = () => run(actions.toggleFocusView());
/** The app's own field, behind the miniature. */
const inside = (id, selector) => el(id).querySelector(`[data-window-body] ${selector}`);
const type = (node, value) => act(() => { fireEvent.change(node, { target: { value } }); });
/** A key pressed with the keyboard on `node`; false when something took it. */
const press = (node, key, extra) => {
  let free;
  act(() => { node.focus(); free = fireEvent.keyDown(node, { key, ...extra }); });
  return free;
};

describe('typing on a small tile', () => {
  const prompt = (id) => inside(id, 'input[aria-label="Terminal input"]');

  it('does not reach the Terminal behind it', () => {
    const terminal = open('terminal');
    type(prompt(terminal), 'help');
    open('notes');
    toggle();

    for (const key of ['Backspace', 'a', '~']) expect(press(thumb(terminal), key)).toBe(true);
    expect(prompt(terminal).value).toBe('help');
    expect(inside(terminal, '[data-app-console]')).toBeNull();
  });

  it('does not reach the Calculator behind it', () => {
    const calc = open('calculator');
    const display = () => inside(calc, 'input[aria-label="Expression"]');
    type(display(), '12+3');
    open('notes');
    toggle();

    for (const key of ['Backspace', '7', '=', 'Escape']) press(thumb(calc), key);
    expect(display().value).toBe('12+3');
  });

  it('nor from a button on its widget', () => {
    const music = open('music');
    open('notes');
    toggle();

    const button = el(music).querySelector('[data-focus-action]');
    expect(press(button, '~')).toBe(true);
    expect(inside(music, '[data-app-console]')).toBeNull();
  });

  it('leaves the arrows and the desktop shortcuts working', () => {
    const terminal = open('terminal');
    const notes = open('notes');
    toggle();

    press(thumb(terminal), 'ArrowUp');
    expect(store.getState().focusViews[1].sides).toBeDefined();
    expect(store.getState().activeId).toBe(notes);
    press(thumb(terminal), 'Enter', { ctrlKey: true, shiftKey: true, altKey: true, code: 'Enter' });
    expect(el(terminal).hasAttribute('data-focus-centre')).toBe(true);
  });

  it('reaches the app again once it is in the middle', () => {
    const terminal = open('terminal');
    type(prompt(terminal), 'help');
    open('notes');
    toggle();
    act(() => { fireEvent.click(thumb(terminal)); });

    press(el(terminal), 'Backspace');
    expect(prompt(terminal).value).toBe('hel');
  });
});

describe('snapping in the focus view', () => {
  const menu = (target) => {
    act(() => { fireEvent.contextMenu(target, { clientX: 300, clientY: 200 }); });
    const rows = [...document.querySelector('[role="menu"]').children];
    const found = {
      labels: rows.map((row) => row.textContent),
      lines: rows.map((row) => row.getAttribute('role') === 'separator'),
    };
    act(() => { fireEvent.keyDown(document.activeElement, { key: 'Escape' }); });
    return found;
  };
  const snaps = ({ labels }) => labels.filter((label) => label.includes('Snap '));
  /** Two lines together, where the items between them were left out. */
  const doubled = ({ lines }) => lines.some((line, i) => line && lines[i + 1]);
  const controls = (id) => el(id).querySelector('[data-tiled-controls]');
  const bar = (id) => el(id).querySelector('[data-titlebar]');

  it('is on no menu of a small tile or a centre window', () => {
    const small = open('terminal');
    const second = open('calculator');
    const centre = open('notes');
    toggle();

    const lone = [menu(thumb(small)), menu(controls(centre))];
    run(actions.placeInFocus(second));
    const shared = [menu(controls(second)), menu(controls(centre))];
    for (const found of [...lone, ...shared]) {
      expect(found.labels.some((label) => label.includes('Close'))).toBe(true);
      expect(snaps(found)).toEqual([]);
      expect(doubled(found)).toBe(false);
    }

    toggle();
    run(actions.toggleFloating(small));
    expect(snaps(menu(bar(small)))).toHaveLength(4);
  });

  it('stays on a window floating over the view, which it does place', () => {
    open('terminal');
    const floating = open('notes');
    run(actions.toggleFloating(floating));
    toggle();
    expect(snaps(menu(bar(floating)))).toHaveLength(4);
  });

  it('is not on the start screen tile menu for a tile of the view', () => {
    const terminal = open('terminal');
    open('notes');
    const app = APPS.find((a) => a.id === 'terminal');
    const labels = () => tileWindowMenu(store.getState(), app)[0].submenu.map((item) => item.label);
    expect(labels()).toContain('Snap Left');

    toggle();
    expect(labels()).not.toContain('Snap Left');
    expect(labels()).not.toContain('Snap Right');
    expect(labels()).toContain('Move to Workspace');

    run(actions.toggleFloating(terminal));
    expect(win(terminal).floating).toBe(true);
    expect(labels()).toContain('Snap Left');
  });
});
