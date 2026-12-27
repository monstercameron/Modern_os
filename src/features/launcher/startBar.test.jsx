// @vitest-environment jsdom
/**
 * The start screen's header: the count in the filter, and the hints behind the
 * "?" button, which a screen reader must have whether or not they are showing.
 */
import React, { useState } from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';

import { StartBar } from './StartBar.jsx';

afterEach(cleanup);

/** The bar as the board holds it, with a filter that really changes. */
function Board({ onClear, onStep, onShowAll, onBoardKey }) {
  const [query, setQuery] = useState('');
  return (
    <div onKeyDown={onBoardKey}>
      <StartBar
        query={query}
        onQuery={setQuery}
        onClear={() => { setQuery(''); onClear?.(); }}
        count={query ? '3 of 36' : '36 apps'}
        zoom={1}
        onZoom={() => {}}
        onStep={onStep ?? (() => {})}
        onShowAll={onShowAll ?? (() => {})}
      />
      <button type="button">a tile</button>
    </div>
  );
}

const mount = (props) => {
  const { container } = render(<Board {...props} />);
  const $ = (selector) => container.querySelector(selector);
  return {
    $,
    help: $('[aria-label="Keyboard and mouse help"]'),
    panel: () => $('[role="group"][aria-label="Keyboard and mouse"]'),
    tile: [...container.querySelectorAll('button')].at(-1),
  };
};

const shown = (panel) => !panel.classList.contains('sr-only');

describe('start screen header', () => {
  it('keeps the count inside the filter box, and offers Clear while filtering', () => {
    const onClear = vi.fn();
    const { $ } = mount({ onClear });
    const box = $('[data-filter-box]');
    expect(box.textContent).toBe('36 apps');
    expect($('[aria-label="Clear filter"]')).toBeNull();

    fireEvent.change($('[aria-label="Filter apps"]'), { target: { value: 'te' } });
    expect(box.textContent).toBe('3 of 36');
    fireEvent.click($('[aria-label="Clear filter"]'));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect($('[aria-label="Filter apps"]').value).toBe('');
  });

  it('gives a screen reader every hint without showing the list', () => {
    const { help, panel } = mount();
    expect(help.getAttribute('aria-expanded')).toBe('false');
    expect(shown(panel())).toBe(false);
    // Out of sight only: not hidden from assistive tech.
    expect(panel().closest('[hidden], [aria-hidden="true"], [inert]')).toBeNull();

    const described = document.getElementById(help.getAttribute('aria-describedby')).textContent;
    for (const hint of [
      'Move between tiles', 'Enter or click', 'Open and keep Start up',
      'Shift+Enter or hold a tile', 'Place it on the desktop', 'PageUp or PageDown', 'Pan the board',
    ]) expect(described).toContain(hint);
    expect(document.getElementById(help.getAttribute('aria-controls'))).toBe(panel());
  });

  it('shows the list on a press and puts it away on another', () => {
    const { help, panel } = mount();
    fireEvent.click(help);
    expect(help.getAttribute('aria-expanded')).toBe('true');
    expect(shown(panel())).toBe(true);
    fireEvent.click(help);
    expect(shown(panel())).toBe(false);
  });

  it('takes Escape for itself while the list is up', () => {
    const onBoardKey = vi.fn();
    const onWindowKey = vi.fn();
    window.addEventListener('keydown', onWindowKey);
    const { help, panel } = mount({ onBoardKey });

    fireEvent.click(help);
    fireEvent.keyDown(help, { key: 'Escape' });
    expect(shown(panel())).toBe(false);
    expect(onBoardKey).not.toHaveBeenCalled();
    expect(onWindowKey).not.toHaveBeenCalled();

    // With the list away, Escape is the board's and the keymap's again.
    fireEvent.keyDown(help, { key: 'Escape' });
    expect(onBoardKey).toHaveBeenCalledTimes(1);
    expect(onWindowKey).toHaveBeenCalledTimes(1);
    window.removeEventListener('keydown', onWindowKey);
  });

  it('closes on a press or a key elsewhere, and on focus moving on', () => {
    const { help, panel, tile } = mount();
    fireEvent.click(help);
    fireEvent.pointerDown(panel());
    fireEvent.keyDown(help, { key: 'Shift' });
    expect(shown(panel())).toBe(true);
    fireEvent.pointerDown(tile);
    expect(shown(panel())).toBe(false);

    fireEvent.click(help);
    fireEvent.keyDown(tile, { key: 't' });
    expect(shown(panel())).toBe(false);

    act(() => { help.focus(); });
    fireEvent.click(help);
    act(() => { tile.focus(); });
    expect(shown(panel())).toBe(false);
  });

  it('leaves the keyboard where it is when pressed with a pointer', () => {
    const { help } = mount();
    expect(fireEvent.mouseDown(help)).toBe(false);
  });

  it('still steps the zoom and shows all apps', () => {
    const onStep = vi.fn();
    const onShowAll = vi.fn();
    const { $ } = mount({ onStep, onShowAll });
    fireEvent.click($('[aria-label="Zoom in"]'));
    fireEvent.click($('[aria-label="Zoom out"]'));
    fireEvent.click($('[data-round-button]'));
    expect(onStep.mock.calls).toEqual([[1], [-1]]);
    expect(onShowAll).toHaveBeenCalledTimes(1);
  });
});
