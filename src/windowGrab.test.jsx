// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent, waitFor } from '@testing-library/react';

import App from './App.jsx';
import { ThemeProvider } from './ThemeContext.jsx';
import { SettingsProvider } from './hooks/useSettings.jsx';
import { store, dispatch, actions } from './kernel/index.js';
import { reducer, initialState } from './kernel/reducer.js';
import { APPS } from './config/apps.js';
import { SN, TB } from './utils/constants.js';

/*
 * A window moves by its grab handle and by nothing else. For a floating window
 * that is the "Return to tiling" button, which still clicks if it did not travel.
 */

let container;

beforeEach(() => {
  localStorage.clear();
  store.replaceState(reducer(initialState, actions.setEnv({ viewport: { w: 1024, h: 768 }, gap: 8 })));
  ({ container } = render(
    <SettingsProvider><ThemeProvider><App /></ThemeProvider></SettingsProvider>,
  ));
  run(actions.closeLauncher());
  run(actions.openWindow(APPS.find((a) => a.id === 'notes'), {}));
  run(actions.toggleFloating(win().id));
});

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.cursorLock;
});

function run(action) { act(() => { dispatch(action); }); }
const win = () => store.getState().windows[0];
const el = () => container.querySelector('[data-window]');
const title = () => el().querySelector('[data-titlebar]');
const toggle = () => el().querySelector('[data-window-action="toggle-float"]');
const lock = () => document.documentElement.dataset.cursorLock;

// jsdom has no PointerEvent, so these are mouse events under the pointer names.
const pointer = (target, type, x, y, init) => act(() => {
  const buttons = type === 'pointerup' ? 0 : 1;
  fireEvent(target, new MouseEvent(type, {
    bubbles: true, button: 0, buttons, clientX: x, clientY: y, ...init,
  }));
});
/** Long enough for framer-motion's frame loop to have seen the pointer. */
const frames = () => act(() => new Promise((resolve) => setTimeout(resolve, 60)));

async function drag(target, from, to) {
  pointer(target, 'pointerdown', from.x, from.y);
  await frames();
  for (const t of [0.5, 1]) {
    pointer(target, 'pointermove', from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t);
    await frames();
  }
  const held = lock();
  pointer(target, 'pointerup', to.x, to.y);
  await frames();
  return held;
}
/** The click a browser sends when the button is let go over what was pressed. */
const click = (target, detail = 1) => act(() => { fireEvent.click(target, { detail }); });

const FROM = { x: 500, y: 300 };
const TO = { x: 420, y: 360 };

describe('floating windows move by the grab handle only', () => {
  it('does not move by the title bar, the cluster or the other buttons', async () => {
    const before = win().b;
    // Notes has a header of its own, which shares the title bar's row.
    const targets = [
      title(),
      el().querySelector('[data-app-header]'),
      title().querySelector('.wc-group'),
      ...[...title().querySelectorAll('button')].filter((b) => b !== toggle()),
    ];
    expect(targets).toHaveLength(6);
    for (const target of targets) expect(target).toBeTruthy();
    for (const target of targets) {
      expect(await drag(target, FROM, TO), 'a drag took hold').toBeUndefined();
      expect(win().b).toEqual(before);
      expect(win().floating).toBe(true);
    }
  });

  it('offers no drag on the title bar', () => {
    expect(title().outerHTML).not.toMatch(/cursor-(grab|grabbing)\b/);
    expect(title().className).toContain('cursor-default');
    expect(title().querySelectorAll('[data-drag-handle]')).toHaveLength(1);
    expect(toggle().hasAttribute('data-drag-handle')).toBe(true);
    expect(toggle().className).toContain('cursor-move');
    expect(toggle().className).toContain('touch-none');
  });

  it('says in a tooltip that the button can be dragged', async () => {
    act(() => { fireEvent.pointerEnter(toggle()); });
    await waitFor(() => expect(document.querySelector('[data-wc-tooltip]').textContent)
      .toBe('Return to tiling, or drag to move it'));
  });

  it('shows no tooltip at any point in a drag, floating or tiled', async () => {
    const tip = () => document.querySelector('[data-wc-tooltip]');
    const rest = () => act(() => new Promise((resolve) => setTimeout(resolve, 450)));
    // The window catching up with the pointer re-enters the button mid-drag.
    const reenter = (target, buttons) => act(() => {
      fireEvent(target, new MouseEvent('pointerout', { bubbles: true, buttons }));
      fireEvent(target, new MouseEvent('pointerover', { bubbles: true, buttons }));
    });
    const check = async (handle) => {
      pointer(handle(), 'pointerdown', FROM.x, FROM.y);
      pointer(handle(), 'pointermove', TO.x, TO.y);
      await frames();
      expect(lock()).toBe('grabbing');
      // With the button reported held, and as a browser may report it: not.
      for (const buttons of [1, 0]) {
        reenter(handle(), buttons);
        await rest();
        expect(tip(), `tooltip mid-drag, buttons ${buttons}`).toBeNull();
      }
      pointer(handle(), 'pointerup', TO.x, TO.y);
      await frames();
      // A resting pointer still gets it.
      reenter(handle(), 0);
      await rest();
      expect(tip()).toBeTruthy();
      act(() => { fireEvent(handle(), new MouseEvent('pointerout', { bubbles: true })); });
    };

    await check(toggle);
    run(actions.toggleFloating(win().id));
    await check(() => el().querySelector('[data-tiled-action="float"]'));
  });

  it('moves by the button, and the click that ends the drag does not tile it', async () => {
    const before = win().b;
    expect(await drag(toggle(), FROM, TO)).toBe('grabbing');
    click(toggle());
    expect(lock()).toBeUndefined();
    expect(win().floating).toBe(true);
    expect(win().sn).toBe(SN.NONE);
    expect(win().b).toEqual({ ...before, x: before.x - 80, y: before.y + 60 });
  });

  it('returns to tiling on a click that barely moved', async () => {
    await drag(toggle(), FROM, { x: FROM.x + 3, y: FROM.y + 2 });
    click(toggle());
    expect(win().floating).toBe(false);
  });

  it('still answers the keyboard after a drag that ended elsewhere', async () => {
    await drag(toggle(), FROM, TO);
    click(toggle(), 0);
    expect(win().floating).toBe(false);
  });

  it('snaps at a screen edge', async () => {
    await drag(toggle(), FROM, { x: 1, y: 400 });
    expect(win().floating).toBe(true);
    expect(win().b).toEqual({ x: 0, y: TB, w: 512, h: 768 - TB });
  });

  it('pulls a snapped window back out', async () => {
    run(actions.snapWindow(win().id, SN.LEFT));
    const snapped = win().b;
    await drag(toggle(), FROM, { x: FROM.x + 100, y: FROM.y });
    expect(win().sn).toBe(SN.NONE);
    // It keeps the size it was snapped to, as a title bar drag did.
    expect(win().b).toEqual({ ...snapped, x: 100 });
  });

  it('leaves a maximised window where it is, with a button that only clicks', async () => {
    run(actions.maximizeWindow(win().id));
    const before = win().b;
    expect(toggle().hasAttribute('data-drag-handle')).toBe(false);
    expect(toggle().className).not.toContain('cursor-move');
    expect(await drag(toggle(), FROM, TO)).toBeUndefined();
    expect(win().sn).toBe(SN.FULL);
    expect(win().b).toEqual(before);
    click(toggle());
    expect(win().floating).toBe(false);
  });

  it('keeps the title bar’s double-click and right-click menu', () => {
    act(() => { fireEvent.doubleClick(title()); });
    expect(win().sn).toBe(SN.FULL);
    act(() => { fireEvent.doubleClick(title()); });
    expect(win().sn).not.toBe(SN.FULL);
    act(() => { fireEvent.contextMenu(title(), { clientX: 100, clientY: 100 }); });
    expect(document.querySelector('[data-menu-item]')).toBeTruthy();
  });
});
