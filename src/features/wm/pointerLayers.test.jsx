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

const app = (id) => APPS.find((a) => a.id === id);
const run = (action) => act(() => { dispatch(action); });
const open = (id) => {
  run(actions.openWindow(app(id), {}));
  return store.getState().activeId;
};
const win = (id) => store.getState().windows.find((w) => w.id === id);
const el = (id) => document.querySelector(`[data-window-id="${id}"]`);
const pill = (id) => document.querySelector(`[data-taskbar-window="${id}"]`);
const desktop = () => document.querySelector('[data-desktop]');

/** A pointer event with a position: jsdom has no PointerEvent to carry one. */
const point = (type, target, at = {}) => act(() => {
  fireEvent(target, new MouseEvent(type, {
    bubbles: true, clientX: 5, clientY: 895, buttons: 0, ...at,
  }));
});
/** The pointer arriving over `target`, far from any window edge unless told. */
const move = (target, at) => point('pointermove', target, at);
/** The pointer on a window: by default its middle, as far as the kernel knows. */
const over = (id, at = {}) => {
  const { b } = win(id);
  move(el(id), { clientX: b.x + b.w / 2, clientY: b.y + b.h / 2, ...at });
};
/** Somewhere on a tile that is nowhere near the floating window. */
const overTile = (id, at = {}) => move(el(id), { clientX: 5, clientY: 895, ...at });
const behind = (id) => Boolean(win(id).behindTiles);

let left;
let right;
let floater;

beforeEach(() => {
  localStorage.clear();
  store.replaceState(reducer(initialState, actions.setEnv({
    viewport: { w: 1400, h: 900 }, gap: 8,
  })));
  window.innerWidth = 1400;
  window.innerHeight = 900;
  render(
    <ThemeProvider>
      <SettingsProvider>
        <App />
      </SettingsProvider>
    </ThemeProvider>,
  );
  left = open('terminal');
  right = open('notes');
  floater = open('calculator');
  run(actions.toggleFloating(floater));
});

afterEach(() => {
  cleanup();
});

describe('the pointer and the stacking layers', () => {
  it('drops the floating window when the pointer leaves it for a tile', () => {
    over(floater);
    overTile(left);
    expect(behind(floater)).toBe(true);
    expect(store.getState().activeId).toBe(left);
    expect(win(floater).z).toBeLessThan(win(left).z);
  });

  it('counts a gap between tiles as part of the way', () => {
    over(floater);
    move(desktop());
    overTile(left);
    expect(behind(floater)).toBe(true);
  });

  it('leaves it alone while tiles are only crossed on the way to it', () => {
    move(pill(floater));
    overTile(left);
    overTile(right);
    expect(behind(floater)).toBe(false);
  });

  it('leaves it alone when the taskbar comes between it and the tile', () => {
    over(floater);
    move(pill(floater));
    overTile(left);
    expect(behind(floater)).toBe(false);
  });

  it('forgives straying just past its edge', () => {
    over(floater);
    const { b } = win(floater);
    overTile(left, { clientX: b.x - 4, clientY: b.y + 100 });
    expect(behind(floater)).toBe(false);
    overTile(left, { clientX: b.x - 40, clientY: b.y + 100 });
    expect(behind(floater)).toBe(true);
  });

  it('waits out a drag or a resize', () => {
    over(floater);
    overTile(left, { buttons: 1 });
    expect(behind(floater)).toBe(false);
    point('pointerup', el(left));
    overTile(left);
    expect(behind(floater)).toBe(false);
  });

  it('stays put while the pointer is in one of its popups', () => {
    over(floater);
    const picker = document.createElement('div');
    el(floater).appendChild(picker);
    move(picker);
    const menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    document.body.appendChild(menu);
    move(menu);
    overTile(left);
    expect(behind(floater)).toBe(false);
    menu.remove();
    overTile(left);
    expect(behind(floater)).toBe(true);
  });

  it('does not mistake a window moved from under the pointer for one left', () => {
    over(floater);
    run(actions.snapWindow(floater, 'RIGHT'));
    overTile(left);
    expect(behind(floater)).toBe(false);
  });

  it('does not drop the rest when a floating window is closed under the pointer', () => {
    const other = open('weather');
    run(actions.toggleFloating(other));
    // Opening it as a tile dropped the first one.
    run(actions.raiseFloating());
    over(other);
    run(actions.closeWindow(other));
    overTile(left);
    expect(behind(floater)).toBe(false);
  });

  it('changes nothing between the layers when focus does not follow the mouse', () => {
    run(actions.setPref('focusFollowsMouse', false));
    over(floater);
    overTile(left);
    expect(behind(floater)).toBe(false);
    expect(store.getState().activeId).toBe(floater);
  });

  it('brings the tiles forward on a press, with or without that setting', () => {
    run(actions.setPref('focusFollowsMouse', false));
    point('pointerdown', el(left));
    expect(behind(floater)).toBe(true);
  });

  it('leaves the layers alone for a tile\u2019s own window buttons', () => {
    const button = el(left).querySelector('[data-tiled-action="min"]');
    point('pointerdown', button);
    act(() => { fireEvent.click(button); });
    expect(win(left).m).toBe(true);
    expect(behind(floater)).toBe(false);
  });

  it('never brings a dropped window back by hovering', () => {
    over(floater);
    overTile(left);
    over(floater);
    act(() => { fireEvent.mouseEnter(el(floater)); });
    expect(behind(floater)).toBe(true);
    expect(store.getState().activeId).toBe(left);
  });

  it('marks it on the taskbar, where a click raises it and does not hide it', () => {
    expect(pill(floater).hasAttribute('data-behind')).toBe(false);
    over(floater);
    overTile(left);
    expect(pill(floater).getAttribute('data-behind')).toBe('true');
    expect(pill(floater).getAttribute('aria-label')).toMatch(/behind the tiles/);

    act(() => { fireEvent.click(pill(floater)); });
    expect(win(floater).m).toBe(false);
    expect(behind(floater)).toBe(false);
    expect(store.getState().activeId).toBe(floater);
  });

  it('brings it back with the keyboard', () => {
    over(floater);
    overTile(left);
    act(() => {
      fireEvent.keyDown(window, { key: 'V', code: 'KeyV', ctrlKey: true, shiftKey: true, altKey: true });
    });
    expect(behind(floater)).toBe(false);
    expect(store.getState().activeId).toBe(floater);
  });
});
