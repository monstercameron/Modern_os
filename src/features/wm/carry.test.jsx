// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent, waitFor } from '@testing-library/react';

import App from '../../App.jsx';
import { ThemeProvider } from '../../ThemeContext.jsx';
import { SettingsProvider } from '../../hooks/useSettings.jsx';
import { store, dispatch, actions, select } from '../../kernel/index.js';
import { reducer, initialState } from '../../kernel/reducer.js';
import { APPS } from '../../config/apps.js';
import { TB } from '../../utils/constants.js';
import { HOVER_DELAY, carriedId } from './carry.js';

/*
 * Dragging a window onto the taskbar's workspace buttons: resting on one brings
 * that workspace up with the window in hand, and the release places it there.
 */

/** Where the stubbed hit test below finds each button. */
const button = (workspace) => ({ x: 100 + workspace * 30, y: 20 });

let container;

beforeEach(() => {
  localStorage.clear();
  store.replaceState(reducer(initialState, actions.setEnv({ viewport: { w: 1024, h: 768 }, gap: 8 })));
  // jsdom lays nothing out, so it cannot say what is under a point.
  document.elementFromPoint = (x, y) => (y < TB
    ? document.querySelector(`[data-taskbar] [data-workspace="${(x - 100) / 30}"]`)
    : null);
  ({ container } = render(
    <SettingsProvider><ThemeProvider><App /></ThemeProvider></SettingsProvider>,
  ));
  run(actions.closeLauncher());
});

afterEach(async () => {
  // Ends any gesture a test left open.
  pointer(window, 'pointerdown', { x: 0, y: 300 });
  pointer(window, 'pointerup', { x: 0, y: 300 });
  await wait(60);
  cleanup();
  delete document.elementFromPoint;
  delete document.documentElement.dataset.cursorLock;
});

function run(action) { act(() => { dispatch(action); }); }
const state = () => store.getState();
const win = (id) => state().windows.find((w) => w.id === id);
const el = (id) => container.querySelector(`[data-window-id="${id}"]`);
const $ = (selector) => container.querySelector(selector);
const current = () => state().workspaces.current;

function open(appId, workspace = 1) {
  run(actions.switchWorkspace(workspace));
  run(actions.openWindow(APPS.find((a) => a.id === appId), {}));
  const id = state().activeId;
  run(actions.switchWorkspace(1));
  run(actions.closeLauncher());
  return id;
}

/** A floating window on workspace 1. */
function floater(appId = 'notes') {
  const id = open(appId);
  run(actions.toggleFloating(id));
  return id;
}

// jsdom has no PointerEvent, so these are mouse events under the pointer names.
const pointer = (target, type, { x, y }) => act(() => {
  fireEvent(target, new MouseEvent(type, {
    bubbles: true, cancelable: true, button: 0,
    buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y,
  }));
});
const wait = (ms) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));
const dwell = () => wait(HOVER_DELAY + 100);

const GRAB = { x: 500, y: 300 };

async function grab(id, selector) {
  pointer(el(id).querySelector(selector), 'pointerdown', GRAB);
  await wait(40);
}
const grabFloater = (id) => grab(id, '[data-window-action="toggle-float"]');
const grabTile = (id) => grab(id, '[data-tiled-action="float"]');

/** Carry the held window through these points. */
async function move(...points) {
  for (const point of points) {
    pointer(window, 'pointermove', point);
    await wait(40);
  }
}

async function release(point) {
  pointer(window, 'pointerup', point);
  await wait(60);
}

const escape = () => act(() => { fireEvent.keyDown(window, { key: 'Escape' }); });

/** Drawn on its own rectangle, with nothing of the drag left on it. */
const settled = (id) => waitFor(() => {
  const { x, y, w, h } = win(id).b;
  const { left, top, width, height, transform } = el(id).style;
  expect({ left, top, width, height, transform })
    .toEqual({ left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, transform: 'none' });
}, { timeout: 4000 });

describe('a floating window dragged to a workspace button', { timeout: 20000 }, () => {
  it('brings that workspace up after a rest, still in hand, and lands where released', async () => {
    const id = floater();
    const before = win(id).b;
    const node = el(id);
    await grabFloater(id);
    await move({ x: 480, y: 200 }, button(3));
    expect(current()).toBe(1);
    expect($('[data-workspace="3"]').dataset.dropHover).toBe('true');
    expect($('[data-workspace="3"] [data-drop-wait]')).not.toBeNull();

    await dwell();
    expect(current()).toBe(3);
    // The same element, not a new one; and the kernel has not moved it yet.
    expect(el(id)).toBe(node);
    expect(win(id).ws).toBe(1);
    expect(node.dataset.carried).toBe('true');
    expect(node.dataset.focused).toBe('true');
    expect(state().activeId).toBeNull();
    // An empty workspace, and still a desktop to put it on.
    expect(state().launcherOpen).toBe(false);

    await move({ x: 560, y: 340 });
    await release({ x: 560, y: 340 });
    expect(win(id).ws).toBe(3);
    expect(win(id).floating).toBe(true);
    expect([win(id).b.x - before.x, win(id).b.y - before.y]).toEqual([60, 40]);
    expect(state().activeId).toBe(id);
    expect(el(id)).toBe(node);
    expect(node.dataset.carried).toBeUndefined();
    expect(carriedId()).toBeNull();
    expect($('[data-drop-hover]')).toBeNull();
    await settled(id);
  });

  it('switches nothing while the pointer only passes along the bar', async () => {
    const id = floater();
    await grabFloater(id);
    await move(button(2), button(3), button(4), button(5), { x: 500, y: 300 });
    await dwell();
    expect(current()).toBe(1);
    await release({ x: 500, y: 300 });
    expect(win(id).ws).toBe(1);
  });

  it('follows the pointer from button to button, and back home', async () => {
    const id = floater();
    const tile = open('terminal', 3);
    const node = el(id);
    await grabFloater(id);
    await move(button(3));
    await dwell();
    expect(current()).toBe(3);
    expect(el(tile)).not.toBeNull();
    await move(button(4));
    await dwell();
    expect(current()).toBe(4);
    await move(button(1));
    await dwell();
    expect(current()).toBe(1);
    expect(el(id)).toBe(node);
    await release({ x: 480, y: 320 });
    await move({ x: 480, y: 320 });
    expect(win(id).ws).toBe(1);
  });

  it('is sent to the workspace of the button it is let go on, keeping its place', async () => {
    const id = floater();
    const before = win(id).b;
    await grabFloater(id);
    await move({ x: 400, y: 100 }, button(2));
    await release(button(2));
    expect(win(id).ws).toBe(2);
    expect(win(id).b).toEqual(before);
    expect(current()).toBe(2);
    await dwell();
    expect(current()).toBe(2);
    await settled(id);
  });

  it('is put back by a release on its own workspace button', async () => {
    const id = floater();
    const before = win(id).b;
    await grabFloater(id);
    await move(button(3));
    await dwell();
    await move(button(1));
    await release(button(1));
    expect(current()).toBe(1);
    expect(win(id).ws).toBe(1);
    expect(win(id).b).toEqual(before);
    await settled(id);
  });

  it('is put back where it was, workspace and all, by Escape', async () => {
    const id = floater();
    const before = win(id).b;
    await grabFloater(id);
    await move(button(3));
    await dwell();
    await move({ x: 600, y: 400 });
    escape();
    await wait(60);
    expect(current()).toBe(1);
    expect(win(id).ws).toBe(1);
    expect(win(id).b).toEqual(before);
    expect(state().activeId).toBe(id);
    expect(carriedId()).toBeNull();
    expect(document.documentElement.dataset.cursorLock).toBeUndefined();
    // The button is still down; moving on and letting go do nothing more.
    await move(button(4));
    await dwell();
    await release({ x: 700, y: 500 });
    expect(current()).toBe(1);
    expect(win(id).b).toEqual(before);
    await settled(id);
  });

  it('does not snap while the pointer is over the taskbar', async () => {
    const id = floater();
    await grabFloater(id);
    await move({ x: 600, y: 200 }, { x: 600, y: 4 });
    expect($('[data-snap-preview]')).toBeNull();
    await release({ x: 600, y: 4 });
    expect(win(id).b.w).toBeLessThan(1024);
    expect(win(id).b.y).toBe(TB);
    await settled(id);
  });
});

describe('a tiled window dragged to a workspace button', { timeout: 20000 }, () => {
  it('can be placed on an empty workspace, shown where it will go', async () => {
    open('terminal');
    const id = open('notes');
    const node = el(id);
    await grabTile(id);
    await move(button(2));
    expect($('[data-drop-slot]')).toBeNull();
    await dwell();
    expect(current()).toBe(2);
    expect(state().launcherOpen).toBe(false);
    expect(el(id)).toBe(node);
    // Still over the taskbar: no drop zone yet.
    expect($('[data-drop-slot]')).toBeNull();

    await move({ x: 500, y: 400 });
    const slot = $('[data-drop-slot]');
    expect(slot.style.width).toBe('1008px');
    expect(win(id).ws).toBe(1);
    // Nothing is written behind the slot.
    expect($('[data-empty-hint]')).toBeNull();

    await release({ x: 500, y: 400 });
    expect(current()).toBe(2);
    expect(win(id).ws).toBe(2);
    expect(win(id).floating).toBe(false);
    expect(win(id).b.w).toBe(1008);
    expect(state().activeId).toBe(id);
    expect(el(id)).toBe(node);
    expect(carriedId()).toBeNull();
    expect($('[data-tile-drag]')).toBeNull();
    await settled(id);
  });

  it('docks on the side of the tile pointed at over there', async () => {
    open('terminal');
    const id = open('notes');
    const other = open('calculator', 2);
    await grabTile(id);
    await move(button(2));
    await dwell();
    const tile = win(other).b;
    const point = { x: tile.x + 20, y: tile.y + tile.h / 2 };
    await move(point);
    const { left, width } = $('[data-drop-slot]').style;
    await release(point);
    expect(win(id).ws).toBe(2);
    expect(`${win(id).b.x}px`).toBe(left);
    expect(`${win(id).b.w}px`).toBe(width);
    expect(win(id).b.x).toBeLessThan(win(other).b.x);
  });

  it('is sent to the workspace of the button it is let go on', async () => {
    open('terminal');
    const id = open('notes');
    await grabTile(id);
    await move(button(4));
    await release(button(4));
    expect(current()).toBe(4);
    expect(win(id).ws).toBe(4);
    expect(win(id).floating).toBe(false);
    expect($('[data-tile-drag]')).toBeNull();
  });

  it('is put back exactly by Escape', async () => {
    const first = open('terminal');
    const id = open('notes');
    open('calculator', 2);
    run(actions.focusWindow(first));
    const { layouts, windows } = state();
    const rects = () => state().windows.map((w) => [w.id, w.ws, w.b]);
    const before = windows.map((w) => [w.id, w.ws, w.b]);
    await grabTile(id);
    await move(button(2));
    await dwell();
    await move({ x: 500, y: 400 });
    escape();
    await wait(60);
    expect(current()).toBe(1);
    expect(state().layouts).toEqual(layouts);
    expect(rects()).toEqual(before);
    expect(state().activeId).toBe(first);
    expect(select.visibleWindows(state()).map((w) => w.id)).toContain(id);
    expect(carriedId()).toBeNull();
    expect($('[data-tile-drag]')).toBeNull();
    await release({ x: 500, y: 400 });
    expect(rects()).toEqual(before);
    await settled(id);
  });

  it('shows no drop zone over the taskbar, and a release there puts it back', async () => {
    open('terminal');
    const id = open('notes');
    const { layouts } = state();
    await grabTile(id);
    await move({ x: 100, y: 400 });
    expect($('[data-drop-slot]')).not.toBeNull();
    await move({ x: 600, y: 36 });
    expect($('[data-drop-slot]')).toBeNull();
    expect($('[data-drop-stack]')).toBeNull();
    await release({ x: 600, y: 36 });
    expect(state().layouts).toBe(layouts);
  });
});
