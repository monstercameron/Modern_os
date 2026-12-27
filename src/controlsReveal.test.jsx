// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';

import App from './App.jsx';
import { ThemeProvider } from './ThemeContext.jsx';
import { SettingsProvider } from './hooks/useSettings.jsx';
import { store, dispatch, actions } from './kernel/index.js';
import { reducer, initialState } from './kernel/reducer.js';
import { APPS } from './config/apps.js';

/**
 * A floating window's controls hide and show by the rule a tiled window's do.
 * jsdom has no hit testing, hover media or :focus-visible layout, so the taps,
 * the drag itself and keyboard reveal were checked in a real browser.
 */

let container;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  store.replaceState(reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 })));
  ({ container } = render(
    <SettingsProvider><ThemeProvider><App /></ThemeProvider></SettingsProvider>,
  ));
  run(actions.closeLauncher());
  run(actions.openWindow(APPS.find((a) => a.id === 'notes'), {}));
  run(actions.openWindow(APPS.find((a) => a.id === 'calculator'), {}));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function run(action) { act(() => { dispatch(action); }); }
const tick = (ms = 0) => act(() => { vi.advanceTimersByTime(ms); });
const ids = () => store.getState().windows.map((w) => w.id);
const el = (i = 0) => container.querySelector(`[data-window-id="${ids()[i]}"]`);
const group = (i = 0) => el(i).querySelector('.wc-group');
const control = (label, i = 0) => group(i).querySelector(`button[aria-label="${label}"]`);
const floatBoth = () => ids().forEach((id) => run(actions.toggleFloating(id)));
const enter = (i = 0) => { act(() => { fireEvent.mouseEnter(el(i)); }); tick(); };
const leave = (i = 0) => { act(() => { fireEvent.mouseLeave(el(i)); }); tick(); };
const look = (i = 0) => {
  const { opacity, pointerEvents, translate, transition } = group(i).style;
  return { opacity, pointerEvents, translate, transition };
};
const isShown = (i = 0) => look(i).opacity === '1' && look(i).pointerEvents === 'auto';
const isHidden = (i = 0) => look(i).opacity === '0' && look(i).pointerEvents === 'none';

describe('floating window controls hide like tiled ones', () => {
  it('with the same style, hidden and shown', () => {
    const tiledHidden = look();
    enter();
    const tiledShown = look();
    leave();
    floatBoth();
    expect(look()).toEqual(tiledHidden);
    enter();
    expect(look()).toEqual(tiledShown);
  });

  it('only for the window under the pointer, and the title bar stays', () => {
    floatBoth();
    expect(isHidden(0) && isHidden(1)).toBe(true);
    enter(0);
    expect(isShown(0)).toBe(true);
    expect(isHidden(1)).toBe(true);
    leave(0);
    expect(isHidden(0)).toBe(true);
    expect(el().querySelector('[data-titlebar]').style.opacity).toBe('');
    expect(el().querySelector('[data-window-icon]')).toBeTruthy();
  });

  it('are found by the rule that reveals them for the keyboard', () => {
    expect(group().hasAttribute('data-autohide')).toBe(true);
    floatBoth();
    expect(group().hasAttribute('data-autohide')).toBe(true);
    expect(readFileSync('src/index.css', 'utf8')).toContain('[data-autohide]:has(:focus-visible)');
  });

  // A tap shows the cluster and clicks in one go, so it must not be clickable yet.
  it('take clicks only from the tick after they show', () => {
    floatBoth();
    act(() => { fireEvent.mouseEnter(el()); });
    expect(look().opacity).toBe('1');
    expect(look().pointerEvents).toBe('none');
    tick();
    expect(look().pointerEvents).toBe('auto');
    leave();
    act(() => { fireEvent.mouseEnter(el()); });
    expect(look().pointerEvents).toBe('none');
  });

  it('stay for the whole of a drag, even when the pointer strays', () => {
    floatBoth();
    enter();
    act(() => { fireEvent.pointerDown(control('Return to tiling'), { button: 0, pointerId: 1 }); });
    leave();
    expect(isShown()).toBe(true);
    act(() => { fireEvent.pointerUp(window, { pointerId: 1 }); });
    expect(isHidden()).toBe(true);
  });

  it('stay while the pointer is over the window with the snap picker open, and close it on leaving', () => {
    floatBoth();
    enter();
    act(() => { fireEvent.mouseEnter(control('Maximize / Snap')); });
    tick(800);
    expect(el().querySelector('[data-snap-picker]')).toBeTruthy();
    expect(isShown()).toBe(true);
    // Never having been into the picker must not leave it holding the cluster up.
    leave();
    expect(el().querySelector('[data-snap-picker]')).toBeNull();
    expect(isHidden()).toBe(true);
  });

  it('keep a picker the keyboard is in, wherever the pointer goes', () => {
    floatBoth();
    const max = control('Maximize / Snap');
    act(() => { max.focus(); fireEvent.keyDown(max, { key: 'ArrowDown' }); });
    // Win focuses the first cell a frame later; the fake clock does not drive
    // jsdom's frames, so do the same here.
    act(() => { el().querySelector('[data-snap-picker] button').focus(); });
    enter();
    leave();
    expect(el().querySelector('[data-snap-picker]')).toBeTruthy();
    expect(isShown()).toBe(true);
  });
});
