// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent, waitFor } from '@testing-library/react';
import { MotionGlobalConfig } from 'framer-motion';

import { NotificationCenter } from '../../components/NotificationCenter.jsx';
import { ThemeProvider } from '../../ThemeContext.jsx';
import { SettingsProvider } from '../../hooks/useSettings.jsx';
import { store, dispatch, actions } from '../../kernel/index.js';
import { reducer, initialState } from '../../kernel/reducer.js';
import eventBus, { TOPICS } from '../../utils/eventBus.js';
import { APPS } from '../../config/apps.js';
import { DEMO, DEMO_INTERVAL } from './demo.js';
import { TOAST_MS } from './NotificationToast.jsx';
import { MAX_HISTORY, appIdFor } from './notifications.js';

const tree = (isOpen) => (
  <SettingsProvider>
    <ThemeProvider>
      <NotificationCenter isOpen={isOpen} onClose={() => {}} />
    </ThemeProvider>
  </SettingsProvider>
);

const tick = (ms) => act(() => { vi.advanceTimersByTime(ms); });
const toast = () => document.querySelector('[data-notification-toast]');
const badge = (id) => store.getState().badges[id] ?? 0;
const total = () => Object.values(store.getState().badges).reduce((a, b) => a + b, 0);
const rows = () => document.querySelectorAll('[aria-label^="Dismiss: "]').length;
const button = (name) => [...document.querySelectorAll('button')]
  .find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name);

function setHidden(hidden) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
}

// Pop-ups leave at once, so their removal can be waited for.
MotionGlobalConfig.skipAnimations = true;

let posted;
let off;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  store.replaceState(reducer(initialState, actions.setEnv({ viewport: { w: 1400, h: 900 }, gap: 8 })));
  posted = [];
  off = eventBus.subscribe(TOPICS.NOTIFICATION_NEW, (n) => posted.push(n));
});

afterEach(() => {
  off();
  cleanup();
  delete document.hidden;
  vi.useRealTimers();
});

describe('demo notifications', () => {
  it('name only real apps', () => {
    for (const app of Object.keys(DEMO)) {
      expect(APPS.some((a) => a.id === appIdFor({ app }))).toBe(true);
    }
  });

  it('post one every 15 seconds, never the same app twice running', () => {
    render(tree(false));
    const before = total();
    tick(DEMO_INTERVAL - 1);
    expect(posted).toHaveLength(0);
    tick(1);
    expect(posted).toHaveLength(1);
    expect(toast().textContent).toContain(posted[0].title);
    expect(total()).toBe(before + 1);
    for (let i = 0; i < 40; i += 1) tick(DEMO_INTERVAL);
    expect(posted).toHaveLength(41);
    posted.slice(1).forEach((n, i) => expect(n.app).not.toBe(posted[i].app));
  });

  it('take the pop-up away again, and never move focus', async () => {
    const { container } = render(<><input />{tree(false)}</>);
    const input = container.querySelector('input');
    input.focus();
    tick(DEMO_INTERVAL);
    expect(toast()).not.toBeNull();
    expect(document.activeElement).toBe(input);
    expect(toast().querySelector('[aria-live], [role="status"], [role="alert"]')).toBeNull();
    tick(TOAST_MS);
    // Removal happens on a real animation frame.
    vi.useRealTimers();
    await waitFor(() => expect(toast()).toBeNull());
  });

  it('do not pile up while the tab is hidden', () => {
    render(tree(false));
    tick(10000);
    setHidden(true);
    tick(DEMO_INTERVAL * 20);
    expect(posted).toHaveLength(0);
    setHidden(false);
    tick(DEMO_INTERVAL - 1);
    expect(posted).toHaveLength(0);
    tick(1);
    expect(posted).toHaveLength(1);
  });

  it('stop on pause, and stay stopped after a reload', () => {
    render(tree(true));
    const pause = () => document.querySelector('[role="switch"]');
    expect(pause().getAttribute('aria-checked')).toBe('false');
    act(() => { fireEvent.click(pause()); });
    tick(DEMO_INTERVAL * 3);
    expect(posted).toHaveLength(0);

    cleanup();
    render(tree(true));
    expect(pause().getAttribute('aria-checked')).toBe('true');
    tick(DEMO_INTERVAL * 3);
    expect(posted).toHaveLength(0);
    act(() => { fireEvent.click(pause()); });
    tick(DEMO_INTERVAL);
    expect(posted).toHaveLength(1);
  });

  it('leave no timer behind on unmount', () => {
    const { unmount } = render(tree(false));
    tick(DEMO_INTERVAL);
    unmount();
    tick(1000);
    tick(DEMO_INTERVAL * 5);
    expect(posted).toHaveLength(1);
  });

  it('open the app from the pop-up', () => {
    render(tree(false));
    tick(DEMO_INTERVAL);
    const { appId } = posted[0];
    act(() => { fireEvent.click(toast().querySelector('button')); });
    expect(store.getState().windows.some((w) => w.appId === appId)).toBe(true);
    expect(badge(appId)).toBe(0);
  });
});

describe('history and badges', () => {
  const send = (i) => act(() => {
    eventBus.publish(TOPICS.NOTIFICATION_NEW, { app: 'News', title: `item ${i}`, message: 'x' });
  });

  it('keeps no more than the cap', () => {
    render(tree(true));
    for (let i = 0; i < MAX_HISTORY + 20; i += 1) send(i);
    tick(1000);
    expect(rows()).toBe(MAX_HISTORY);
  });

  it('takes a dismissed notification off the badge', () => {
    render(tree(true));
    act(() => { dispatch(actions.setBadge('news', 2)); });
    send(1);
    send(2);
    act(() => { fireEvent.click(button('Dismiss: item 2')); });
    expect(badge('news')).toBe(1);
    act(() => { fireEvent.click(button('Clear all')); });
    expect(badge('news')).toBe(0);
  });

  it('marks an app\'s notifications read when its badge is cleared', () => {
    render(tree(true));
    act(() => { dispatch(actions.setBadge('news', 1)); });
    send(1);
    const row = () => button('Dismiss: item 1').parentElement.textContent;
    expect(row()).toContain('Unread');
    act(() => { dispatch(actions.clearBadge('news')); });
    expect(row()).not.toContain('Unread');
  });
});
