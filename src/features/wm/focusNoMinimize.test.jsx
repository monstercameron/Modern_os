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

/**
 * The focus view offers no way to hide a window from the window itself, and its
 * hidden-windows chip stays off the tiles. jsdom lays nothing out, so where the
 * chip ends up is held by what it sits in; positions were checked in a browser.
 */

let container;

beforeEach(() => {
  localStorage.clear();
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
const offers = (id) => !!el(id).querySelector('button[aria-label="Minimize"]');
const controls = (id) => [...el(id).querySelectorAll('.wc-group > button')]
  .map((b) => b.getAttribute('aria-label'));
const menu = (target) => {
  act(() => { fireEvent.contextMenu(target, { clientX: 300, clientY: 200 }); });
  const labels = [...document.querySelectorAll('[role="menuitem"]')]
    .map((i) => i.textContent);
  act(() => { fireEvent.keyDown(document.activeElement, { key: 'Escape' }); });
  return labels;
};
const has = (labels, name) => labels.some((label) => label.includes(name));
const chip = () => document.querySelector('[data-hidden-chip]');
const toggle = () => run(actions.toggleFocusView());

describe('minimize in the focus view', () => {
  it('is on no control or menu of a centre window or a small tile', () => {
    const small = open('terminal');
    const centre = open('notes');
    const thumb = () => el(small).querySelector('[data-focus-thumb]');
    expect(offers(centre)).toBe(true);
    toggle();

    expect(controls(centre)).toEqual(['Float this window, or drag to move it', 'Close']);
    for (const target of [el(centre).querySelector('[data-tiled-controls]'), thumb()]) {
      const labels = menu(target);
      expect(has(labels, 'Close')).toBe(true);
      expect(has(labels, 'Minimize')).toBe(false);
    }
    expect(offers(small)).toBe(false);

    toggle();
    expect(offers(centre)).toBe(true);
    expect(offers(small)).toBe(true);
  });

  it('is not on the title bar of a window floating over the view', () => {
    open('terminal');
    const floating = open('notes');
    run(actions.toggleFloating(floating));
    toggle();
    const bar = () => el(floating).querySelector('[data-titlebar]');
    expect(offers(floating)).toBe(false);
    expect(has(menu(bar()), 'Minimize')).toBe(false);
    toggle();
    expect(offers(floating)).toBe(true);
    expect(has(menu(bar()), 'Minimize')).toBe(true);
  });

  it('leaves the shortcut working, with the chip in the taskbar and off the tiles', () => {
    open('terminal');
    const gone = open('notes');
    open('calculator');
    run(actions.minimizeWindow(gone));
    expect(chip().closest('[data-taskbar]')).toBeNull();
    toggle();
    expect(chip().closest('[data-taskbar]')).not.toBeNull();
    expect(document.querySelectorAll('[data-hidden-chip]')).toHaveLength(1);
    act(() => { fireEvent.click(chip()); });
    expect(chip().getAttribute('aria-expanded')).toBe('true');
    expect(document.querySelector('[data-hidden-picker]')).not.toBeNull();
    toggle();
    expect(chip().closest('[data-taskbar]')).toBeNull();
  });
});
