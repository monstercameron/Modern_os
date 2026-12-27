// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ThemeProvider } from '../../ThemeContext.jsx';
import { SettingsProvider } from '../../hooks/useSettings.jsx';
import { store, dispatch, actions } from '../../kernel/index.js';
import eventBus from '../../utils/eventBus.js';
import { APP_CONSOLE_ASK } from '../agent/desktopAgent.js';
// The registry first, as in the app: entering the cycle at AppFrame breaks it.
import '../../config/apps.js';
import { AppFrame } from './AppFrame.jsx';
import { recall, remember } from './useConsoleTabs.js';

/** Answers "echo: …"; a question starting "wait" is answered when the test says so. */
let answer;
const handler = (text) => (text.startsWith('wait')
  ? new Promise((resolve) => { answer = resolve; })
  : `echo: ${text}`);

let user;

beforeEach(() => {
  user = userEvent.setup();
  render(
    <SettingsProvider>
      <ThemeProvider>
        <AppFrame appId="text" title="Text" console={{ handler, intro: 'Hello from Text.' }}>body</AppFrame>
      </ThemeProvider>
    </SettingsProvider>,
  );
});

afterEach(cleanup);

const open = () => user.click(screen.getByTitle('Open the app console'));
const prompt = () => screen.getByRole('textbox', { name: 'Ask Text something' });
const log = () => screen.getByRole('log');
const tabs = () => screen.queryAllByRole('tab');
const names = () => tabs().map((t) => t.getAttribute('aria-label'));
const tab = (name) => screen.getByRole('tab', { name });
const current = () => tabs().find((t) => t.getAttribute('aria-selected') === 'true').getAttribute('aria-label');
const addTab = () => user.click(screen.getByRole('button', { name: 'New tab' }));
const drawer = () => document.querySelector('[data-app-console]:not([inert])');
const ask = (text) => user.type(prompt(), `${text}{Enter}`);

describe('console tabs', () => {
  it('opens on one tab that owns the panel, in place of a title', async () => {
    await open();
    expect(names()).toEqual(['Console']);
    expect(screen.getByRole('tablist', { name: 'Text console tabs' })).toBeTruthy();
    const panel = screen.getByRole('tabpanel', { name: 'Console' });
    expect(tab('Console').getAttribute('aria-controls')).toBe(panel.id);
    expect(panel.textContent).toContain('Hello from Text.');
    expect(drawer().textContent).not.toContain('Text console');
    expect(document.activeElement).toBe(prompt());
  });

  it('keeps each tab its own transcript, draft and name, ready to type in', async () => {
    await open();
    await ask('first question');
    await user.type(prompt(), 'half typed');

    await addTab();
    expect(document.activeElement).toBe(prompt());
    expect(prompt().value).toBe('');
    expect(log().textContent).toBe('appHello from Text.');
    expect(names()).toEqual(['first question', 'Console 2']);

    await user.keyboard('other draft');
    await user.click(tab('first question'));
    expect(document.activeElement).toBe(prompt());
    expect(prompt().value).toBe('half typed');
    expect(log().textContent).toContain('echo: first question');
    // The caret is at the end, so typing carries the draft on.
    await user.keyboard('!');
    expect(prompt().value).toBe('half typed!');

    await user.click(tab('Console 2'));
    expect(prompt().value).toBe('other draft');
    expect(log().textContent).not.toContain('first question');
  });

  it('delivers a reply to the tab that asked', async () => {
    await open();
    await ask('wait for it');
    expect(log().textContent).toContain('thinking…');

    await addTab();
    expect(log().textContent).not.toContain('thinking…');
    await ask('meanwhile');
    expect(log().textContent).toContain('echo: meanwhile');

    await act(async () => { answer('here it is'); });
    expect(log().textContent).not.toContain('here it is');
    await user.click(tab('wait for it'));
    expect(log().textContent).toContain('here it is');
    expect(log().textContent).not.toContain('thinking…');
  });

  it('drops the reply to a tab that has been closed', async () => {
    await open();
    await ask('wait');
    await addTab();
    fireEvent.click(tab('wait').querySelector('[data-tab-close]'));
    await act(async () => { answer('too late'); });
    expect(names()).toEqual(['Console 2']);
    expect(drawer().textContent).not.toContain('too late');
  });

  it('steps through the history of the tab in front with Up and Down', async () => {
    await open();
    await ask('one');
    await ask('two');
    await user.type(prompt(), 'draft');
    await user.keyboard('{ArrowUp}');
    expect(prompt().value).toBe('two');
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(prompt().value).toBe('one');
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(prompt().value).toBe('draft');

    await addTab();
    await user.keyboard('{ArrowUp}');
    expect(prompt().value).toBe('');
    await ask('three');
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(prompt().value).toBe('three');
  });

  it('leaves the arrows to resize mode and to chords', async () => {
    await open();
    await ask('one');
    fireEvent.keyDown(prompt(), { key: 'ArrowUp', ctrlKey: true });
    fireEvent.keyDown(prompt(), { key: 'ArrowUp', altKey: true });
    act(() => { dispatch(actions.setResizeMode(true)); });
    fireEvent.keyDown(prompt(), { key: 'ArrowUp' });
    expect(prompt().value).toBe('');
    await addTab();
    act(() => { tab('Console 2').focus(); });
    fireEvent.keyDown(tab('Console 2'), { key: 'ArrowLeft' });
    expect(current()).toBe('Console 2');
    act(() => { dispatch(actions.setResizeMode(false)); });
    expect(store.getState().resizeMode).toBe(false);
    fireEvent.keyDown(tab('Console 2'), { key: 'ArrowLeft', ctrlKey: true });
    expect(current()).toBe('Console 2');
  });

  it('is one tab stop, moved through with the arrows, Home and End', async () => {
    await open();
    await addTab();
    await addTab();
    expect(tabs().map((t) => t.tabIndex)).toEqual([-1, -1, 0]);
    expect(tabs().flatMap((t) => [...t.querySelectorAll('button')])).toEqual([]);
    act(() => { tab('Console 3').focus(); });

    const steps = [
      ['{ArrowRight}', 'Console'],
      ['{ArrowLeft}', 'Console 3'],
      ['{Home}', 'Console'],
      ['{End}', 'Console 3'],
      ['{ArrowLeft}', 'Console 2'],
    ];
    for (const [key, name] of steps) {
      await user.keyboard(key);
      expect(current(), key).toBe(name);
      expect(document.activeElement, key).toBe(tab(name));
    }
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(tab('Console 2').id);

    // Enter goes on into the prompt.
    await user.keyboard('{Enter}');
    expect(document.activeElement).toBe(prompt());
  });

  it('sends what is typed at a tab to its prompt', async () => {
    await open();
    await addTab();
    act(() => { tab('Console 2').focus(); });
    await user.keyboard('{ArrowLeft}hi~');
    expect(prompt().value).toBe('hi~');
    expect(current()).toBe('Console');
  });

  it('closes with Delete and lands on the neighbour', async () => {
    await open();
    await addTab();
    await addTab();
    await user.click(tab('Console 2'));
    act(() => { tab('Console 2').focus(); });
    await user.keyboard('{Delete}');
    expect(names()).toEqual(['Console', 'Console 3']);
    expect(document.activeElement).toBe(tab('Console 3'));
    await user.keyboard('{Delete}');
    expect(document.activeElement).toBe(tab('Console'));
    // The free number is taken up again.
    await addTab();
    expect(names()).toEqual(['Console', 'Console 2']);
  });

  it('closes from the cross, a middle click or the screen reader button', async () => {
    await open();
    await addTab();
    await addTab();
    await addTab();

    // A cross on a tab behind closes that one and leaves the rest be.
    fireEvent.click(tab('Console').querySelector('[data-tab-close]'));
    expect(names()).toEqual(['Console 2', 'Console 3', 'Console 4']);
    expect(current()).toBe('Console 4');
    expect(document.activeElement).toBe(prompt());

    fireEvent(tab('Console 2'), new MouseEvent('auxclick', { bubbles: true, button: 1 }));
    expect(names()).toEqual(['Console 3', 'Console 4']);

    await user.click(screen.getByRole('button', { name: 'Close tab Console 4' }));
    expect(names()).toEqual(['Console 3']);
    expect(drawer()).not.toBeNull();
  });

  it('closes the drawer with the last tab, and opens fresh after', async () => {
    await open();
    await ask('forget me');
    fireEvent.click(tab('forget me').querySelector('[data-tab-close]'));
    expect(drawer()).toBeNull();

    await open();
    expect(names()).toContain('Console');
    expect(drawer().textContent).not.toContain('forget me');
    expect(document.activeElement).toBe(prompt());

    act(() => { tab('Console').focus(); });
    await user.keyboard('{Delete}');
    expect(drawer()).toBeNull();
    // The keyboard goes back to the hint that opens it.
    expect(document.activeElement).toBe(screen.getByTitle('Open the app console'));
  });

  it('keeps its tabs while the drawer is shut', async () => {
    await open();
    await ask('remember me');
    await addTab();
    await user.keyboard('unsent');
    for (const shut of [
      () => user.keyboard('{Escape}'),
      () => user.click(screen.getByRole('button', { name: 'Close console' })),
    ]) {
      await shut();
      expect(drawer()).toBeNull();
      await open();
      expect(current()).toBe('Console 2');
      expect(prompt().value).toBe('unsent');
      expect(names()).toEqual(['remember me', 'Console 2']);
      expect(document.activeElement).toBe(prompt());
    }
  });

  it('clears only the tab in front', async () => {
    await open();
    await ask('stays');
    await addTab();
    await ask('goes');
    await ask('/clear');
    expect(names()).toEqual(['stays', 'Console 2']);
    expect(log().textContent).toBe('appHello from Text.');
    await user.click(tab('stays'));
    expect(log().textContent).toContain('echo: stays');
  });

  it('puts a question from the desktop in the tab in front, leaving its draft', async () => {
    await open();
    await addTab();
    await user.keyboard('my draft');
    await act(async () => {
      eventBus.publish(APP_CONSOLE_ASK, { appId: 'text', text: 'from outside' });
      await new Promise((resolve) => setTimeout(resolve, 80));
    });
    expect(current()).toBe('from outside');
    expect(log().textContent).toContain('echo: from outside');
    expect(prompt().value).toBe('my draft');
  });
});

describe('a tab’s history', () => {
  const asked = (values) => values.reduce(
    (tab, value) => ({ ...tab, ...remember(tab, value) }),
    { history: [], recalled: null, stash: '', input: '' },
  );

  it('keeps a repeat once', () => {
    expect(asked(['a', 'a', 'b', 'a']).history).toEqual(['a', 'b', 'a']);
  });

  it('stops at both ends', () => {
    expect(recall(asked([]), -1)).toBeNull();
    expect(recall(asked(['a']), 1)).toBeNull();
    const oldest = { ...asked(['a']), ...recall(asked(['a']), -1) };
    expect(recall(oldest, -1)).toBeNull();
  });
});
