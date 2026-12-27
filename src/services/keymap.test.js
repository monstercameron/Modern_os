import { describe, it, expect, vi } from 'vitest';
import { createKeymap, parseChord, descriptorId } from './keymap.js';

const keydown = (keymap, init) => {
  const handlers = {};
  keymap.attach({ addEventListener: (type, fn) => { handlers[type] = fn; }, removeEventListener: () => {} });
  return () => handlers.keydown({ preventDefault: () => {}, target: null, ...init });
};

describe('$alt', () => {
  it('is Alt unless $mod already holds it', () => {
    const id = (mod) => descriptorId(parseChord('$mod+$alt+1', mod));
    expect(id('control+shift')).toBe('ctrl+alt+shift+1');
    expect(id('control')).toBe('ctrl+alt+1');
    expect(id('meta')).toBe('alt+meta+1');
    expect(id('alt')).toBe('alt+shift+1');
    expect(id('control+alt')).toBe('ctrl+alt+shift+1');
  });

  it('is re-keyed by setMod', () => {
    const keymap = createKeymap({ mod: 'control+shift' });
    keymap.bind('$mod+$alt+y', () => {});
    keymap.setMod('alt');
    expect(keymap.list()[0].id).toBe('alt+shift+y');
  });
});

describe('setMod', () => {
  it('does not strand bindings that unregister afterwards', () => {
    const keymap = createKeymap({ mod: 'control' });
    const off = keymap.bind('$mod+x', () => {});
    keymap.setMod('alt');
    off();
    expect(keymap.list()).toEqual([]);
  });

  it('keeps the newest binding in front', () => {
    const keymap = createKeymap({ mod: 'control' });
    const older = vi.fn();
    const newer = vi.fn();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    keymap.bind('$mod+x', older);
    keymap.bind('$mod+x', newer);
    keymap.setMod('alt');
    keydown(keymap, { key: 'x', code: 'KeyX', altKey: true, ctrlKey: false, shiftKey: false, metaKey: false })();
    expect(newer).toHaveBeenCalledTimes(1);
    expect(older).not.toHaveBeenCalled();
    console.warn.mockRestore();
  });
});

describe('repeat', () => {
  it('is ignored only when the binding asks', () => {
    const keymap = createKeymap({ mod: 'alt' });
    const once = vi.fn();
    const many = vi.fn();
    keymap.bind('$mod+x', once, { repeat: false });
    const base = { ctrlKey: false, shiftKey: false, metaKey: false, altKey: true, repeat: true };
    keydown(keymap, { ...base, key: 'x', code: 'KeyX' })();
    const k2 = createKeymap({ mod: 'alt' });
    k2.bind('$mod+left', many);
    keydown(k2, { ...base, key: 'ArrowLeft', code: 'ArrowLeft' })();
    expect(once).not.toHaveBeenCalled();
    expect(many).toHaveBeenCalledTimes(1);
  });
});
