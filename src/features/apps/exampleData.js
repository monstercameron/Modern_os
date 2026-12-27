/**
 * Whatever you can change in a demo app.
 *
 * It lives outside the components so that it survives a window being closed,
 * minimised or sent to another workspace (all of which unmount the app), is
 * shared by two windows of the same app, and persists across reloads. All of it
 * is made up and stays in this browser; "Reset example data" in Settings puts
 * the originals back.
 */
import { useCallback, useRef, useSyncExternalStore } from 'react';
import { has, read, remove, write } from '../../services/persistence.js';

const PREFIX = 'example.';
/** The keys written so far, so that a reset knows what to remove. */
const INDEX = 'example.index';

const cache = new Map();
const listeners = new Set();

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const emit = () => listeners.forEach((fn) => fn());

export function getExample(key, seed) {
  const slice = PREFIX + key;
  // Nothing saved (never written, or reset): the seed, untouched.
  if (!has(slice)) {
    cache.delete(key);
    return seed;
  }
  if (!cache.has(key)) cache.set(key, read(slice, seed));
  return cache.get(key);
}

export function setExample(key, seed, next) {
  const prev = getExample(key, seed);
  const value = typeof next === 'function' ? next(prev) : next;
  if (value === prev) return;
  cache.set(key, value);
  write(PREFIX + key, value);
  const index = read(INDEX, []);
  if (!index.includes(key)) write(INDEX, [...index, key]);
  emit();
}

/** useState, but saved. */
export function useExampleState(key, seed) {
  // An inline `[]` or `{}` is a new object each render; hold the first.
  const first = useRef(seed).current;
  const value = useSyncExternalStore(subscribe, () => getExample(key, first));
  const set = useCallback((next) => setExample(key, first, next), [key, first]);
  return [value, set];
}

const resetters = new Set();
/** For state kept elsewhere that a reset should also put back. */
export const onReset = (fn) => resetters.add(fn);

/** Put every app back to the sample data it shipped with. */
export function resetExampleData() {
  for (const key of read(INDEX, [])) remove(PREFIX + key);
  remove(INDEX);
  cache.clear();
  resetters.forEach((fn) => fn());
  emit();
}
