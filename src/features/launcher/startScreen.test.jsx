// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';

import { ThemeProvider } from '../../ThemeContext.jsx';
import { APPS } from '../../config/apps.js';
import { AppList, groupByLetter, ALPHABET } from './AppList.jsx';
import { turnstileIn, turnstileOut, TURNSTILE } from './turnstile.js';

afterEach(cleanup);

const list = (props) => render(
  <ThemeProvider>
    <AppList apps={APPS} badges={{ email: 3 }} onOpen={() => {}} onBack={() => {}} {...props} />
  </ThemeProvider>,
).container;

describe('all apps', () => {
  it('groups every app under its letter, in order', () => {
    const groups = groupByLetter(APPS);
    expect(groups.flatMap((g) => g.apps)).toHaveLength(APPS.length);
    const order = groups.map((g) => ALPHABET.indexOf(g.letter));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    for (const g of groups) for (const a of g.apps) expect(a.title[0].toLowerCase()).toBe(g.letter);
  });

  it('opens the jump grid from a letter, with empty letters disabled', () => {
    const c = list();
    fireEvent.click(c.querySelector('button[aria-label^="Letter a"]'));
    const letters = [...c.querySelectorAll('[data-jump-grid] button')];
    expect(letters).toHaveLength(ALPHABET.length);
    expect(letters.find((b) => b.textContent === 'm').disabled).toBe(false);
    expect(letters.find((b) => b.textContent === 'z').disabled).toBe(true);

    act(() => { fireEvent.click(letters.find((b) => b.textContent === 'm')); });
    expect(document.activeElement.dataset.appRow).toBe('maps');
  });

  it('jumps on a typed letter, and Escape leaves one level at a time', () => {
    const onBack = vi.fn();
    const c = list({ onBack });
    fireEvent.keyDown(c.querySelector('[data-app-list] > div:nth-child(2)'), { key: 't' });
    expect(document.activeElement.dataset.appRow).toBe('taskmgr');

    fireEvent.click(c.querySelector('button[aria-label^="Letter t"]'));
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(onBack).not.toHaveBeenCalled();
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('opens an app from its row', () => {
    const onOpen = vi.fn();
    const c = list({ onOpen });
    fireEvent.click(c.querySelector('[data-app-row="notes"]'));
    expect(onOpen.mock.calls[0][0].id).toBe('notes');
    expect(onOpen.mock.calls[0][1]).toHaveProperty('tilePosition');
  });
});

describe('turnstile', () => {
  /** A board of two tiles side by side, which jsdom will not lay out itself. */
  const board = () => {
    const root = document.createElement('div');
    root.getBoundingClientRect = () => ({ left: 0, right: 400, width: 400, top: 0 });
    for (const [i, id] of ['a', 'b'].entries()) {
      const tile = document.createElement('div');
      tile.dataset.tile = id;
      tile.getBoundingClientRect = () => ({ left: i * 200, right: i * 200 + 190, top: 0 });
      tile.animate = vi.fn(() => ({ cancel() {} }));
      root.append(tile);
    }
    return [root, ...root.children];
  };
  const delay = (tile) => tile.animate.mock.calls[0][1].delay;

  it('swings in left to right about the board edge', () => {
    const [root, a, b] = board();
    turnstileIn(root);
    expect(delay(a)).toBe(0);
    expect(delay(b)).toBe(TURNSTILE.in.stagger);
    expect(b.animate.mock.calls[0][0][0].transformOrigin).toBe('-200px 50%');
  });

  it('lets the launched tile leave last, and scales with speed', () => {
    const [root, a, b] = board();
    turnstileOut(root, { speed: 2, last: 'a' });
    expect(delay(a)).toBeGreaterThan(delay(b));
    expect(b.animate.mock.calls[0][1].duration).toBe(TURNSTILE.out.duration * 2);
  });
});
