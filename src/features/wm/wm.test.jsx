// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';

import { HiddenWindows, HIDDEN_PICKER_TOGGLE } from './HiddenWindows.jsx';
import { TileGutters } from './TileGutters.jsx';
import { SplitPreferenceHint } from './SplitPreferenceHint.jsx';
import { ThemeProvider } from '../../ThemeContext.jsx';
import { store, dispatch, actions, select } from '../../kernel/index.js';
import { reducer, initialState } from '../../kernel/reducer.js';
import keymap from '../../services/keymap.js';
import eventBus from '../../utils/eventBus.js';
import { APPS } from '../../config/apps.js';

const app = (id) => APPS.find((a) => a.id === id);
const run = (action) => act(() => { dispatch(action); });
const open = (id) => {
  run(actions.openWindow(app(id), {}));
  return store.getState().activeId;
};
const press = (key) => act(() => { fireEvent.keyDown(window, { key }); });
const $ = (selector) => document.querySelector(selector);
const toggle = () => act(() => { eventBus.publish(HIDDEN_PICKER_TOGGLE); });
const options = () => [...document.querySelectorAll('[role="option"]')];
const win = (id) => store.getState().windows.find((w) => w.id === id);

let detach;

beforeEach(() => {
  store.replaceState(reducer(initialState, actions.setEnv({
    viewport: { w: 1400, h: 900 }, gap: 8,
  })));
  run(actions.closeLauncher());
  detach = keymap.attach(window);
  render(
    <ThemeProvider>
      <TileGutters />
      <HiddenWindows />
      <SplitPreferenceHint />
    </ThemeProvider>,
  );
});

afterEach(() => {
  cleanup();
  detach();
});

describe('hidden windows', () => {
  it('shows a count only when something is hidden and the start screen is closed', () => {
    const id = open('terminal');
    expect($('[data-hidden-chip]')).toBeNull();

    // Hiding the only window brings the start screen back, so no chip yet.
    run(actions.minimizeWindow(id));
    expect($('[data-hidden-chip]')).toBeNull();
    run(actions.closeLauncher());
    expect($('[data-hidden-chip]').textContent).toContain('1 hidden');

    run(actions.openLauncher());
    expect($('[data-hidden-chip]')).toBeNull();
  });

  it('lists most recent first and restores the chosen one from the keyboard', () => {
    const first = open('terminal');
    const second = open('notes');
    run(actions.minimizeWindow(first));
    run(actions.minimizeWindow(second));

    toggle();
    expect(options().map((o) => o.textContent)).toEqual([win(second).t, win(first).t]);
    expect(document.activeElement.getAttribute('role')).toBe('listbox');

    press('ArrowDown');
    expect(options()[1].getAttribute('aria-selected')).toBe('true');
    press('Enter');

    expect(win(first).m).toBe(false);
    expect(win(second).m).toBe(true);
  });

  it('opens from the chip and closes on escape', () => {
    run(actions.minimizeWindow(open('terminal')));
    run(actions.closeLauncher());
    act(() => { fireEvent.click($('[data-hidden-chip]')); });
    expect($('[data-hidden-chip]').getAttribute('aria-expanded')).toBe('true');

    press('Escape');
    expect($('[data-hidden-chip]').getAttribute('aria-expanded')).toBe('false');
  });

  it('says so when there is nothing hidden', () => {
    toggle();
    expect($('[role="dialog"]').textContent).toContain('No hidden windows');
    expect(options()).toHaveLength(0);
  });
});

describe('tile gutters', () => {
  const gutter = () => $('[data-tile-gutter]');
  const ratio = () => select.tileSplits(store.getState())[0].ratio;

  it('drags the divider and equalizes on double click', () => {
    open('terminal');
    open('notes');
    expect(ratio()).toBeCloseTo(0.5);
    const vertical = gutter().dataset.tileGutter === 'v';
    // jsdom has no PointerEvent, and its stand-in drops the coordinates.
    const pointer = (type, n) => act(() => {
      fireEvent(gutter(), new MouseEvent(type, {
        bubbles: true, button: 0, buttons: type === 'pointerup' ? 0 : 1,
        clientX: vertical ? n : 0, clientY: vertical ? 0 : n,
      }));
    });

    pointer('pointerdown', 700);
    expect(document.documentElement.dataset.cursorLock).toBe(vertical ? 'col-resize' : 'row-resize');
    pointer('pointermove', 840);
    pointer('pointerup', 840);

    expect(ratio()).toBeGreaterThan(0.55);
    expect(document.documentElement.dataset.cursorLock).toBeUndefined();

    act(() => { fireEvent.doubleClick(gutter()); });
    expect(ratio()).toBeCloseTo(0.5);
  });

  it('sits with the tiles, under anything floating, and hides for the start screen', () => {
    open('terminal');
    open('notes');
    const floater = open('calculator');
    run(actions.toggleFloating(floater));

    const tiled = store.getState().windows.filter((w) => !w.floating);
    const z = Number(gutter().style.zIndex);
    expect(z).toBe(Math.max(...tiled.map((w) => w.z)));
    expect(z).toBeLessThan(win(floater).z);

    run(actions.openLauncher());
    expect(gutter()).toBeNull();
  });
});

describe('split preference hint', () => {
  it('appears only while a direction is chosen', () => {
    expect($('[data-split-preference]')).toBeNull();
    run(actions.setSplitPreference('h'));
    expect($('[data-split-preference]').textContent).toBe('Next window: below');
  });
});
