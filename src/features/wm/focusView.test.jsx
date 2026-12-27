// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';

import App from '../../App.jsx';
import { ThemeProvider } from '../../ThemeContext.jsx';
import { SettingsProvider } from '../../hooks/useSettings.jsx';
import { store, dispatch, actions } from '../../kernel/index.js';
import { reducer, initialState } from '../../kernel/reducer.js';
import { APPS } from '../../config/apps.js';
import eventBus from '../../utils/eventBus.js';

/** Focus view on screen: the miniatures, the way in and out, and nothing lost. */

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
const thumb = (id) => el(id).querySelector('[data-focus-thumb]');
const thumbs = () => container.querySelectorAll('[data-focus-thumb]');
const button = () => container.querySelector('[data-focus-view-toggle]');
const click = (node) => act(() => { fireEvent.click(node); });
const focused = () => store.getState().activeId;
const chord = () => act(() => {
  fireEvent.keyDown(window, { key: 'F', code: 'KeyF', ctrlKey: true, shiftKey: true, altKey: true });
});
const body = (id) => el(id).querySelector('[data-app-surface]');
const inert = (id) => !!el(id).querySelector('[data-window-body]').closest('[inert]');

/** terminal, notes and calculator, calculator focused. */
const three = () => ({ terminal: open('terminal'), notes: open('notes'), calc: open('calculator') });

describe('the way in and out', () => {
  it('has a taskbar button that waits for a tiled window', () => {
    expect(button().getAttribute('aria-label')).toBe('Focus view');
    expect(button().getAttribute('aria-disabled')).toBe('true');
    open('terminal');
    expect(button().getAttribute('aria-disabled')).toBeNull();
    expect(button().getAttribute('aria-pressed')).toBe('false');

    click(button());
    expect(button().getAttribute('aria-pressed')).toBe('true');
    click(button());
    expect(button().getAttribute('aria-pressed')).toBe('false');
  });

  it('toggles from the keyboard', () => {
    three();
    chord();
    expect(thumbs()).toHaveLength(2);
    chord();
    expect(thumbs()).toHaveLength(0);
  });

  it('shows the view from the start screen, and never leaves it from there', () => {
    three();
    run(actions.openLauncher());
    chord();
    expect(thumbs()).toHaveLength(0);
    click(button());
    expect(store.getState().launcherOpen).toBe(false);
    expect(thumbs()).toHaveLength(2);

    run(actions.openLauncher());
    expect(button().getAttribute('aria-pressed')).toBe('false');
    click(button());
    expect(thumbs()).toHaveLength(2);
  });

  it('is listed in the shortcut sheet', () => {
    act(() => { eventBus.publish('wm.shortcuts.toggle'); });
    expect(document.querySelector('[data-shortcut-helper]').textContent)
      .toContain('Focus view: one window large, the rest around it');
  });

  it('is announced', () => {
    three();
    click(button());
    expect(container.querySelector('[data-announcer]').textContent).toContain('Focus view on');
    click(button());
    expect(container.querySelector('[data-announcer]').textContent).toContain('Focus view off');
  });
});

describe('a miniature', () => {
  it('is one named button over an app that is out of reach', () => {
    const { terminal, notes, calc } = three();
    click(button());
    expect(thumb(calc)).toBeNull();
    expect(inert(calc)).toBe(false);
    for (const [id, name] of [[terminal, 'Terminal'], [notes, 'Notes']]) {
      expect(thumb(id).tagName).toBe('BUTTON');
      expect(thumb(id).getAttribute('aria-label')).toBe(`Show ${name} in the center`);
      expect(inert(id)).toBe(true);
      // None of the window's own controls sit on it.
      expect(el(id).querySelector('[data-tiled-controls]')).toBeNull();
    }
  });

  it('trades places with the middle window when pressed', () => {
    const { terminal, calc } = three();
    click(button());
    const slot = thumb(terminal).getAttribute('data-focus-thumb');

    click(thumb(terminal));
    expect(focused()).toBe(terminal);
    expect(thumb(terminal)).toBeNull();
    expect(el(terminal).hasAttribute('data-focus-centre')).toBe(true);
    expect(thumb(calc).getAttribute('data-focus-thumb')).toBe(slot);
  });

  it('ignores a pointer passing over it, and a press that is let go elsewhere', () => {
    const { terminal, calc } = three();
    click(button());
    act(() => {
      fireEvent.mouseEnter(el(terminal));
      fireEvent.pointerDown(thumb(terminal), { button: 0 });
    });
    expect(focused()).toBe(calc);
  });

  it('is not left out by Tab, which goes round the ring and back to the middle', () => {
    const { calc } = three();
    click(button());
    const ring = [...thumbs()].sort((a, b) => a.dataset.focusThumb - b.dataset.focusThumb);
    const tab = (shiftKey = false) => act(() => {
      fireEvent.keyDown(document.activeElement, { key: 'Tab', shiftKey });
    });

    act(() => { el(calc).focus(); });
    tab(true);
    expect(document.activeElement).toBe(ring[1]);
    tab(true);
    expect(document.activeElement).toBe(ring[0]);
    tab();
    expect(document.activeElement).toBe(ring[1]);
    tab();
    expect(el(calc).contains(document.activeElement)).toBe(true);
    // Passing through did not choose anything.
    expect(focused()).toBe(calc);
  });

  it('shows one button for a stack, and no rail', () => {
    const { terminal, notes, calc } = three();
    run(actions.stackWindows(notes, terminal));
    run(actions.focusWindow(calc));
    click(button());
    expect(thumbs()).toHaveLength(1);
    expect(thumb(notes).getAttribute('aria-label')).toBe('Show Notes, stack of 2 in the center');
    expect(container.querySelector('[data-stack-strip]')).toBeNull();

    click(thumb(notes));
    expect(el(notes).querySelector('[data-stack-strip]')).not.toBeNull();
    expect(el(terminal).style.visibility).toBe('hidden');
  });

  it('is not made of a floating window', () => {
    const { notes, calc } = three();
    run(actions.toggleFloating(notes));
    run(actions.focusWindow(calc));
    click(button());
    expect(thumbs()).toHaveLength(1);
    expect(thumb(notes)).toBeNull();
    expect(inert(notes)).toBe(false);
  });
});

describe('nothing is lost', () => {
  it('keeps every app mounted, with what was typed, through swaps and out again', () => {
    const ids = three();
    const before = Object.values(ids).map(body);
    const field = el(ids.terminal).querySelector('[data-window-body] input');
    fireEvent.change(field, { target: { value: 'half a command' } });

    click(button());
    click(thumb(ids.terminal));
    click(thumb(ids.notes));
    chord();

    expect(Object.values(ids).map(body)).toEqual(before);
    Object.values(ids).map(body).forEach((node, i) => expect(node).toBe(before[i]));
    expect(el(ids.terminal).querySelector('[data-window-body] input')).toBe(field);
    expect(field.value).toBe('half a command');
    expect(focused()).toBe(ids.notes);
    for (const id of Object.values(ids)) expect(inert(id)).toBe(false);
  });
});
