// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent, waitFor } from '@testing-library/react';

import App from '../../App.jsx';
import { ThemeProvider } from '../../ThemeContext.jsx';
import { SettingsProvider } from '../../hooks/useSettings.jsx';
import { store, dispatch, actions } from '../../kernel/index.js';
import { reducer, initialState } from '../../kernel/reducer.js';
import { APPS } from '../../config/apps.js';
import { beginLiveResize } from './liveResize.js';

/** Stacked window tiles on screen: the side rail, and what stays mounted. */

let container;

beforeEach(() => {
  store.replaceState(reducer(initialState, actions.setEnv({
    viewport: { w: 1400, h: 900 }, gap: 8,
  })));
  ({ container } = render(
    <SettingsProvider>
      <ThemeProvider>
        <App />
      </ThemeProvider>
    </SettingsProvider>,
  ));
});

afterEach(cleanup);

const run = (action) => act(() => { dispatch(action); });
const open = (id) => {
  run(actions.openWindow(APPS.find((a) => a.id === id), {}));
  return store.getState().activeId;
};
const el = (id) => container.querySelector(`[data-window-id="${id}"]`);
const strips = () => container.querySelectorAll('[data-stack-strip]');
const click = (node) => act(() => { fireEvent.click(node); });

/** terminal, notes and calculator, the first two stacked with notes on top. */
const stacked = () => {
  const ids = { terminal: open('terminal'), notes: open('notes'), calc: open('calculator') };
  run(actions.stackWindows(ids.notes, ids.terminal));
  return ids;
};

describe('a stacked window tile', () => {
  it('shows one window, keeps the other mounted and hidden, and has one rail', () => {
    const { terminal, notes, calc } = stacked();
    expect(el(terminal).style.visibility).toBe('hidden');
    expect(el(notes).style.visibility).not.toBe('hidden');
    expect(el(calc).style.visibility).not.toBe('hidden');
    expect(strips()).toHaveLength(1);
    expect(el(notes).contains(strips()[0])).toBe(true);
    expect(container.querySelectorAll('[data-stack-pip]')).toHaveLength(2);
  });

  it('cycles from the rail without remounting an app', () => {
    const { terminal, notes } = stacked();
    const body = el(terminal).querySelector('[data-app-surface]');

    click(strips()[0].querySelector('[data-stack-next]'));
    expect(store.getState().activeId).toBe(terminal);
    expect(el(terminal).style.visibility).not.toBe('hidden');
    expect(el(notes).style.visibility).toBe('hidden');
    expect(el(terminal).querySelector('[data-app-surface]')).toBe(body);

    click(strips()[0].querySelector('[data-stack-next]'));
    expect(store.getState().activeId).toBe(notes);
  });

  it('jumps to a window by its dot', () => {
    const { terminal } = stacked();
    click(container.querySelector(`[data-stack-pip="${terminal}"]`));
    expect(store.getState().activeId).toBe(terminal);
    expect(container.querySelector(`[data-stack-pip="${terminal}"]`).getAttribute('aria-current'))
      .toBe('true');
  });

  it('brings a buried window up when the taskbar focuses it', () => {
    const { terminal } = stacked();
    const button = [...container.querySelectorAll('.wc-pill')].find((b) => b.textContent === 'Terminal');
    click(button);
    expect(store.getState().activeId).toBe(terminal);
    expect(el(terminal).style.visibility).not.toBe('hidden');
  });

  it('unstacks from the rail', () => {
    const { terminal, notes } = stacked();
    click(strips()[0].querySelector('[data-stack-unstack]'));
    expect(strips()).toHaveLength(0);
    for (const id of [terminal, notes]) expect(el(id).style.visibility).not.toBe('hidden');
    expect(store.getState().activeId).toBe(notes);
  });

  it('takes no room from the window, and names each dot in a themed tooltip', () => {
    const { terminal, notes } = stacked();
    expect(el(notes).querySelector('[data-window-body]').parentElement.getAttribute('style'))
      .toBeNull();
    expect(el(notes).querySelector('[data-tiled-controls]').style.right).toBe('');
    // No native title box: the dots use the window controls' own tooltip.
    const dot = container.querySelector(`[data-stack-pip="${terminal}"]`);
    expect(dot.classList.contains('wc-btn')).toBe(true);
    expect(dot.hasAttribute('title')).toBe(false);
  });

  it('drops the rail while the window is fullscreen', () => {
    const { notes } = stacked();
    run(actions.maximizeWindow(notes));
    expect(strips()).toHaveLength(0);
    run(actions.unmaximizeWindow(notes));
    expect(strips()).toHaveLength(1);
  });
});

describe('window animation', () => {
  const left = (id) => Math.round(Number.parseFloat(el(id).style.left));

  it('still animates after a press on the grab handle that never dragged', async () => {
    const id = open('terminal');
    run(actions.toggleFloating(id));
    // Let it land first: an animation still running would hide the bug.
    await waitFor(() => expect(left(id)).toBe(store.getState().windows[0].b.x), { timeout: 4000 });
    await act(() => new Promise((resolve) => setTimeout(resolve, 500)));
    const handle = el(id).querySelector('[data-drag-handle]');
    act(() => {
      fireEvent.pointerDown(handle, { button: 0, clientX: 600, clientY: 200 });
      fireEvent.pointerUp(handle, { button: 0, clientX: 600, clientY: 200 });
    });
    run(actions.snapWindow(id, 'LEFT'));
    await waitFor(() => expect(left(id)).toBe(0), { timeout: 4000 });
    // Twice: a late completion from the move above can write the first position
    // in by hand, which looks right even with animation stuck off.
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
    run(actions.snapWindow(id, 'RIGHT'));
    const right = store.getState().windows[0].b.x;
    expect(right).toBeGreaterThan(0);
    await waitFor(() => expect(left(id)).toBe(right), { timeout: 4000 });
  });

  it('follows a divider without easing while one is held', async () => {
    open('terminal');
    const id = open('notes');
    const release = beginLiveResize();
    const before = left(id);
    run(actions.setSplitRatio(1, '', 0.3));
    const target = store.getState().windows.find((w) => w.id === id).b.x;
    expect(target).not.toBe(before);
    // Well inside the time a spring would still be travelling.
    await waitFor(() => expect(left(id)).toBe(target), { timeout: 100, interval: 10 });
    act(release);
  });
});
