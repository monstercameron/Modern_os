// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';

import App from './App.jsx';
import { ThemeProvider } from './ThemeContext.jsx';
import { SettingsProvider } from './hooks/useSettings.jsx';
import { store, dispatch, actions, select } from './kernel/index.js';
import { reducer, initialState } from './kernel/reducer.js';
import { APPS } from './config/apps.js';

/*
 * A resize, of a window's edge or of the divider between two tiles, lasts as
 * long as the pointer that began it is held: no longer when the page is never
 * told of the release, and not at all for a tap.
 */

let container;

beforeEach(() => {
  localStorage.clear();
  store.replaceState(reducer(initialState, actions.setEnv({ viewport: { w: 1024, h: 768 }, gap: 8 })));
  ({ container } = render(
    <SettingsProvider><ThemeProvider><App /></ThemeProvider></SettingsProvider>,
  ));
  run(actions.closeLauncher());
});

afterEach(() => {
  pointer(window, 'pointerup', 0, 0);
  cleanup();
  vi.restoreAllMocks();
  delete document.documentElement.dataset.cursorLock;
});

function run(action) { act(() => { dispatch(action); }); }
const open = (id) => run(actions.openWindow(APPS.find((a) => a.id === id), {}));
const openFloating = () => {
  open('notes');
  run(actions.toggleFloating(store.getState().windows[0].id));
};
const bounds = () => ({ ...store.getState().windows[0].b });
const handle = (position) => container.querySelector(`[data-resize-handle="${position}"]`);
const lock = () => document.documentElement.dataset.cursorLock;

// jsdom has no PointerEvent, so these are mouse events under the pointer names,
// with the pointer's own fields added.
const pointer = (target, type, x, y, { buttons = type === 'pointerup' ? 0 : 1, ...more } = {}) => act(() => {
  const event = new MouseEvent(type, {
    bubbles: true, cancelable: true, button: 0, buttons, clientX: x, clientY: y,
  });
  for (const [key, value] of Object.entries({ pointerId: 1, ...more })) {
    Object.defineProperty(event, key, { value });
  }
  fireEvent(target, event);
});
const touch = { pointerType: 'touch' };

/** Press the right edge and pull it 60px out, leaving the pointer held. */
function pull(more) {
  pointer(handle('e'), 'pointerdown', 500, 300, more);
  pointer(window, 'pointermove', 560, 300, more);
}
/** A bare pointer travelling afterwards must move nothing. */
function expectOver(expected) {
  pointer(window, 'pointermove', 700, 450);
  expect(bounds()).toEqual(expected);
  expect(lock()).toBeUndefined();
}

describe('resizing a floating window by its edge', () => {
  let before;
  beforeEach(() => {
    openFloating();
    before = bounds();
  });
  const pulled = () => ({ ...before, w: before.w + 60 });

  it('follows the pointer and ends on release', () => {
    pull();
    expect(bounds()).toEqual(pulled());
    expect(lock()).toBe('ew-resize');
    pointer(window, 'pointerup', 560, 300);
    expectOver(pulled());
  });

  it('ends at the next bare move when the release never arrives', () => {
    pull();
    pointer(window, 'pointermove', 620, 330, { buttons: 0 });
    expectOver(pulled());
  });

  it('ends when the page loses focus', () => {
    pull();
    act(() => { fireEvent.blur(window); });
    pointer(window, 'pointermove', 640, 300);
    expectOver(pulled());
  });

  it('ends at the next press when that is the first thing heard', () => {
    pull();
    pointer(document.body, 'pointerdown', 100, 100);
    pointer(window, 'pointermove', 140, 140);
    expectOver(pulled());
  });

  it('ends when the browser takes the touch away', () => {
    pull(touch);
    pointer(window, 'pointercancel', 0, 0, { ...touch, buttons: 0 });
    pointer(window, 'pointermove', 640, 300, touch);
    expectOver(pulled());
  });

  it('is driven and ended by its own pointer only', () => {
    pull(touch);
    const other = { ...touch, pointerId: 2, isPrimary: false };
    pointer(document.body, 'pointerdown', 100, 100, other);
    pointer(window, 'pointermove', 40, 40, other);
    pointer(window, 'pointerup', 40, 40, other);
    expect(bounds()).toEqual(pulled());
    pointer(window, 'pointermove', 580, 300, touch);
    expect(bounds().w).toBe(before.w + 80);
  });

  it('is not begun by a tap that wobbles', () => {
    pointer(handle('e'), 'pointerdown', 500, 300, touch);
    pointer(window, 'pointermove', 503, 302, touch);
    pointer(window, 'pointerup', 503, 302, touch);
    expectOver(before);
  });

  it('is over once the window is tiled', () => {
    pull();
    run(actions.toggleFloating(store.getState().windows[0].id));
    expect(lock()).toBeUndefined();
    const tiled = bounds();
    pointer(window, 'pointermove', 640, 300);
    expect(bounds()).toEqual(tiled);
  });

  it('leaves the handle on the edge it resizes', async () => {
    // framer's drag, which handles once had, moves on its own frame loop.
    const frames = () => act(() => new Promise((resolve) => setTimeout(resolve, 60)));
    pointer(handle('e'), 'pointerdown', 500, 300);
    for (const x of [530, 560]) {
      pointer(window, 'pointermove', x, 300);
      await frames();
    }
    pointer(window, 'pointerup', 560, 300);
    await frames();
    expect(handle('e').style.transform).toBe('');
  });

  // Browsers move a fingertip onto a target near it.
  it('ignores a touch moved onto a top handle from the title bar', () => {
    vi.spyOn(handle('n'), 'getBoundingClientRect')
      .mockReturnValue({ left: 100, right: 700, top: 100, bottom: 104 });
    pointer(handle('n'), 'pointerdown', 300, 112, touch);
    expect(lock()).toBeUndefined();
    pointer(handle('n'), 'pointerdown', 300, 102, touch);
    expect(lock()).toBe('ns-resize');
  });

  it('keeps the handles clear of the title bar where the pointer is a finger', () => {
    for (const position of ['n', 'ne', 'nw']) {
      expect(handle(position).className).toContain('pointer-coarse:hidden');
    }
    for (const position of ['e', 'w']) {
      expect(handle(position).className).toContain('pointer-coarse:top-14');
    }
  });
});

describe('dragging the divider between two tiles', () => {
  it('ends when the page loses focus', () => {
    open('notes');
    open('calculator');
    const gutter = container.querySelector('[data-tile-gutter]');
    const split = () => select.tileSplits(store.getState())[0].ratio;
    const along = (n) => (gutter.dataset.tileGutter === 'v' ? [n, 0] : [0, n]);

    pointer(gutter, 'pointerdown', ...along(400));
    pointer(window, 'pointermove', ...along(460));
    const dragged = split();
    expect(dragged).toBeGreaterThan(0.5);

    act(() => { fireEvent.blur(window); });
    expect(lock()).toBeUndefined();
    expect(gutter.dataset.dragging).toBe('false');
    pointer(window, 'pointermove', ...along(520));
    expect(split()).toBe(dragged);
  });
});
