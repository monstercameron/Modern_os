// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import App from './App.jsx';
import { ThemeProvider } from './ThemeContext.jsx';
import { SettingsProvider } from './hooks/useSettings.jsx';
import { store, dispatch, actions } from './kernel/index.js';
import { reducer, initialState } from './kernel/reducer.js';
import { APPS } from './config/apps.js';
import { TileContent } from './features/tiles/content/index.jsx';
import { resolveTileLiveliness } from './features/tiles/tileLiveliness.js';
import keymap from './services/keymap.js';

const app = (id) => APPS.find((a) => a.id === id);
const run = (action) => act(() => { dispatch(action); });
const open = (id) => run(actions.openWindow(app(id), {}));

let container;
let user;

const desktop = () => {
  ({ container } = render(
    <SettingsProvider>
      <ThemeProvider>
        <App />
      </ThemeProvider>
    </SettingsProvider>,
  ));
};

beforeEach(() => {
  store.replaceState(reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 })));
  user = userEvent.setup();
});

afterEach(cleanup);

describe('calculator', () => {
  const display = () => container.querySelector('[aria-label="Expression"]');
  const calcWindow = () => display().closest('[data-window]');
  const history = () => display().closest('[data-window]').textContent;
  const key = (name) => [...calcWindow().querySelectorAll('button')].find((b) => b.textContent === name);

  beforeEach(() => {
    desktop();
    open('calculator');
  });

  it('closes a bracket from its own keys', async () => {
    for (const k of ['(', '1', '+', '2', ')', '*', '3', '=']) await user.click(key(k));
    expect(display().value).toBe('9');
  });

  it('takes typing as soon as the window opens', async () => {
    expect(document.activeElement).toBe(calcWindow());
    await user.keyboard('(12+3)*2');
    expect(display().value).toBe('(12+3)*2');
    await user.keyboard('{Backspace}4{Enter}');
    expect(display().value).toBe('60');
    await user.keyboard('{Escape}');
    expect(display().value).toBe('');
  });

  it('takes typing again when its window is focused again', async () => {
    open('notes');
    expect(document.activeElement).not.toBe(calcWindow());
    run(actions.focusWindow(calcWindow().dataset.windowId));
    await user.keyboard('7*6=');
    expect(display().value).toBe('42');
  });

  it('does not log an error for Enter on an empty display', async () => {
    await user.keyboard('{Enter}');
    expect(history()).toContain('0 in history');
  });

  it('leaves Enter meaning equals after keys are clicked', async () => {
    // A window control the pointer left the keyboard on must not get the Enter.
    calcWindow().querySelector('[data-tiled-action="min"]').focus();
    for (const k of ['8', '*', '8']) await user.click(key(k));
    await user.keyboard('{Enter}');
    expect(display().value).toBe('64');
  });

  it('lets a button reached by keyboard be pressed with Enter', async () => {
    act(() => { key('7').focus(); });
    await user.keyboard('{Enter}');
    expect(display().value).toBe('7');
  });

  it('types once, not twice, into its own display', async () => {
    await user.click(display());
    await user.keyboard('2+2{Enter}');
    expect(display().value).toBe('4');
    expect(history()).toContain('1 in history');
    await user.keyboard('{Escape}');
    expect(display().value).toBe('');
  });

  it('opens its console on ~ after a clicked key, and keeps its keys to it', async () => {
    await user.click(key('4'));
    await user.keyboard('~');
    const input = calcWindow().querySelector('[aria-label="Ask Calculator something"]');
    expect(document.activeElement).toBe(input);
    await user.keyboard('12{Backspace}{Escape}');
    expect(display().value).toBe('4');
    // The console hands the keyboard back, so typing carries on.
    await user.keyboard('2');
    expect(display().value).toBe('42');
  });

  it('leaves the desktop its Ctrl+Shift chords', async () => {
    await user.keyboard('5');
    await user.keyboard('{Control>}{Shift>}1{/Shift}{/Control}');
    expect(display().value).toBe('5');
    await user.keyboard('{Control>}{Shift>}x{/Shift}{/Control}');
    expect(store.getState().windows).toHaveLength(0);
  });

  it('leaves Enter and Escape to resize mode', async () => {
    await user.keyboard('1+1');
    await user.keyboard('{Control>}{Shift>}s{/Shift}{/Control}');
    expect(store.getState().resizeMode).toBe(true);
    await user.keyboard('{Enter}');
    expect(store.getState().resizeMode).toBe(false);
    expect(display().value).toBe('1+1');
  });
});

const windows = () => [...container.querySelectorAll('[data-window]')];
const terminalInput = (win) => win.querySelector('[aria-label="Terminal input"]');
const consoleInput = (win) => win.querySelector('[data-app-console] input');

describe('terminal', () => {
  beforeEach(() => {
    desktop();
    open('terminal');
  });

  it('takes typing as soon as the window opens, without focusing the prompt first', async () => {
    const [win] = windows();
    // A focused field would raise a touch keyboard nobody asked for.
    expect(document.activeElement).toBe(win);
    await user.keyboard('echo hi there');
    expect(terminalInput(win).value).toBe('echo hi there');
    await user.keyboard('{Enter}');
    expect(win.querySelector('pre:last-of-type').textContent).toBe('hi there');
  });

  it('takes typing, Backspace, Enter and the arrows when its window is focused again', async () => {
    const [win] = windows();
    const back = () => act(() => { win.focus(); });
    await user.keyboard('pwd{Enter}pwdx');
    back();
    await user.keyboard('{Backspace}');
    expect(terminalInput(win).value).toBe('pwd');
    back();
    await user.keyboard('{Enter}');
    expect(terminalInput(win).value).toBe('');
    expect(win.textContent).toContain('2 commands');
    back();
    await user.keyboard('{ArrowUp}');
    expect(terminalInput(win).value).toBe('pwd');
  });

  it('leaves the desktop its Ctrl+Shift chords, in the window and at the prompt', async () => {
    await user.keyboard('{Control>}{Shift>}v{/Shift}{/Control}');
    expect(store.getState().windows[0].floating).toBe(true);
    await user.keyboard('pwd{Enter}');
    await user.keyboard('{Control>}{Shift>}{ArrowUp}{/Shift}{/Control}');
    expect(terminalInput(windows()[0]).value).toBe('');
  });

  it('gives each window of the app its own console and prompt', async () => {
    open('terminal');
    const [first, second] = windows();
    expect(document.activeElement).toBe(second);
    await user.keyboard('~');
    expect(consoleInput(first)).toBeNull();
    expect(document.activeElement).toBe(consoleInput(second));
    await user.keyboard('{Escape}ls');
    expect(terminalInput(second).value).toBe('ls');
    expect(terminalInput(first).value).toBe('');
  });
});

describe('the ~ console', () => {
  beforeEach(desktop);

  it('opens from every app as soon as its window does, and closes again', async () => {
    const deaf = [];
    for (const { id } of APPS) {
      open(id);
      const [win] = windows();
      await user.keyboard('~');
      if (!consoleInput(win) || document.activeElement !== consoleInput(win)) deaf.push(id);
      run(actions.closeWindow(store.getState().windows[0].id));
    }
    // Agent opens with the caret in its own prompt, where a ~ is just a ~.
    expect(deaf).toEqual(['agent']);
  }, 60000);

  it('closes on Escape from its window, leaving the app as it was', async () => {
    open('calculator');
    const [win] = windows();
    await user.keyboard('12~');
    act(() => { win.focus(); });
    await user.keyboard('{Escape}');
    expect(win.querySelector('[data-app-console]:not([inert]) input')).toBeNull();
    expect(win.querySelector('[aria-label="Expression"]').value).toBe('12');
  });
});

describe('an empty desktop', () => {
  const hint = () => container.querySelector('[data-empty-hint]');

  beforeEach(desktop);

  it('says how to open apps once the start screen is shut', () => {
    expect(hint()).toBeNull();
    run(actions.closeLauncher());
    expect(hint().textContent).toContain('Ctrl+Shift+Space');
  });

  it('follows the window-manager modifier', () => {
    run(actions.closeLauncher());
    act(() => { keymap.setMod('alt'); });
    expect(hint().textContent).toContain('Alt+Space');
    act(() => { keymap.setMod('control+shift'); });
  });

  it('is gone while a window is on screen, and back when it is hidden', () => {
    open('notes');
    expect(hint()).toBeNull();
    run(actions.minimizeWindow(store.getState().windows[0].id));
    run(actions.closeLauncher());
    expect(hint()).not.toBeNull();
  });
});

describe('the screen', () => {
  it('carries no self-test badge', async () => {
    desktop();
    await act(() => new Promise((resolve) => requestAnimationFrame(() => resolve())));
    expect(container.textContent).not.toMatch(/tests:/i);
  });

  it('has no tile that only calls itself a tile', () => {
    for (const a of APPS) {
      const { container: face, unmount } = render(
        <ThemeProvider>
          <TileContent app={a} Icon={a.icon} badge={0} liveliness={resolveTileLiveliness({ size: a.size })} />
        </ThemeProvider>,
      );
      const bare = [...face.querySelectorAll('*')].filter((el) => el.textContent === 'Tile');
      expect(bare, a.id).toEqual([]);
      unmount();
    }
  });
});
