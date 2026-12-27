// @vitest-environment jsdom
import React from 'react';
import { flushSync } from 'react-dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent, waitFor } from '@testing-library/react';

import App from './App.jsx';
import { ThemeProvider } from './ThemeContext.jsx';
import { SettingsProvider } from './hooks/useSettings.jsx';
import { store, dispatch, actions } from './kernel/index.js';
import { reducer, initialState } from './kernel/reducer.js';
import { APPS } from './config/apps.js';

/*
 * Once a gesture is over, a window is drawn on its own rectangle: nothing of the
 * drag is left on it as a translate. framer only hears of a release it is told
 * about, so the cases here are the ones where it is not told.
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

afterEach(async () => {
  // A drag left running holds framer's page-wide lock into the next test.
  pointer(window, 'pointerup', 0, 0);
  await frames();
  cleanup();
  vi.restoreAllMocks();
  delete document.documentElement.dataset.cursorLock;
});

function run(action) { act(() => { dispatch(action); }); }
const win = () => store.getState().windows[0];
const el = () => container.querySelector('[data-window]');
const toggle = () => el().querySelector('[data-window-action="toggle-float"]');

// jsdom has no PointerEvent, so these are mouse events under the pointer names.
const pointer = (target, type, x, y, buttons = type === 'pointerup' ? 0 : 1) => act(() => {
  fireEvent(target, new MouseEvent(type, { bubbles: true, button: 0, buttons, clientX: x, clientY: y }));
});
/** Long enough for framer-motion's frame loop to have seen the pointer. */
const frames = () => act(() => new Promise((resolve) => setTimeout(resolve, 60)));

const drawn = () => {
  const { left, top, width, height, transform } = el().style;
  return { left, top, width, height, transform };
};
const layout = () => {
  const { x, y, w, h } = win().b;
  return { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, transform: 'none' };
};
/** On its rectangle, and still there once a hover has made it draw again. */
async function settled() {
  const there = () => waitFor(() => expect(drawn()).toEqual(layout()), { timeout: 4000 });
  await there();
  act(() => { fireEvent.mouseOver(el()); });
  await frames();
  await there();
}

/*
 * A real event lets React render between two of its listeners; one dispatched
 * from a script does not. framer's release is a later listener than ours, so
 * that order is what decides whether it sees the drag begin again.
 */
function renderBetweenListeners() {
  const add = window.addEventListener.bind(window);
  const remove = window.removeEventListener.bind(window);
  const wrapped = new Map();
  vi.spyOn(window, 'addEventListener').mockImplementation((type, fn, options) => {
    if (type !== 'pointerup') return add(type, fn, options);
    wrapped.set(fn, (e) => { fn(e); flushSync(() => {}); });
    return add(type, wrapped.get(fn), options);
  });
  vi.spyOn(window, 'removeEventListener').mockImplementation(
    (type, fn, options) => remove(type, (type === 'pointerup' && wrapped.get(fn)) || fn, options),
  );
}

/** Press the grab handle and carry the window, leaving the button held. */
async function carry() {
  pointer(toggle(), 'pointerdown', 500, 300);
  await frames();
  for (const [x, y] of [[560, 320], [640, 360]]) {
    pointer(window, 'pointermove', x, y);
    await frames();
  }
  expect(el().style.transform).toContain('translate');
}
/** A whole click: the press, the release and the click that follows them. */
async function clickToggle() {
  pointer(toggle(), 'pointerdown', 640, 360);
  await frames();
  pointer(toggle(), 'pointerup', 640, 360);
  act(() => { fireEvent.click(toggle(), { detail: 1 }); });
  await frames();
}

// Real springs, waited out: a busy machine needs longer than the default.
describe('a window is left on its own rectangle', { timeout: 20000 }, () => {
  it('when the release never arrives: the drag ends at the next bare move', async () => {
    const before = win().b;
    await carry();
    pointer(window, 'pointermove', 660, 370, 0);
    await frames();
    pointer(window, 'pointermove', 100, 100, 0);
    await frames();

    await settled();
    // Dropped where it was last carried, not where the empty pointer went.
    expect([win().b.x - before.x, win().b.y - before.y]).toEqual([140, 60]);
    expect(document.documentElement.dataset.cursorLock).toBeUndefined();
  });

  it('when the release never arrives and the window is then re-tiled', async () => {
    renderBetweenListeners();
    await carry();
    pointer(window, 'pointermove', 640, 360, 0);
    await frames();
    await clickToggle();

    expect(win().floating).toBe(false);
    await settled();
  });

  it('when the next thing heard is another press', async () => {
    renderBetweenListeners();
    await carry();
    await clickToggle();

    await settled();
  });

  it('when the press that follows a lost release drags too', async () => {
    renderBetweenListeners();
    await carry();
    // The first drag reports its end after this one has started.
    await carry();
    pointer(window, 'pointerup', 640, 360);
    await frames();

    await settled();
  });

  it('when the page loses focus mid-drag', async () => {
    await carry();
    act(() => { fireEvent.blur(window); });
    await frames();

    await settled();
    expect(document.documentElement.dataset.cursorLock).toBeUndefined();
  });

  it('when it is tiled with the button still held', async () => {
    await carry();
    run(actions.toggleFloating(win().id));
    await frames();

    await settled();
    pointer(window, 'pointerup', 640, 360);
    await frames();
    await settled();
  });
});
