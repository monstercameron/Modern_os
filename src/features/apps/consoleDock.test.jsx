// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, act } from '@testing-library/react';

import { ThemeProvider } from '../../ThemeContext.jsx';
import { SettingsProvider } from '../../hooks/useSettings.jsx';
import { read, remove } from '../../services/persistence.js';
// The registry first, as in the app: entering the cycle at AppFrame breaks it.
import '../../config/apps.js';
import { AppFrame } from './AppFrame.jsx';
import {
  fitsSide, sideBounds, DEFAULT_HEIGHT, DEFAULT_WIDTH, MIN_WIDTH, MIN_APP_WIDTH,
} from './useDrawerResize.js';

/* jsdom lays nothing out, so the box the app and console share is given a size. */
let box;
let observers;
const realObserver = window.ResizeObserver;
const measured = (dimension) => ({
  configurable: true,
  get() { return this.hasAttribute('data-console-split') ? box[dimension] : 0; },
});

beforeEach(() => {
  box = { width: 800, height: 600 };
  observers = new Set();
  window.ResizeObserver = class {
    constructor(callback) { this.callback = callback; }
    observe() { observers.add(this.callback); }
    unobserve() {}
    disconnect() { observers.delete(this.callback); }
  };
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', measured('width'));
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', measured('height'));
});

afterEach(() => {
  cleanup();
  window.ResizeObserver = realObserver;
  delete HTMLElement.prototype.clientWidth;
  delete HTMLElement.prototype.clientHeight;
  for (const slice of ['consoleLayout', 'consoleHeight:text', 'consoleWidth:text']) remove(slice);
});

const resizeBox = (width, height = box.height) => {
  box = { width, height };
  act(() => { for (const callback of [...observers]) callback([]); });
};

const app = (key) => (
  <SettingsProvider key={key}>
    <ThemeProvider>
      <AppFrame appId="text" title="Text"><input aria-label={`Field ${key}`} /></AppFrame>
    </ThemeProvider>
  </SettingsProvider>
);

function openConsole() {
  const view = render(app('one'));
  fireEvent.click(screen.getByTitle('Open the app console'));
  return view;
}

const handle = () => screen.getByRole('separator', { name: 'Resize console' });
const size = () => Number(handle().getAttribute('aria-valuenow'));
const layout = (root = document) => root.querySelector('[data-console-split]').dataset.consoleSplit;
const button = (name) => screen.getByRole('button', { name });
const toSide = () => fireEvent.click(button('Dock console to the side'));
const toBottom = () => fireEvent.click(button('Dock console to the bottom'));
const cursor = () => document.documentElement.dataset.cursorLock;

// jsdom has no PointerEvent, so fireEvent.pointer* would drop the coordinates.
const pointer = (el, type, at = {}) => fireEvent(el, new MouseEvent(type, {
  bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, ...at,
}));

describe('docking the console beside the app', () => {
  it('knows when there is room for both', () => {
    expect(fitsSide(MIN_WIDTH + MIN_APP_WIDTH)).toBe(true);
    expect(fitsSide(MIN_WIDTH + MIN_APP_WIDTH - 1)).toBe(false);
    expect(sideBounds(800)).toEqual({ min: MIN_WIDTH, max: 800 - MIN_APP_WIDTH });
  });

  it('switches layout and back without remounting the app', () => {
    openConsole();
    const field = screen.getByRole('textbox', { name: 'Field one' });
    fireEvent.change(field, { target: { value: 'kept' } });
    expect(layout()).toBe('bottom');
    expect(handle().getAttribute('aria-orientation')).toBe('horizontal');

    toSide();
    expect(layout()).toBe('side');
    expect(handle().getAttribute('aria-orientation')).toBe('vertical');
    expect(size()).toBe(DEFAULT_WIDTH);
    expect(read('consoleLayout')).toBe('side');

    toBottom();
    expect(layout()).toBe('bottom');
    expect(size()).toBe(DEFAULT_HEIGHT);
    expect(screen.getByRole('textbox', { name: 'Field one' })).toBe(field);
    expect(field.value).toBe('kept');
  });

  it('drags the width from the left edge and keeps each layout its own size', () => {
    openConsole();
    fireEvent.keyDown(handle(), { key: 'ArrowUp' });
    const height = size();
    toSide();

    pointer(handle(), 'pointerdown', { clientX: 480 });
    expect(cursor()).toBe('ew-resize');
    pointer(handle(), 'pointermove', { clientX: 420 });
    expect(size()).toBe(DEFAULT_WIDTH + 60);
    pointer(handle(), 'pointerup', { clientX: 420 });
    expect(cursor()).toBeUndefined();
    expect(read('consoleWidth:text')).toBe(DEFAULT_WIDTH + 60);
    expect(read('consoleHeight:text')).toBe(height);

    toBottom();
    expect(size()).toBe(height);
    toSide();
    expect(size()).toBe(DEFAULT_WIDTH + 60);
  });

  it('turns the arrow keys with the handle, within bounds', () => {
    openConsole();
    toSide();
    fireEvent.keyDown(handle(), { key: 'ArrowLeft' });
    expect(size()).toBe(DEFAULT_WIDTH + 16);
    fireEvent.keyDown(handle(), { key: 'ArrowRight', shiftKey: true });
    expect(size()).toBe(DEFAULT_WIDTH - 48);
    fireEvent.keyDown(handle(), { key: 'ArrowUp' });
    fireEvent.keyDown(handle(), { key: 'ArrowDown' });
    expect(size()).toBe(DEFAULT_WIDTH - 48);
    fireEvent.keyDown(handle(), { key: 'End' });
    expect(size()).toBe(800 - MIN_APP_WIDTH);
    fireEvent.keyDown(handle(), { key: 'Home' });
    expect(size()).toBe(MIN_WIDTH);
    fireEvent.doubleClick(handle());
    expect(size()).toBe(DEFAULT_WIDTH);
    expect(read('consoleWidth:text')).toBeNull();
  });

  it('is one choice for every window, and survives a reload', () => {
    const first = render(<>{app('one')}{app('two')}</>);
    for (const hint of screen.getAllByTitle('Open the app console')) fireEvent.click(hint);
    const [one, two] = first.container.querySelectorAll('[data-app-frame]');
    fireEvent.click(within(one).getByRole('button', { name: 'Dock console to the side' }));
    expect(layout(one)).toBe('side');
    expect(layout(two)).toBe('side');
    first.unmount();

    openConsole();
    expect(layout()).toBe('side');
  });

  it('stacks in a narrow window without forgetting, and narrows before it stacks', () => {
    openConsole();
    toSide();
    fireEvent.keyDown(handle(), { key: 'End' });
    const wide = size();

    // Still room for both: the console gives way and the app keeps its share.
    resizeBox(600);
    expect(layout()).toBe('side');
    expect(size()).toBe(600 - MIN_APP_WIDTH);

    resizeBox(400);
    expect(layout()).toBe('bottom');
    expect(handle().getAttribute('aria-orientation')).toBe('horizontal');
    const toggle = button('Side by side returns when this window is wider');
    expect(toggle.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(toggle);
    expect(read('consoleLayout')).toBe('side');

    resizeBox(800);
    expect(layout()).toBe('side');
    expect(size()).toBe(wide);
  });

  it('will not offer the side in a window that cannot hold both', () => {
    box.width = 400;
    openConsole();
    const toggle = button('Widen this window to dock the console at the side');
    fireEvent.click(toggle);
    expect(read('consoleLayout')).toBeNull();
  });

  it('ends a drag whose release never arrives', () => {
    openConsole();
    toSide();
    const losses = {
      'a move with nothing held': () => pointer(handle(), 'pointermove', { clientX: 300, buttons: 0 }),
      'a fresh press': () => pointer(document.body, 'pointerdown', { clientX: 300 }),
      'the window losing focus': () => fireEvent.blur(window),
    };
    for (const [how, lose] of Object.entries(losses)) {
      fireEvent.doubleClick(handle());
      pointer(handle(), 'pointerdown', { clientX: 480 });
      pointer(handle(), 'pointermove', { clientX: 460 });
      act(() => { lose(); });
      expect(handle().dataset.dragging, how).toBe('false');
      expect(cursor(), how).toBeUndefined();
      expect(read('consoleWidth:text'), how).toBe(DEFAULT_WIDTH + 20);
      // Nothing follows the pointer any more.
      pointer(handle(), 'pointermove', { clientX: 200 });
      expect(size(), how).toBe(DEFAULT_WIDTH + 20);
    }
  });

  it('ends a drag when the drawer changes sides under it', () => {
    openConsole();
    toSide();
    pointer(handle(), 'pointerdown', { clientX: 480 });
    resizeBox(400);
    expect(cursor()).toBeUndefined();
    expect(handle().dataset.dragging).toBe('false');
    expect(size()).toBe(DEFAULT_HEIGHT);
  });
});
