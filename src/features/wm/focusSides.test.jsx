// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';

import App from '../../App.jsx';
import { ThemeProvider } from '../../ThemeContext.jsx';
import { SettingsProvider } from '../../hooks/useSettings.jsx';
import { store, dispatch, actions, select } from '../../kernel/index.js';
import { reducer, initialState } from '../../kernel/reducer.js';
import { viewFrame } from '../../kernel/focusView.js';
import { bySide } from '../../kernel/focusArrange.js';
import { APPS } from '../../config/apps.js';

/** Small tiles put on a side on screen: by drag, by menu and by key. */

let container;
let ids;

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
  const open = (id) => {
    run(actions.openWindow(APPS.find((a) => a.id === id), {}));
    return store.getState().activeId;
  };
  ids = { terminal: open('terminal'), notes: open('notes'), calc: open('calculator') };
  run(actions.setFocusView(true));
});

afterEach(async () => {
  cleanup();
  // A drag's release eats the click after it until the next turn of the loop.
  await new Promise((resolve) => { setTimeout(resolve, 0); });
});

const run = (action) => act(() => { dispatch(action); });
const el = (id) => container.querySelector(`[data-window-id="${id}"]`);
const thumb = (id) => el(id).querySelector('[data-focus-thumb]');
const sides = () => {
  const state = store.getState();
  const view = state.focusViews[1];
  return bySide(view, viewFrame(view, state.env));
};
const sideOf = (id) => Object.entries(sides()).find(([, list]) => list.includes(id))?.[0];
const slot = (id) => select.focusPlaces(store.getState()).get(id).slot;

// jsdom has no PointerEvent, so mouse events stand in for pointer ones.
const pointer = (target, type, point) => act(() => {
  fireEvent(target, new MouseEvent(type, {
    bubbles: true, cancelable: true, button: 0,
    buttons: type === 'pointerup' ? 0 : 1,
    clientX: point.x, clientY: point.y,
  }));
});
const grab = (id) => {
  const r = slot(id);
  pointer(thumb(id), 'pointerdown', { x: r.x + r.w / 2, y: r.y + r.h / 2 });
};
const move = (point) => pointer(window, 'pointermove', point);
const release = (point) => pointer(window, 'pointerup', point);
const BOTTOM = { x: 700, y: 885 };

/** The app surfaces, which must be the same nodes afterwards. */
const bodies = () => Object.values(ids).map((id) => el(id).querySelector('[data-app-surface]'));
const expectSameBodies = (before) => bodies().forEach((node, i) => expect(node).toBe(before[i]));

describe('dragging a small tile', () => {
  it('previews the side, then puts it there on release', () => {
    const before = bodies();
    const where = sideOf(ids.terminal);
    const resting = select.focusPlaces(store.getState()).get(ids.calc).box;

    grab(ids.terminal);
    move(BOTTOM);
    expect(document.querySelector('[data-drop-slot]')).not.toBeNull();
    expect(document.querySelector('[data-drag-chip]').textContent).toContain('to the bottom');
    // A preview: nothing is decided yet.
    expect(sideOf(ids.terminal)).toBe(where);

    release(BOTTOM);
    expect(sideOf(ids.terminal)).toBe('bottom');
    expect(document.querySelector('[data-drop-slot]')).toBeNull();
    // The side it left is the middle's again.
    expect(select.focusPlaces(store.getState()).get(ids.calc).box).not.toEqual(resting);
    expect(store.getState().activeId).toBe(ids.calc);
    expectSameBodies(before);
  });

  it('is given up with Escape, and by a release that never arrives', () => {
    const was = sides();

    grab(ids.terminal);
    move(BOTTOM);
    act(() => { fireEvent.keyDown(window, { key: 'Escape' }); });
    release(BOTTOM);
    expect(sides()).toEqual(was);
    expect(document.querySelector('[data-drop-slot]')).toBeNull();

    grab(ids.terminal);
    move(BOTTOM);
    act(() => {
      fireEvent(window, new MouseEvent('pointermove', { buttons: 0, clientX: 700, clientY: 885 }));
    });
    expect(sides()).toEqual(was);
    expect(document.querySelector('[data-drop-slot]')).toBeNull();
  });
});

describe('the keyboard', () => {
  const key = (id, k, extra) => act(() => {
    thumb(id).focus();
    fireEvent.keyDown(thumb(id), { key: k, ...extra });
  });

  it('sends a focused small tile to a side with the arrows', () => {
    const before = bodies();
    key(ids.terminal, 'ArrowUp');
    expect(sideOf(ids.terminal)).toBe('top');
    key(ids.terminal, 'ArrowDown');
    expect(sideOf(ids.terminal)).toBe('bottom');
    // Still on it, and nothing was chosen for the middle.
    expect(document.activeElement).toBe(thumb(ids.terminal));
    expect(store.getState().activeId).toBe(ids.calc);
    expectSameBodies(before);
  });

  it('says where it went', () => {
    const said = () => container.querySelector('[data-announcer]').textContent;
    key(ids.terminal, 'ArrowUp');
    expect(said()).toContain('Terminal moved to the top');
    key(ids.notes, 'ArrowUp');
    key(ids.notes, 'ArrowLeft', { shiftKey: true });
    expect(said()).toContain('Notes now first on the top');
    run(actions.arrangeRing());
    expect(said()).toContain('Sides arranged automatically');
  });

  it('moves it along its side with Shift', () => {
    key(ids.terminal, 'ArrowUp');
    key(ids.notes, 'ArrowUp');
    expect(sides().top).toEqual([ids.terminal, ids.notes]);
    key(ids.notes, 'ArrowLeft', { shiftKey: true });
    expect(sides().top).toEqual([ids.notes, ids.terminal]);
  });

  it('leaves chords to the desktop', () => {
    const was = sides();
    key(ids.terminal, 'ArrowUp', { ctrlKey: true });
    key(ids.terminal, 'ArrowUp', { altKey: true });
    expect(sides()).toEqual(was);
  });
});

describe('the menu on a small tile', () => {
  const items = () => [...document.querySelectorAll('[data-menu-item]')];
  // By the start of the words, past the icon: "Bottom" is not "Snap Bottom".
  const item = (label) => items()
    .find((node) => node.textContent.replace(/^[^A-Za-z]+/, '').startsWith(label));
  const click = (node) => act(() => { fireEvent.click(node); });
  const open = (id) => act(() => { fireEvent.contextMenu(thumb(id), { clientX: 40, clientY: 300 }); });

  it('moves it to a side, and hands the sides back', () => {
    open(ids.terminal);
    click(item('Move to side'));
    click(item('Bottom'));
    expect(sideOf(ids.terminal)).toBe('bottom');

    open(ids.terminal);
    click(item('Move to side'));
    click(item('Arrange sides automatically'));
    expect(store.getState().focusViews[1].sides).toBeUndefined();
  });

  it('arranges everything along top and left in one choice', () => {
    open(ids.terminal);
    click(item('Move to side'));
    click(item('Arrange along top and left'));
    expect([sideOf(ids.terminal), sideOf(ids.notes)].sort()).toEqual(['left', 'top']);
  });

  it('keeps the summary on a tile that runs the whole width', () => {
    run(actions.putOnSide(ids.terminal, 'top'));
    run(actions.putOnSide(ids.notes, 'right'));
    for (const name of ['terminal', 'notes']) {
      expect(el(ids[name]).querySelector(`[data-widget="${name}"]`)).not.toBeNull();
    }
  });

  it('does not offer sides for the middle', () => {
    open(ids.terminal);
    expect(item('Move to side')).toBeDefined();
    act(() => { fireEvent.keyDown(document.activeElement, { key: 'Escape' }); });
    act(() => {
      fireEvent.contextMenu(el(ids.calc).querySelector('[data-tiled-controls]'), {
        clientX: 700, clientY: 60,
      });
    });
    expect(item('Close')).toBeDefined();
    expect(item('Move to side')).toBeUndefined();
  });
});
