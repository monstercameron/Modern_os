import { useCallback } from 'react';
import { useWindowField } from '../session/appState.js';

/**
 * The tabs of one console drawer. Each has its own transcript, draft, command
 * history and pending reply, and they last as long as the window does, whether
 * or not the drawer is showing, and across a reload.
 *
 * There is always at least one tab: closing the last leaves a fresh one for the
 * next time the drawer opens.
 */

let serial = 0;

const freshTab = (number) => ({
  id: ++serial,
  number,
  /** The first thing asked here names the tab. */
  title: null,
  messages: [],
  input: '',
  history: [],
  /** Index into `history` while stepping through it, and the draft set aside. */
  recalled: null,
  stash: '',
  busy: false,
});

const freeNumber = (tabs) => {
  let n = 1;
  while (tabs.some((t) => t.number === n)) n += 1;
  return n;
};

export const tabTitle = (tab) => tab.title ?? (tab.number === 1 ? 'Console' : `Console ${tab.number}`);

/** The history part of a tab once `value` has been asked in it. */
export const remember = (tab, value) => ({
  history: tab.history.at(-1) === value ? tab.history : [...tab.history, value],
  recalled: null,
  stash: '',
});

/**
 * One step through a tab's history, -1 for older and 1 for newer. Returns the
 * change to make to the tab, or null at either end. Stepping past the newest
 * entry brings back what was being typed.
 */
export function recall(tab, step) {
  const { history, recalled } = tab;
  if (!history.length || (recalled === null && step > 0)) return null;
  const to = (recalled ?? history.length) + step;
  if (to < 0) return null;
  const stash = recalled === null ? tab.input : tab.stash;
  if (to >= history.length) return { recalled: null, input: stash };
  return { recalled: to, input: history[to], stash };
}

const only = () => {
  const tab = freshTab(1);
  return { tabs: [tab], activeId: tab.id };
};

/** What of each tab is kept: the latest of its transcript and history. */
const KEPT = 100;

const isTab = (t) => Number.isInteger(t?.id) && Number.isInteger(t.number)
  && typeof t.input === 'string' && (t.title === null || typeof t.title === 'string')
  && Array.isArray(t.history) && t.history.every((h) => typeof h === 'string')
  && Array.isArray(t.messages)
  && t.messages.every((m) => typeof m?.id === 'string' && typeof m.text === 'string');

const isTabs = (saved) => Array.isArray(saved?.tabs) && saved.tabs.every(isTab)
  && saved.tabs.some((t) => t.id === saved.activeId);

const trim = (state) => ({
  ...state,
  tabs: state.tabs.map((t) => (t.messages.length > KEPT || t.history.length > KEPT
    ? { ...t, messages: t.messages.slice(-KEPT), history: t.history.slice(-KEPT) }
    : t)),
});

/** A reply still on its way went with the page, and new ids must not collide. */
const revive = (saved) => {
  serial = Math.max(serial, ...saved.tabs.map((t) => t.id));
  return {
    ...saved,
    tabs: saved.tabs.map((t) => ({ ...t, busy: false, recalled: null, stash: '' })),
  };
};

export function useConsoleTabs() {
  const [state, setState] = useWindowField('console.tabs', only, isTabs, { revive, trim });

  /** `change` gets the tab and returns what differs. A closed tab is left alone. */
  const update = useCallback((id, change) => setState((was) => ({
    ...was,
    tabs: was.tabs.map((t) => (t.id === id ? { ...t, ...change(t) } : t)),
  })), [setState]);

  const select = useCallback((id) => setState((was) => ({ ...was, activeId: id })), [setState]);

  const add = useCallback(() => setState((was) => {
    const tab = freshTab(freeNumber(was.tabs));
    return { tabs: [...was.tabs, tab], activeId: tab.id };
  }), [setState]);

  const close = useCallback((id) => setState((was) => {
    const at = was.tabs.findIndex((t) => t.id === id);
    if (at < 0) return was;
    const tabs = was.tabs.filter((t) => t.id !== id);
    if (!tabs.length) return only();
    // The neighbour that slides into its place, or the one before at the end.
    const activeId = was.activeId === id ? tabs[Math.min(at, tabs.length - 1)].id : was.activeId;
    return { tabs, activeId };
  }), [setState]);

  const active = state.tabs.find((t) => t.id === state.activeId);

  return { tabs: state.tabs, active, update, select, add, close };
}
