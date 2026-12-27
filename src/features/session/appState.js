/**
 * What each window is showing.
 *
 * useWindowField is useState filed under the window, outside React: it outlives
 * the app being unmounted (another workspace, say) and the session saves it, so
 * it is still there after a reload. Data an app's windows share belongs in
 * useExampleState instead.
 *
 * Values must survive JSON. Anything read back that does not look like the
 * initial value (or pass `valid`) is ignored.
 */

import { useContext, useLayoutEffect, useState } from 'react';
import { WidgetWindow } from '../wm/tileWidget.js';

/** Characters of JSON: one value, and everything together. */
export const MAX_VALUE = 200_000;
export const MAX_TOTAL = 1_500_000;

/** window id -> { [key]: value } */
const kept = new Map();
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());

export const onAppState = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const getField = (id, key) => kept.get(id)?.[key];

export function putField(id, key, value) {
  const fields = kept.get(id) ?? {};
  if (kept.has(id) && Object.is(fields[key], value)) return;
  fields[key] = value;
  kept.set(id, fields);
  emit();
}

export function forgetWindow(id) {
  if (kept.delete(id)) emit();
}

/** Drop whatever belongs to windows that are no longer open. */
export function pruneAppState(openIds) {
  const open = new Set(openIds);
  for (const id of [...kept.keys()]) if (!open.has(id)) forgetWindow(id);
}

export function resetAppState() {
  kept.clear();
}

/**
 * The values of these windows as plain data. Small ones go in first, so one
 * huge document cannot crowd out everybody's view settings.
 */
export function packAppState(ids) {
  const entries = [];
  for (const id of ids) {
    for (const [key, value] of Object.entries(kept.get(id) ?? {})) {
      try {
        const size = JSON.stringify(value)?.length;
        if (size <= MAX_VALUE) entries.push({ id, key, value, size });
      } catch {
        /* not plain data: not saved */
      }
    }
  }
  const out = {};
  let total = 0;
  for (const { id, key, value, size } of entries.sort((a, b) => a.size - b.size)) {
    total += size;
    if (total > MAX_TOTAL) break;
    (out[id] ??= {})[key] = value;
  }
  return out;
}

/**
 * Take packed values back. `ids` says which window each saved one became; the
 * rest are dropped. Values already held are newer than saved ones and stay.
 */
export function unpackAppState(data, ids) {
  if (!data || typeof data !== 'object') return;
  for (const [was, id] of ids) {
    const fields = data[was];
    if (!fields || typeof fields !== 'object' || Array.isArray(fields)) continue;
    kept.set(id, { ...fields, ...kept.get(id) });
  }
}

const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

function looksLike(saved, first) {
  if (typeof first === 'number') return Number.isFinite(saved);
  if (Array.isArray(first)) return Array.isArray(saved);
  if (isPlain(first)) {
    return isPlain(saved) && Object.keys(first).every((k) => looksLike(saved[k], first[k]));
  }
  // Nothing to compare against: a `valid` check has to say.
  if (first === null || first === undefined) return false;
  return typeof saved === typeof first;
}

function accepted(saved, first, valid) {
  if (saved === undefined) return false;
  if (!valid) return looksLike(saved, first);
  try {
    return !!valid(saved);
  } catch {
    return false;
  }
}

/**
 * useState that stays with the window. Outside a window it is plain useState.
 *
 * @param {string} key      - unique within the app
 * @param {*} initial       - value or initialiser, as for useState
 * @param {Function} [valid] - (saved) => whether it can be used
 * @param {object} [options]
 * @param {Function} [options.revive] - makes a saved value live again
 * @param {Function} [options.trim]   - what to keep of a value that grows
 */
export function useWindowField(key, initial, valid, { revive, trim } = {}) {
  const id = useContext(WidgetWindow);
  const [value, setValue] = useState(() => {
    const first = typeof initial === 'function' ? initial() : initial;
    const saved = id ? getField(id, key) : undefined;
    if (!accepted(saved, first, valid)) return first;
    return revive ? revive(saved) : saved;
  });
  useLayoutEffect(() => {
    if (id) putField(id, key, trim ? trim(value) : value);
    // `trim` is not a dependency: it is the same function in effect each render.
  }, [id, key, value]); // eslint-disable-line react-hooks/exhaustive-deps
  return [value, setValue];
}

/** For `valid`: text. */
export const isText = (v) => typeof v === 'string';
/** For `valid`: one of a fixed set. */
export const oneOf = (...options) => (v) => options.includes(v);
/** For `valid`: a whole number from 0 up to, not including, `length`. */
export const indexUnder = (length) => (v) => Number.isInteger(v) && v >= 0 && v < length;
/** For `valid`: a number in a range. */
export const between = (min, max) => (v) => Number.isFinite(v) && v >= min && v <= max;
