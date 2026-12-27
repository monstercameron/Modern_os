// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';

import App from '../../App.jsx';
import { ThemeProvider } from '../../ThemeContext.jsx';
import { SettingsProvider } from '../../hooks/useSettings.jsx';
import { store, dispatch, actions } from '../../kernel/index.js';
import { reducer, initialState } from '../../kernel/reducer.js';
import { APPS } from '../../config/apps.js';
import { read, remove } from '../../services/persistence.js';
import { getAgentOverlay, resetAgentOverlay, toggleAgentOverlay } from './overlayStore.js';

/**
 * The overlay agent: it must cover the desktop without rearranging it, know
 * which windows it is being asked about, and never pass a local answer off as
 * one from Codex or Claude.
 */

let container;

const mount = () => ({ container } = render(
  <SettingsProvider>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </SettingsProvider>,
));

beforeEach(() => {
  remove('agentOverlayAde');
  resetAgentOverlay();
  store.replaceState(reducer(initialState, actions.setEnv({
    viewport: { w: 1400, h: 900 }, gap: 8,
  })));
  mount();
});

afterEach(() => {
  cleanup();
  resetAgentOverlay();
});

const q = (selector) => container.querySelector(selector);
const click = (selector) => act(() => { fireEvent.click(q(selector)); });
const run = (action) => act(() => { dispatch(action); });
const open = (id) => run(actions.openWindow(APPS.find((a) => a.id === id), {}));
const idOf = (appId) => store.getState().windows.find((w) => w.appId === appId)?.id;
const contextToggle = (appId) => `[data-context-window="${idOf(appId)}"]`;
const input = () => q('[aria-label="Agent overlay input"]');
const escape = () => act(() => { fireEvent.keyDown(document.activeElement, { key: 'Escape' }); });
const ask = async (text) => {
  act(() => { fireEvent.change(input(), { target: { value: text } }); });
  await act(async () => { fireEvent.submit(input().closest('form')); });
};
const lastReply = () => getAgentOverlay().messages.at(-1);
const layout = () => store.getState().windows.map((w) => [w.id, w.b, w.z, w.floating, w.ws]);

const desktop = () => {
  run(actions.closeLauncher());
  open('calculator');
  open('notes');
};

describe('opening and closing', () => {
  it('toggles from the taskbar without moving anything', () => {
    desktop();
    const before = layout();

    click('[data-agent-toggle]');
    expect(q('[data-agent-overlay]')).toBeTruthy();
    expect(layout()).toEqual(before);
    expect(q('[data-agent-toggle]').getAttribute('aria-expanded')).toBe('true');

    click('[data-agent-toggle]');
    expect(getAgentOverlay().open).toBe(false);
    expect(layout()).toEqual(before);
  });

  it('takes the keyboard and gives it back on Escape', () => {
    desktop();
    const was = q('[aria-label="Start"]');
    act(() => was.focus());

    act(() => toggleAgentOverlay());
    expect(document.activeElement).toBe(input());

    escape();
    expect(getAgentOverlay().open).toBe(false);
    expect(document.activeElement).toBe(was);
  });

  it('closes above the start screen and leaves it open', () => {
    act(() => toggleAgentOverlay());
    escape();
    expect(getAgentOverlay().open).toBe(false);
    expect(store.getState().launcherOpen).toBe(true);
  });

  it('keeps the conversation across closing and reopening', async () => {
    desktop();
    click('[data-agent-toggle]');
    await ask('what is open?');
    escape();
    click('[data-agent-toggle]');
    expect(getAgentOverlay().messages).toHaveLength(2);
    expect(q('[data-agent-overlay] [role="log"]').textContent).toContain('what is open?');
  });
});

describe('window shortcuts', () => {
  it('leave the windows behind the overlay alone', () => {
    desktop();
    click('[data-agent-toggle]');
    const before = layout();
    const chord = (key, code) => act(() => {
      fireEvent.keyDown(input(), { key, code, ctrlKey: true, shiftKey: true });
    });

    chord('X', 'KeyX');
    chord('V', 'KeyV');
    expect(layout()).toEqual(before);

    // The same chord does act once the overlay is gone.
    click('[data-agent-toggle]');
    act(() => { fireEvent.keyDown(window, { key: 'X', code: 'KeyX', ctrlKey: true, shiftKey: true }); });
    expect(layout()).not.toEqual(before);
  });
});

describe('window context', () => {
  it('preselects the focused window and lets others be added and removed', () => {
    desktop();
    click('[data-agent-toggle]');

    expect(q(contextToggle('notes')).getAttribute('aria-pressed')).toBe('true');
    expect(q(contextToggle('calculator')).getAttribute('aria-pressed')).toBe('false');
    expect(q(contextToggle('notes')).textContent).toMatch(/workspace 1 · tiled · focused/);

    click(contextToggle('calculator'));
    click(contextToggle('notes'));
    expect(getAgentOverlay().contextIds).toEqual([idOf('calculator')]);
  });

  it('answers about, and acts on, only the picked windows', async () => {
    desktop();
    click('[data-agent-toggle]');
    click(contextToggle('notes'));
    click(contextToggle('calculator'));

    await ask('describe these');
    expect(lastReply().text).toContain('Calculator');
    expect(lastReply().text).not.toContain('Notes');

    await ask('move these to workspace 2');
    const at = (appId) => store.getState().windows.find((w) => w.appId === appId).ws;
    expect([at('calculator'), at('notes')]).toEqual([2, 1]);

    await ask('close all of these');
    expect(store.getState().windows.map((w) => w.appId)).toEqual(['notes']);
  });

  it('does nothing to the focused window when the context is empty', async () => {
    desktop();
    click('[data-agent-toggle]');
    click(contextToggle('notes'));

    await ask('close this');
    expect(store.getState().windows).toHaveLength(2);
    expect(lastReply().text).toMatch(/no window is in context/i);
  });

  it('keeps the keyboard when a request opens a window, and hands that window focus on close', async () => {
    desktop();
    click('[data-agent-toggle]');
    await ask('open terminal');
    expect(document.activeElement).toBe(input());

    escape();
    const terminal = q(`[data-window-id="${idOf('terminal')}"]`);
    expect(terminal.contains(document.activeElement)).toBe(true);
  });
});

describe('choosing an agent', () => {
  it('says plainly that the chosen one is not connected, and credits replies to the local agent', async () => {
    click('[data-agent-toggle]');
    for (const [id, label] of [['claude-code', 'Claude Code'], ['codex', 'Codex']]) {
      click(`[data-ade="${id}"]`);
      expect(q('[data-agent-notice]').textContent).toContain(`${label} is not connected yet`);
      await ask('workspaces');
      expect(lastReply().from).toBe('local');
    }
  });

  it('remembers the choice across reloads', () => {
    click('[data-agent-toggle]');
    click('[data-ade="claude-code"]');
    expect(read('agentOverlayAde', null)).toBe('claude-code');

    cleanup();
    resetAgentOverlay();
    mount();
    click('[data-agent-toggle]');
    expect(q('[data-ade="claude-code"]').getAttribute('aria-pressed')).toBe('true');
  });
});
