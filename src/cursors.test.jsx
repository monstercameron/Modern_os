// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cwd } from 'node:process';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';

import App from './App.jsx';
import { ThemeProvider } from './ThemeContext.jsx';
import { SettingsProvider } from './hooks/useSettings.jsx';
import { dispatch, actions } from './kernel/index.js';
import { APPS } from './config/apps.js';
import { lockCursor } from './utils/cursorLock.js';

/*
 * jsdom does not run Tailwind, so these check the hooks the stylesheet and the
 * components agree on rather than computed cursors.
 */

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.cursorLock;
});

const lock = () => document.documentElement.dataset.cursorLock;

const desktop = () => {
  const view = render(
    <SettingsProvider>
      <ThemeProvider>
        <App />
      </ThemeProvider>
    </SettingsProvider>,
  );
  act(() => {
    dispatch(actions.openWindow(APPS.find((a) => a.id === 'calculator')));
  });
  return view.container;
};

describe('cursors', () => {
  it('restores pointer, disabled, text and slider cursors in the base layer', () => {
    const css = readFileSync(resolve(cwd(), 'src/index.css'), 'utf8');
    for (const value of ['pointer', 'not-allowed', 'text', 'ew-resize']) {
      expect(css).toContain(`cursor: ${value};`);
    }
  });

  it('releases only the lock it took', () => {
    const first = lockCursor('grabbing');
    const second = lockCursor('ew-resize');
    first();
    expect(lock()).toBe('ew-resize');
    second();
    expect(lock()).toBeUndefined();
  });

  it('holds the move and resize cursors for the length of each gesture', () => {
    const container = desktop();
    const float = container.querySelector('[data-tiled-action="float"]');
    expect(float.className).toContain('cursor-move');
    fireEvent.click(float);

    // jsdom has no PointerEvent, so these are mouse events under its names.
    const pointer = (target, type, x) => fireEvent(
      target,
      new MouseEvent(type, {
        bubbles: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: 100,
      }),
    );
    const handle = container.querySelector('[data-window] [data-drag-handle]');
    expect(handle.className).toContain('cursor-move');
    // A press is still a click, so the cursor waits for the pointer to travel.
    pointer(handle, 'pointerdown', 100);
    expect(lock()).toBeUndefined();
    pointer(handle, 'pointermove', 160);
    expect(lock()).toBe('grabbing');
    pointer(handle, 'pointerup', 160);
    expect(lock()).toBeUndefined();

    fireEvent(
      container.querySelector('[data-resize-handle="se"]'),
      new MouseEvent('pointerdown', { bubbles: true, button: 0 }),
    );
    expect(lock()).toBe('nwse-resize');
    pointer(window, 'pointerup', 100);
    expect(lock()).toBeUndefined();
  });
});
