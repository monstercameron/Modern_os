// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';

import App from '../../App.jsx';
import { ThemeProvider } from '../../ThemeContext.jsx';
import { SettingsProvider } from '../../hooks/useSettings.jsx';
import { store, dispatch, actions, select } from '../../kernel/index.js';
import { reducer, initialState } from '../../kernel/reducer.js';
import * as bsp from '../../kernel/layout/bsp.js';
import { APPS } from '../../config/apps.js';

/** Dragging tiles into, about and out of the focus view's middle, on screen. */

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

// jsdom has no PointerEvent, so mouse events stand in for pointer ones.
const pointer = (target, type, point, buttons = type === 'pointerup' ? 0 : 1) => act(() => {
  fireEvent(target, new MouseEvent(type, {
    bubbles: true, cancelable: true, button: 0, buttons, clientX: point.x, clientY: point.y,
  }));
});

const wait = (ms) => act(() => new Promise((resolve) => { setTimeout(resolve, ms); }));

afterEach(async () => {
  // Ends any gesture a test left open.
  pointer(window, 'pointerdown', { x: 0, y: 0 });
  // A release that no click followed stops watching for one a tick later.
  await wait(0);
  cleanup();
});

const run = (action) => act(() => { dispatch(action); });
const open = (id) => {
  run(actions.openWindow(APPS.find((a) => a.id === id), {}));
  return store.getState().activeId;
};
const el = (id) => container.querySelector(`[data-window-id="${id}"]`);
const $ = (selector) => document.querySelector(selector);
const thumb = (id) => el(id).querySelector('[data-focus-thumb]');
const control = (id, name) => el(id).querySelector(`[data-tiled-action="${name}"]`);
const centre = () => bsp.ids(store.getState().focusViews[1].centre);
const slotOf = (id) => select.focusPlaces(store.getState()).get(id).slot;
const at = (id, fx = 0.5, fy = 0.5) => {
  const r = slotOf(id);
  return { x: r.x + r.w * fx, y: r.y + r.h * fy };
};
const click = (node) => act(() => { fireEvent.click(node, { detail: 1 }); });
const key = (target, options) => act(() => { fireEvent.keyDown(target, options); });
const chord = (target = window) => key(target, {
  key: 'Enter', code: 'Enter', ctrlKey: true, shiftKey: true, altKey: true,
});
const said = () => container.querySelector('[data-announcer]').textContent;
const dragging = () => !!$('[data-tile-drag]');

/** terminal, notes and calculator in focus view, calculator in the middle. */
const view = () => {
  const ids = { terminal: open('terminal'), notes: open('notes'), calc: open('calculator') };
  run(actions.setFocusView(true));
  return ids;
};

/** Press `node`, travel to `to`, and report nothing more. */
const dragTo = (node, to, from = { x: 5, y: 500 }) => {
  pointer(node, 'pointerdown', from);
  pointer(window, 'pointermove', { x: from.x + 10, y: from.y });
  pointer(window, 'pointermove', to);
};
/** A release, and the click a browser sends after it. */
const release = (node, point) => {
  pointer(window, 'pointerup', point);
  if (node.isConnected) click(node);
};

describe('dragging a small tile onto the middle', () => {
  it('previews the split, keeps it on release, and remounts nothing', async () => {
    const { terminal, calc } = view();
    const surfaces = [terminal, calc].map((id) => el(id).querySelector('[data-app-surface]'));
    const field = el(terminal).querySelector('[data-window-body] input');
    fireEvent.change(field, { target: { value: 'half a command' } });
    const to = at(calc, 0.9);
    const handle = thumb(terminal);

    dragTo(handle, to);
    expect(el(terminal).style.opacity).toBe('0');
    expect($('[data-drag-chip]').textContent).toContain('Terminal');
    expect($('[data-drop-slot]').textContent).toContain('Terminal');
    expect(parseFloat($('[data-drop-slot]').style.left)).toBeGreaterThan(slotOf(calc).x);
    // Nothing has happened yet.
    expect(centre()).toEqual([calc]);

    release(handle, to);
    expect(dragging()).toBe(false);
    expect(centre()).toEqual([calc, terminal]);
    expect(store.getState().activeId).toBe(terminal);
    expect(slotOf(terminal).x).toBeGreaterThan(slotOf(calc).x);
    expect(thumb(terminal)).toBeNull();
    for (const id of [terminal, calc]) {
      expect(el(id).hasAttribute('data-focus-centre')).toBe(true);
      expect(el(id).querySelector('[data-window-body]').closest('[inert]')).toBeNull();
    }
    [terminal, calc].forEach((id, i) => {
      expect(el(id).querySelector('[data-app-surface]')).toBe(surfaces[i]);
    });
    expect(el(terminal).querySelector('[data-window-body] input')).toBe(field);
    expect(field.value).toBe('half a command');
    expect(said()).toContain('Terminal added to the center');
    // Once the drag has settled, the two have a divider to size them by.
    await wait(400);
    expect(container.querySelectorAll('[data-tile-gutter]')).toHaveLength(1);
  });

  it('replaces the tile it is let go on the middle of', () => {
    const { terminal, calc } = view();
    const to = at(calc);
    const handle = thumb(terminal);
    dragTo(handle, to);
    expect($('[data-drop-stack]').textContent).toBe('Replace');
    release(handle, to);
    expect(centre()).toEqual([terminal]);
    expect(thumb(calc)).not.toBeNull();
  });

  it('is still a click when the pointer only wobbled', () => {
    const { terminal } = view();
    const handle = thumb(terminal);
    pointer(handle, 'pointerdown', { x: 100, y: 100 });
    pointer(window, 'pointermove', { x: 109, y: 103 });
    release(handle, { x: 109, y: 103 });
    expect(centre()).toEqual([terminal]);
    expect(dragging()).toBe(false);
  });

  it('is cancelled by Escape, and the click that follows does nothing', () => {
    const { terminal, calc } = view();
    const to = at(calc, 0.9);
    const handle = thumb(terminal);
    dragTo(handle, to);
    key(window, { key: 'Escape' });
    expect(dragging()).toBe(false);
    expect(el(terminal).style.opacity).not.toBe('0');
    release(handle, to);
    expect(centre()).toEqual([calc]);
  });

  it.each([
    ['a release it never hears of', () => pointer(window, 'pointermove', { x: 300, y: 300 }, 0)],
    ['a cancelled pointer', () => pointer(window, 'pointercancel', { x: 300, y: 300 })],
    ['the window losing focus', () => act(() => { fireEvent.blur(window); })],
    ['the view being left', () => run(actions.setFocusView(false))],
  ])('is not left in hand by %s', (_, lose) => {
    const { terminal, calc } = view();
    const to = at(calc, 0.9);
    dragTo(thumb(terminal), to);
    lose();
    expect(dragging()).toBe(false);
    expect(document.documentElement.dataset.cursorLock).toBeUndefined();
    expect(el(terminal).style.opacity).not.toBe('0');
    pointer(window, 'pointerup', to);
    expect(el(calc).hasAttribute('data-window')).toBe(true);
    expect(store.getState().focusViews[1]?.centre ?? { type: 'leaf' }).toHaveProperty('type', 'leaf');
  });
});

describe('a tile sharing the middle', () => {
  /** calculator and terminal sharing it, side by side. */
  const shared = () => {
    const ids = view();
    run(actions.placeInFocus(ids.terminal, ids.calc, 'right'));
    return ids;
  };

  it('goes back to the ring when dragged out by its grab button', () => {
    const { terminal, calc, notes } = shared();
    const to = at(notes);
    const handle = control(terminal, 'float');
    expect(handle.hasAttribute('data-drag-handle')).toBe(true);
    dragTo(handle, to, at(terminal, 0.5, 0.02));
    expect($('[data-drag-chip]').textContent).toContain('to the ring');
    release(handle, to);
    expect(centre()).toEqual([calc]);
    expect(thumb(terminal)).not.toBeNull();
    expect(store.getState().windows.find((w) => w.id === terminal).floating).toBeFalsy();
    expect(said()).toContain('Terminal sent to the ring');
  });

  it('has a button that sends it back, gone once it is alone', () => {
    const { terminal, calc } = shared();
    expect(control(calc, 'ring').getAttribute('aria-label')).toBe('Send to the ring');
    click(control(terminal, 'ring'));
    expect(centre()).toEqual([calc]);
    expect(store.getState().activeId).toBe(calc);
    expect(control(calc, 'ring')).toBeNull();
  });

  it('still floats on a plain click of the grab button', () => {
    const { terminal } = shared();
    const handle = control(terminal, 'float');
    pointer(handle, 'pointerdown', { x: 100, y: 100 });
    release(handle, { x: 100, y: 100 });
    expect(store.getState().windows.find((w) => w.id === terminal).floating).toBe(true);
  });

  it('is not there when the view is left, and is again on return', () => {
    const { terminal, calc } = shared();
    run(actions.setFocusView(false));
    expect(container.querySelectorAll('[data-focus-centre]')).toHaveLength(0);
    run(actions.setFocusView(true));
    expect(centre()).toEqual([calc, terminal]);
  });
});

describe('without dragging', () => {
  const item = (label) => [...document.querySelectorAll('[role="menuitem"]')]
    .find((node) => node.textContent.includes(label));
  const menu = (node) => act(() => { fireEvent.contextMenu(node, { clientX: 50, clientY: 50 }); });

  it('adds and removes from a tile\'s menu', () => {
    const { terminal, calc } = view();
    menu(thumb(terminal));
    expect(item('Send to ring')).toBeUndefined();
    click(item('Add to center'));
    expect(centre()).toEqual([calc, terminal]);

    menu(el(terminal).querySelector('[data-tiled-controls]'));
    expect(item('Add to center')).toBeUndefined();
    click(item('Send to ring'));
    expect(centre()).toEqual([calc]);
  });

  it('adds the small tile Tab is on, and sends the one in use back, by one chord', () => {
    const { terminal, calc } = view();
    act(() => { thumb(terminal).focus(); });
    chord(thumb(terminal));
    expect(centre()).toEqual([calc, terminal]);
    expect(store.getState().activeId).toBe(terminal);

    act(() => { el(terminal).focus(); });
    chord();
    expect(centre()).toEqual([calc]);
    // One always stays.
    chord();
    expect(centre()).toEqual([calc]);
  });
});

describe('scroll positions across moves in the view', () => {
  /** An app\'s scroller, which jsdom lacks: a position past `max` is cut short. */
  const scroller = (id) => {
    const node = document.createElement('div');
    let top = 0;
    node.max = 1000;
    Object.defineProperty(node, 'scrollTop', {
      get: () => Math.min(top, node.max),
      // Read back cut short, and stays cut when the box shrinks again.
      set: (value) => { top = Math.min(value, node.max); },
    });
    Object.defineProperty(node, 'scrollLeft', { get: () => 0, set: () => {} });
    el(id).querySelector('[data-window-body]').appendChild(node);
    return node;
  };
  // What a browser does to the position when the box grows.
  const grow = (node) => { node.max = 0; node.scrollTop = 0; };
  const shrink = (node) => { node.max = 1000; };
  const rest = () => wait(200);

  beforeEach(() => { document.documentElement.style.setProperty('--motion-speed', '0'); });
  afterEach(() => { document.documentElement.style.removeProperty('--motion-speed'); });

  it('puts back a place that a move cut short, unless it was scrolled since', async () => {
    const { terminal, calc } = view();
    run(actions.placeInFocus(terminal, calc, 'bottom'));
    await rest();
    const list = scroller(terminal);
    list.scrollTop = 134;

    run(actions.sendToFocusRing(terminal));
    grow(list);
    await rest();
    expect(list.scrollTop).toBe(0);
    run(actions.placeInFocus(terminal, calc, 'bottom'));
    shrink(list);
    await rest();
    expect(list.scrollTop).toBe(134);

    list.scrollTop = 40;
    run(actions.sendToFocusRing(terminal));
    await rest();
    run(actions.placeInFocus(terminal, calc, 'right'));
    await rest();
    expect(list.scrollTop).toBe(40);

    // Leaving, where the tiled box is too big for it, and coming back.
    run(actions.setFocusView(false));
    grow(list);
    await rest();
    run(actions.setFocusView(true));
    shrink(list);
    await rest();
    expect(list.scrollTop).toBe(40);
  });
});
