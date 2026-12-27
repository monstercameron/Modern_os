// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';

import { ThemeProvider } from '../../ThemeContext.jsx';
import { SettingsProvider } from '../../hooks/useSettings.jsx';
import { APPS } from '../../config/apps.js';
import { store, actions } from '../../kernel/index.js';
import { reducer, initialState } from '../../kernel/reducer.js';
import { resetExampleData } from './exampleData.js';
import { clearIntents } from './intents.js';

/**
 * No dead controls.
 *
 * Every app is a pretend one, which is fine, but a button that does nothing is
 * not a pretence of anything. This clicks each control in each app, each time on
 * a fresh copy, and fails if the screen, the desktop and storage are all exactly
 * as they were.
 *
 * Skipped on purpose: disabled controls, and the choice that is already chosen.
 * A control that only works after you have typed something should be disabled
 * until then.
 */

const CONTROLS = [
  // Anything that shows a pointing hand had better answer to it.
  // (A native colour picker is all browser chrome, which jsdom cannot show.)
  '.cursor-pointer:not(input, select, textarea, label, :has(button, input, select, label))',
  'button', '[role="button"]', '[role="switch"]', '[role="tab"]', '[role="menuitem"]',
  'input[type="checkbox"]', 'input[type="radio"]', 'a[href]',
].join(',');

/** Their whole effect is a file dialog or a download, which jsdom cannot see. */
const LEAVES_THE_PAGE = { settings: /^(Export|Import) Settings$/ };

const nameOf = (el) =>
  (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title')
    || el.closest('label')?.textContent || el.tagName).replace(/\s+/g, ' ').trim().slice(0, 60);

const alreadyChosen = (el) =>
  el.disabled
  || el.getAttribute('aria-disabled') === 'true'
  || el.getAttribute('aria-pressed') === 'true' && !el.matches('[data-toggle]')
  || el.getAttribute('aria-selected') === 'true'
  || Boolean(el.getAttribute('aria-current'))
  || (el.type === 'radio' && el.checked);

/** Everything a click could be expected to change. */
const snapshot = () => JSON.stringify([
  document.documentElement.outerHTML,
  [...document.querySelectorAll('input, textarea, select')].map((f) => [f.value, f.checked]),
  document.activeElement === document.body ? null : nameOf(document.activeElement),
  store.getState(),
  Object.keys({ ...localStorage }).length,
  Array.from({ length: localStorage.length }, (_, i) => localStorage.getItem(localStorage.key(i))),
]);

function fresh(Component) {
  cleanup();
  localStorage.clear();
  resetExampleData();
  clearIntents();
  document.documentElement.removeAttribute('style');
  store.replaceState(reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 })));
  return render(
    <SettingsProvider>
      <ThemeProvider><Component /></ThemeProvider>
    </SettingsProvider>,
  );
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

/**
 * Click through `path` on a fresh copy of the app. The last step is the one
 * under test; the earlier ones only open the screen it is on.
 */
function walk(Component, path) {
  const { container } = fresh(Component);
  // An open dialog covers everything behind it, so only its controls count.
  const reachable = () => [...(container.querySelector('[aria-modal="true"]') ?? container).querySelectorAll(CONTROLS)];
  const find = (name) => reachable().find((el) => nameOf(el) === name);
  for (const name of path.slice(0, -1)) {
    const opener = find(name);
    if (!opener) return null;
    act(() => { fireEvent.click(opener); });
  }
  const el = find(path.at(-1));
  if (!el || alreadyChosen(el)) return null;
  const before = snapshot();
  act(() => { fireEvent.click(el); });
  return {
    changed: snapshot() !== before,
    shown: reachable().map(nameOf),
  };
}

describe('every control in every app does something', () => {
  for (const app of APPS) {
    it(app.id, () => {
      const { container } = fresh(app.content);
      const seen = new Set([...container.querySelectorAll(CONTROLS)].map(nameOf));
      // The first screen, then whatever each of those controls opens.
      const queue = [...seen].map((name) => [name]);
      const dead = [];
      for (const path of queue) {
        if (LEAVES_THE_PAGE[app.id]?.test(path.at(-1))) continue;
        const result = walk(app.content, path);
        if (!result) continue;
        if (!result.changed) dead.push(path.join(' > '));
        if (path.length > 1) continue;
        for (const name of result.shown) {
          if (seen.has(name)) continue;
          seen.add(name);
          queue.push([...path, name]);
        }
      }
      expect(dead, `${app.id}: controls that did nothing`).toEqual([]);
    }, 120000);
  }
});

describe('every console suggestion gets a real answer', () => {
  /** Open the app's console, press the suggestion, and read what came back. */
  async function ask(Component, pick) {
    const { container } = fresh(Component);
    const opener = container.querySelector('[title="Open the app console"]');
    if (!opener) return null;
    act(() => { fireEvent.click(opener); });
    const drawer = container.querySelector('[data-app-console]');
    const chips = [...drawer.querySelectorAll('button')].filter((b) => !b.hasAttribute('aria-label') && b.textContent);
    if (pick === undefined) return chips.map((b) => b.textContent);
    await act(async () => {
      fireEvent.click(chips.find((b) => b.textContent === pick));
      await vi.advanceTimersByTimeAsync(3000);
    });
    return [...drawer.querySelectorAll('[role="log"] pre')].at(-1)?.textContent ?? '';
  }

  for (const app of APPS) {
    it(app.id, async () => {
      const unanswered = [];
      for (const suggestion of (await ask(app.content)) ?? []) {
        const reply = await ask(app.content, suggestion);
        // The fallback is the help text; a throw is reported as a failure.
        if (/console\. Type a request in plain words|^That failed|^Unknown command/.test(reply) || reply === suggestion) {
          if (suggestion !== '/help') unanswered.push(`${suggestion} -> ${reply.split('\n')[0]}`);
        }
      }
      expect(unanswered, `${app.id}: suggestions the console cannot answer`).toEqual([]);
    }, 60000);
  }
});

describe('reset example data', () => {
  it('puts back what you changed', () => {
    const Tasks = APPS.find((a) => a.id === 'tasks').content;
    const { container } = fresh(Tasks);
    const field = container.querySelector('[placeholder="Add a task and press Enter"]');
    act(() => { fireEvent.change(field, { target: { value: 'Water the plants' } }); });
    act(() => { fireEvent.submit(field.closest('form')); });
    expect(container.textContent).toContain('Water the plants');

    // Saved: it is still there when the app is opened again.
    cleanup();
    const again = render(
      <SettingsProvider><ThemeProvider><Tasks /></ThemeProvider></SettingsProvider>,
    ).container;
    expect(again.textContent).toContain('Water the plants');

    act(() => { resetExampleData(); });
    expect(again.textContent).not.toContain('Water the plants');
  });
});

describe('the tile configurator, where the sweep cannot reach', () => {
  it('shows what you configure, and its placed widgets work', () => {
    const { container } = fresh(APPS.find((a) => a.id === 'tileconfig').content);
    const button = (name) => [...container.querySelectorAll('button')]
      .find((b) => b.getAttribute('aria-label') === name || b.textContent.startsWith(name));
    const press = (name) => act(() => { fireEvent.click(button(name)); });

    press('2×2, 2 by 2 tile');
    press('🎵Media Player');
    expect(container.textContent).toContain('Placed Widgets (1)');
    press('Pause media player');
    expect(button('Play media player')).toBeTruthy();

    press('Remove');
    press('✅Daily Tasks');
    press('Checklist, 1 of 3 done');
    expect(button('Checklist, 2 of 3 done')).toBeTruthy();

    press('Remove');
    press('🍅Pomodoro Timer');
    press('Start timer at 25:00');
    act(() => { vi.advanceTimersByTime(2000); });
    expect(button('Pause timer at 24:58')).toBeTruthy();

    press('Action 1');
    expect(container.textContent).toContain('Action 1 pressed (example action)');
    expect(container.querySelector('[data-preview-badge]').textContent).toBe('3');

    // Shrinking the tile under a widget drops the widget rather than breaking.
    press('1×1, 1 by 1 tile');
    expect(container.textContent).not.toContain('Placed Widgets');
  });
});
