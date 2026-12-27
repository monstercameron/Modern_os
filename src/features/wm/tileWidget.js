/**
 * What each window's app would put on a small tile.
 *
 * The app stays mounted behind its miniature and publishes its own state here,
 * so a widget never shows anything its window does not. Keyed by window id:
 * two windows of one app are two entries. An app that publishes nothing keeps
 * its scaled view as its tile.
 */

import { createContext, useContext, useLayoutEffect, useRef, useSyncExternalStore } from 'react';

/** The id of the window an app is running in; null outside one. */
export const WidgetWindow = createContext(null);

const entries = new Map();
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/**
 * @param {object} data     - plain values only; compared as JSON
 * @param {object} [actions] - what the tile's buttons may call, by name
 */
export function useTileWidget(data, actions) {
  const id = useContext(WidgetWindow);
  const latest = useRef(actions);

  useLayoutEffect(() => {
    latest.current = actions;
    if (!id) return;
    const key = JSON.stringify(data);
    const entry = entries.get(id);
    if (entry?.key === key) {
      entry.actions = latest;
      return;
    }
    entries.set(id, { key, data, actions: latest });
    emit();
  });

  useLayoutEffect(() => () => {
    if (id && entries.delete(id)) emit();
  }, [id]);
}

/** The window's { data, actions }, or null. */
export function useWidgetEntry(id) {
  return useSyncExternalStore(subscribe, () => entries.get(id) ?? null);
}
