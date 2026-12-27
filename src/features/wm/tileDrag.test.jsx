// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';

import { TileDragOverlay } from './TileDragOverlay.jsx';
import { ARM_DISTANCE } from './tileDrag.js';
import { Win } from '../../components/Win.jsx';
import { ThemeProvider } from '../../ThemeContext.jsx';
import { store, dispatch, actions, select, useKernel } from '../../kernel/index.js';
import { reducer, initialState } from '../../kernel/reducer.js';
import { liftedPanes, previewDrag } from '../../kernel/dragPreview.js';
import { APPS } from '../../config/apps.js';

const app = (id) => APPS.find((a) => a.id === id);
const win = (id) => store.getState().windows.find((w) => w.id === id);
const el = (id) => document.querySelector(`[data-window-id="${id}"]`);
const $ = (selector) => document.querySelector(selector);

function Desk() {
  const windows = useKernel(select.visibleWindows);
  return windows.map((w) => (
    <Win
      key={w.id}
      win={w}
      app={app(w.appId)}
      active={store.getState().activeId === w.id}
      setActive={(id) => dispatch(actions.focusWindow(id))}
      on={(type) => { if (type === 'toggleFloat') dispatch(actions.toggleFloating(w.id)); }}
    />
  ));
}

// jsdom has no PointerEvent, so mouse events stand in for pointer ones.
const pointer = (target, type, point) => act(() => {
  fireEvent(target, new MouseEvent(type, {
    bubbles: true, cancelable: true, button: 0,
    buttons: type === 'pointerup' ? 0 : 1,
    clientX: point.x, clientY: point.y,
  }));
});

const handle = (id) => el(id).querySelector('[data-tiled-action="float"]');
const grab = (id) => {
  const b = win(id).b;
  const from = { x: b.x + b.w - 70, y: b.y + 14 };
  pointer(handle(id), 'pointerdown', from);
  return from;
};
const move = (point) => pointer(window, 'pointermove', point);
/** A release, and the click a browser sends after it. */
const release = (id, point) => {
  pointer(window, 'pointerup', point);
  act(() => { fireEvent.click(handle(id), { detail: 1 }); });
};

let ids;

beforeEach(() => {
  store.replaceState(reducer(initialState, actions.setEnv({
    viewport: { w: 1400, h: 900 }, gap: 8,
  })));
  act(() => {
    ids = ['terminal', 'calculator', 'notes'].map((appId) => {
      dispatch(actions.openWindow(app(appId), {}));
      return store.getState().activeId;
    });
  });
  render(<ThemeProvider><Desk /><TileDragOverlay /></ThemeProvider>);
});

afterEach(() => {
  // Ends any gesture a test left open.
  pointer(window, 'pointerdown', { x: 0, y: 0 });
  cleanup();
});

describe('dragging the float button', () => {
  it('still floats on a plain click, even with a little jitter', () => {
    const c = ids[2];
    const from = grab(c);
    move({ x: from.x + 3, y: from.y + 2 });
    expect($('[data-tile-drag]')).toBeNull();
    release(c, from);
    expect(win(c).floating).toBe(true);
  });

  it('says the button can be dragged', () => {
    // The themed tooltip reads this; there is no native title box any more.
    expect(handle(ids[2]).getAttribute('aria-label')).toContain('drag');
  });

  it('lifts the window, previews a side, and commits it on release', () => {
    const [a, , c] = ids;
    const from = grab(c);
    move({ x: from.x - 10, y: from.y });
    expect(el(c).style.opacity).toBe('0');
    expect($('[data-drag-chip]')).not.toBeNull();
    expect($('[data-drop-slot]')).toBeNull();
    expect(document.documentElement.dataset.cursorLock).toBe('grabbing');

    const target = liftedPanes(store.getState(), c).shown.get(a);
    const point = { x: target.x + 20, y: target.y + target.h / 2 };
    move(point);
    const slot = $('[data-drop-slot]');
    expect(slot).not.toBeNull();
    const shown = { left: slot.style.left, width: slot.style.width };
    // Nothing is committed while the button is down.
    expect(win(a).b.x).toBe(8);

    release(c, point);
    expect(`${win(c).b.x}px`).toBe(shown.left);
    expect(`${win(c).b.w}px`).toBe(shown.width);
    expect(win(c).b.x).toBeLessThan(win(a).b.x);
    expect(win(c).floating).toBe(false);
    expect(store.getState().activeId).toBe(c);
    expect($('[data-tile-drag]')).toBeNull();
    expect(document.documentElement.dataset.cursorLock).toBeUndefined();
  });

  it('only lifts until the pointer has travelled, and a release puts it back', () => {
    const c = ids[2];
    const before = store.getState().layouts;
    const from = grab(c);
    const short = { x: from.x - (ARM_DISTANCE - 4), y: from.y };
    move(short);
    expect($('[data-drop-slot]')).toBeNull();
    expect($('[data-drop-stack]')).toBeNull();
    release(c, short);
    expect(store.getState().layouts).toBe(before);
    expect(win(c).floating).toBe(false);
  });

  it('offers a stack in the middle of a tile', () => {
    const [a, , c] = ids;
    grab(c);
    const target = liftedPanes(store.getState(), c).shown.get(a);
    const point = { x: target.x + target.w / 2, y: target.y + target.h / 2 };
    move(point);
    expect($('[data-drop-stack]')).not.toBeNull();
    release(c, point);
    expect(store.getState().layouts[1].a.stack ?? store.getState().layouts[1].stack).toEqual([a, c]);
  });

  it('stacks on the tile pointed at, after the preview has moved it', () => {
    const [a, , c] = ids;
    grab(c);
    const lifted = liftedPanes(store.getState(), c);
    const whole = lifted.shown.get(a);
    move({ x: whole.x + whole.w / 2, y: whole.y + 10 });
    // Where the preview draws it now; jsdom does not run the tween to it.
    const drawn = previewDrag(store.getState(), c, lifted, { targetId: a, zone: 'top' }).rects.get(a);
    expect(drawn.y).toBeGreaterThan(whole.y);
    const point = { x: drawn.x + drawn.w / 2, y: drawn.y + drawn.h / 2 };
    move(point);
    move(point);
    expect($('[data-drop-stack]')).not.toBeNull();
    expect($('[data-drop-slot]')).toBeNull();
    release(c, point);
    expect(store.getState().layouts[1].a.stack ?? store.getState().layouts[1].stack).toEqual([a, c]);
  });

  it('restores on Escape, keeping the key to itself and the click too', () => {
    const [a, , c] = ids;
    const before = store.getState().layouts;
    let heard = 0;
    const listen = () => { heard += 1; };
    window.addEventListener('keydown', listen);
    grab(c);
    const target = liftedPanes(store.getState(), c).shown.get(a);
    const point = { x: target.x + 20, y: target.y + 200 };
    move(point);
    act(() => { fireEvent.keyDown(window, { key: 'Escape' }); });
    expect($('[data-tile-drag]')).toBeNull();
    expect(el(c).style.opacity).not.toBe('0');
    release(c, point);
    window.removeEventListener('keydown', listen);
    expect(heard).toBe(0);
    expect(store.getState().layouts).toBe(before);
    expect(win(c).floating).toBe(false);
  });

  it('restores when released over the taskbar', () => {
    const c = ids[2];
    const before = store.getState().layouts;
    grab(c);
    move({ x: 700, y: 10 });
    release(c, { x: 700, y: 10 });
    expect(store.getState().layouts).toBe(before);
    expect(win(c).floating).toBe(false);
  });

  it('gives up if the window is closed mid-drag', () => {
    const [a, , c] = ids;
    const from = grab(c);
    move({ x: from.x - 100, y: from.y + 100 });
    act(() => { dispatch(actions.closeWindow(c)); });
    expect($('[data-tile-drag]')).toBeNull();
    expect(document.documentElement.dataset.cursorLock).toBeUndefined();
    expect(win(a)).toBeDefined();
  });
});
