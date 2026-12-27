import { describe, it, expect, afterEach, vi } from 'vitest';
import { renderHook, cleanup, fireEvent } from '@testing-library/react';
import keymap, { MOD_CHOICES, RESERVED_CHORDS, SCOPES } from '../services/keymap.js';
import { useDesktopKeymap } from './useDesktopKeymap.js';
import { store, dispatch, actions } from '../kernel/index.js';
import { APPS } from '../config/apps.js';
import eventBus from '../utils/eventBus.js';

afterEach(() => {
  cleanup();
  keymap.setMod('control+shift');
});

const press = (key, code, extra = {}) =>
  fireEvent.keyDown(window, { key, code, ctrlKey: true, shiftKey: true, ...extra });

const open = (appId) => dispatch(actions.openWindow(APPS.find((a) => a.id === appId), {}));

describe('desktop bindings', () => {
  it.each(Object.keys(MOD_CHOICES))('never collide with $mod = %s', (mod) => {
    renderHook(() => useDesktopKeymap());
    keymap.setMod(mod);
    const seen = new Map();
    for (const b of keymap.list()) {
      const slot = `${b.scope}:${b.id}`;
      expect(seen.get(slot), `${slot} is bound by ${seen.get(slot)} and ${b.chord}`).toBeUndefined();
      seen.set(slot, b.chord);
    }
    for (const b of keymap.list()) {
      if (mod === 'control+shift') expect(RESERVED_CHORDS.has(b.id), b.id).toBe(false);
    }
  });

  it('leaves hidden windows alone while the start screen is open', () => {
    renderHook(() => useDesktopKeymap());
    open('settings');
    dispatch(actions.openLauncher());
    const before = store.getState().windows;
    for (const [key, code] of [['x', 'KeyX'], ['h', 'KeyH'], ['f', 'KeyF'], ['v', 'KeyV'], ['s', 'KeyS']]) {
      press(key, code);
    }
    expect(store.getState().windows).toBe(before);
    expect(store.getState().resizeMode).toBe(false);
  });

  it('does not repeat a close, and publishes the hidden-window picker', () => {
    renderHook(() => useDesktopKeymap());
    open('settings');
    dispatch(actions.closeLauncher());
    const count = store.getState().windows.length;
    press('x', 'KeyX', { repeat: true });
    expect(store.getState().windows).toHaveLength(count);

    const picker = vi.fn();
    const off = eventBus.subscribe('wm.hiddenPicker.toggle', picker);
    press('u', 'KeyU', { altKey: true });
    off();
    expect(picker).toHaveBeenCalledTimes(1);
  });

  it('cycles the split preference auto -> beside -> below -> auto', () => {
    renderHook(() => useDesktopKeymap());
    open('settings');
    dispatch(actions.closeLauncher());
    const seen = [1, 2, 3].map(() => {
      press('\\', 'Backslash');
      return store.getState().splitPreference;
    });
    expect(seen).toEqual(['v', 'h', null]);
  });

  it('resizes a floating window in resize mode instead of snapping it', () => {
    renderHook(() => useDesktopKeymap());
    open('settings');
    const id = store.getState().activeId;
    const win = () => store.getState().windows.find((w) => w.id === id);
    if (!win().floating) dispatch(actions.toggleFloating(id));
    dispatch(actions.closeLauncher());
    const { b, sn } = win();
    press('s', 'KeyS');
    fireEvent.keyDown(window, { key: 'ArrowRight', code: 'ArrowRight' });
    expect(win().sn).toBe(sn);
    expect(win().b).not.toEqual(b);
    expect(win().b.w).not.toBe(store.getState().env.viewport.w / 2);
    fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
    keymap.popScope(SCOPES.RESIZE);
  });
});
