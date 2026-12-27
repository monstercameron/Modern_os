// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent, waitFor } from '@testing-library/react';

import App from './App.jsx';
import { ThemeProvider } from './ThemeContext.jsx';
import { SettingsProvider } from './hooks/useSettings.jsx';
import { store, dispatch, actions } from './kernel/index.js';
import { reducer, initialState } from './kernel/reducer.js';
import { APPS } from './config/apps.js';
import { SN } from './utils/constants.js';
import { placePopup } from './utils/placePopup.js';

/**
 * The snap picker under the maximize button. jsdom lays nothing out, so how it
 * looks and where it lands on screen were also checked in a real browser.
 */

let container;

beforeEach(() => {
  localStorage.clear();
  store.replaceState(reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 })));
  ({ container } = render(
    <SettingsProvider><ThemeProvider><App /></ThemeProvider></SettingsProvider>,
  ));
  run(actions.closeLauncher());
  run(actions.openWindow(APPS.find((a) => a.id === 'notes'), {}));
  run(actions.toggleFloating(win().id));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function run(action) { act(() => { dispatch(action); }); }
const win = () => store.getState().windows[0];
const el = () => container.querySelector('[data-window]');
const max = () => el().querySelector('.wc-group button[aria-label$="/ Snap"]');
const picker = () => el().querySelector('[data-snap-picker]');
const wait = () => el().querySelector('[data-snap-wait]');
const choice = (label) => picker().querySelector(`button[aria-label="${label}"]`);
const tooltip = () => document.querySelector('[data-wc-tooltip]');
const tick = (ms) => act(() => { vi.advanceTimersByTime(ms); });
const rest = () => act(() => {
  fireEvent.pointerEnter(max(), { pointerType: 'mouse' });
  fireEvent.mouseEnter(max());
});
/** Off a control but still on its window, which leaving for nowhere is not. */
const moveOff = (node) => act(() => { fireEvent.mouseLeave(node, { relatedTarget: el() }); });

/** Down on the maximize button, then wait for the focus a frame later. */
async function openByKey() {
  act(() => { max().focus(); fireEvent.keyDown(max(), { key: 'ArrowDown' }); });
  await waitFor(() => expect(picker().contains(document.activeElement)).toBe(true));
}
const press = (key) => act(() => { fireEvent.keyDown(document.activeElement, { key }); });
const focused = () => document.activeElement.getAttribute('aria-label');

describe('snap picker', () => {
  it('offers every layout, in the same order, each named', async () => {
    await openByKey();
    expect(picker().getAttribute('role')).toBe('group');
    expect(picker().getAttribute('aria-label')).toBe('Snap layouts');
    expect([...picker().querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))).toEqual([
      'Full', 'Left', 'Right', 'Top', 'Bottom',
      'Top Left', 'Top Right', 'Bottom Left', 'Bottom Right',
    ]);
    // The picture repeats the name, so it is not read out.
    expect(picker().querySelectorAll('.snap-screen[aria-hidden="true"]')).toHaveLength(9);
  });

  it.each([
    ['Full', SN.FULL], ['Left', SN.LEFT], ['Right', SN.RIGHT], ['Top', SN.TOP], ['Bottom', SN.BOTTOM],
  ])('%s snaps the window there', async (label, sn) => {
    await openByKey();
    act(() => { fireEvent.click(choice(label)); });
    expect(win().sn).toBe(sn);
  });

  it.each([
    ['Top Left', 0], ['Top Right', 1], ['Bottom Left', 2], ['Bottom Right', 3],
  ])('%s snaps the window to that quarter', async (label, quad) => {
    await openByKey();
    act(() => { fireEvent.click(choice(label)); });
    expect(win().sn).toBe(SN.QUAD);
    expect(win().quad).toBe(quad);
  });

  it('is laid out as a map of the screen', async () => {
    await openByKey();
    const at = (label) => `${choice(label).style.gridRow},${choice(label).style.gridColumn}`;
    expect([
      ['Top Left', 'Top', 'Top Right'],
      ['Left', 'Full', 'Right'],
      ['Bottom Left', 'Bottom', 'Bottom Right'],
    ].map((row) => row.map(at))).toEqual([
      ['1,1', '1,2', '1,3'],
      ['2,1', '2,2', '2,3'],
      ['3,1', '3,2', '3,3'],
    ]);
  });

  it('opens on Full, and the arrows walk the map without falling off it', async () => {
    await openByKey();
    expect(focused()).toBe('Full');
    press('ArrowLeft');
    expect(focused()).toBe('Left');
    press('ArrowLeft');
    expect(focused()).toBe('Left');
    press('ArrowUp');
    expect(focused()).toBe('Top Left');
    press('ArrowRight');
    press('ArrowRight');
    expect(focused()).toBe('Top Right');
    press('ArrowDown');
    press('ArrowDown');
    expect(focused()).toBe('Bottom Right');
  });

  it('closes on Escape and hands the keyboard back', async () => {
    await openByKey();
    press('ArrowRight');
    press('Escape');
    expect(picker()).toBeNull();
    expect(document.activeElement).toBe(max());
  });

  it('closes when the keyboard leaves it', async () => {
    await openByKey();
    act(() => { el().querySelector('.wc-group button[aria-label="Close"]').focus(); });
    expect(picker()).toBeNull();
  });
});

describe('resting the pointer on maximize', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    act(() => { fireEvent.mouseEnter(el()); });
  });

  it('shows the wait, then the picker in its place after 800ms', () => {
    rest();
    expect(wait().getAttribute('aria-hidden')).toBe('true');
    expect(picker()).toBeNull();
    tick(799);
    expect(picker()).toBeNull();
    tick(1);
    expect(wait()).toBeNull();
    expect(picker()).toBeTruthy();
  });

  it('opens nothing if the pointer leaves first', () => {
    rest();
    tick(400);
    moveOff(max());
    tick(800);
    expect(wait()).toBeNull();
    expect(picker()).toBeNull();
  });

  it('does not put the wait back over an open picker', () => {
    rest();
    tick(800);
    moveOff(max());
    rest();
    expect(picker()).toBeTruthy();
    expect(wait()).toBeNull();
  });

  it('raises no tooltip to compete with the popup', () => {
    rest();
    tick(400);
    expect(tooltip()).toBeNull();
    tick(400);
    expect(tooltip()).toBeNull();
  });

  it('closes a moment after the pointer leaves the picker', () => {
    rest();
    tick(800);
    act(() => { fireEvent.mouseEnter(picker()); });
    moveOff(picker());
    expect(picker()).toBeTruthy();
    tick(50);
    expect(picker()).toBeNull();
  });
});

describe('where the picker lands', () => {
  const view = { width: 1000, height: 700 };
  const size = { width: 180, height: 140 };
  const anchor = (left, top) => ({ left, top, width: 120, bottom: top + 30 });

  it('is centred under the controls', () => {
    expect(placePopup(anchor(400, 100), size, view)).toEqual({ left: 370, above: false });
  });

  it('slides to stay on screen at either side', () => {
    expect(placePopup(anchor(-20, 100), size, view).left).toBe(8);
    expect(placePopup(anchor(900, 100), size, view).left).toBe(812);
  });

  it('goes above only when there is no room below and there is above', () => {
    expect(placePopup(anchor(400, 600), size, view).above).toBe(true);
    expect(placePopup(anchor(400, 60), size, { width: 1000, height: 150 }).above).toBe(false);
  });
});
