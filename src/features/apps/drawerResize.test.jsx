// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

import { ThemeProvider } from '../../ThemeContext.jsx';
import { SettingsProvider } from '../../hooks/useSettings.jsx';
import { read, remove } from '../../services/persistence.js';
// The registry first, as in the app: entering the cycle at AppFrame breaks it.
import '../../config/apps.js';
import { AppFrame } from './AppFrame.jsx';
import { drawerBounds, DEFAULT_HEIGHT, MIN_HEIGHT, MIN_APP } from './useDrawerResize.js';

const SLICE = 'consoleHeight:text';

function openConsole() {
  const view = render(
    <SettingsProvider>
      <ThemeProvider>
        <AppFrame appId="text" title="Text">body</AppFrame>
      </ThemeProvider>
    </SettingsProvider>,
  );
  fireEvent.click(screen.getByTitle('Open the app console'));
  return { ...view, handle: screen.getByRole('separator', { name: 'Resize console' }) };
}

const height = (handle) => Number(handle.getAttribute('aria-valuenow'));
// jsdom has no PointerEvent, so fireEvent.pointer* would drop clientY.
const pointer = (el, type, clientY) =>
  // A real drag's moves say the button is held; a move without it is a lost release.
  fireEvent(el, new MouseEvent(type, {
    bubbles: true, cancelable: true, clientY, button: 0, buttons: type === 'pointerup' ? 0 : 1,
  }));

afterEach(() => { cleanup(); remove(SLICE); });

describe('console drawer resizing', () => {
  it('keeps room for both the app and the console', () => {
    expect(drawerBounds(600)).toEqual({ min: MIN_HEIGHT, max: 600 - MIN_APP });
    const tiny = drawerBounds(100);
    expect(tiny.max).toBeGreaterThan(0);
    expect(tiny.max).toBeLessThan(100);
  });

  it('follows a drag from the top edge, stops at the minimum and remembers', () => {
    const { handle } = openConsole();
    pointer(handle, 'pointerdown', 500);
    expect(document.documentElement.dataset.cursorLock).toBe('ns-resize');
    pointer(handle, 'pointermove', 440);
    expect(height(handle)).toBe(DEFAULT_HEIGHT + 60);
    pointer(handle, 'pointerup', 440);
    expect(document.documentElement.dataset.cursorLock).toBeUndefined();
    expect(read(SLICE)).toBe(DEFAULT_HEIGHT + 60);

    pointer(handle, 'pointerdown', 440);
    pointer(handle, 'pointermove', 2000);
    pointer(handle, 'pointerup', 2000);
    expect(height(handle)).toBe(MIN_HEIGHT);
  });

  it('resizes from the keyboard, survives a remount and resets on double-click', () => {
    const first = openConsole();
    fireEvent.keyDown(first.handle, { key: 'ArrowUp' });
    fireEvent.keyDown(first.handle, { key: 'ArrowUp', shiftKey: true });
    expect(height(first.handle)).toBe(DEFAULT_HEIGHT + 80);
    first.unmount();

    const { handle } = openConsole();
    expect(height(handle)).toBe(DEFAULT_HEIGHT + 80);
    fireEvent.doubleClick(handle);
    expect(height(handle)).toBe(DEFAULT_HEIGHT);
    expect(read(SLICE)).toBeNull();
  });
});
