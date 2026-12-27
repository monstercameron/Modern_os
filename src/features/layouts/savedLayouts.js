/**
 * The layouts the user has saved by name, kept in browser storage.
 *
 * Each entry is `{ id, name, createdAt, updatedAt, desktop }`. `desktop` is a
 * snapshot of one workspace in the format layoutSnapshot.js reads and writes;
 * this module only keeps it. Anything stored that no longer reads is left out.
 */

import { useSyncExternalStore } from 'react';
import { read, write } from '../../services/persistence.js';
import { isReadable } from './layoutSnapshot.js';

export const SLICE = 'savedLayouts';
export const MAX_NAME = 40;

const listeners = new Set();
/** Read once, then kept in step with what is written. */
let cache = null;

const isEntry = (e) => !!e && typeof e === 'object'
  && typeof e.id === 'string' && e.id !== ''
  && typeof e.name === 'string' && e.name.trim() !== ''
  && isReadable(e.desktop);

function load() {
  const saved = read(SLICE, []);
  if (!Array.isArray(saved)) return [];
  const seen = new Set();
  return saved.filter((e) => {
    if (!isEntry(e) || seen.has(e.id)) return false;
    seen.add(e.id);
    return true;
  });
}

export function getLayouts() {
  cache ??= load();
  return cache;
}

export const getLayout = (id) => getLayouts().find((e) => e.id === id) ?? null;

function notify() {
  for (const listener of [...listeners]) listener();
}

/** Keep the new list; false when the browser would not store it. */
function commit(next) {
  cache = next;
  const stored = write(SLICE, next);
  notify();
  return stored;
}

/** Forget what was read, so the next look goes back to storage. */
export function reload() {
  cache = null;
  notify();
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Saved in another tab of this browser.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key?.endsWith(`:${SLICE}`)) reload();
  });
}

export const useSavedLayouts = () => useSyncExternalStore(subscribe, getLayouts, getLayouts);

const clean = (name) => String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME).trim();

/** `name`, or with a number after it if another layout already has it. */
export function uniqueName(name, exceptId) {
  const base = clean(name) || 'Layout';
  const taken = new Set(getLayouts().filter((e) => e.id !== exceptId).map((e) => e.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; ; n += 1) {
    const tail = ` ${n}`;
    const next = `${base.slice(0, MAX_NAME - tail.length).trim()}${tail}`;
    if (!taken.has(next.toLowerCase())) return next;
  }
}

/** A name from the apps in a layout: "Terminal + Notes", "Music + 3 more". */
export function suggestName(titles) {
  const apps = [...new Set(titles)];
  if (!apps.length) return uniqueName('Layout');
  const both = apps.slice(0, 2).join(' + ');
  const name = apps.length === 1 ? apps[0]
    : apps.length === 2 && both.length <= MAX_NAME - 4 ? both
      : `${apps[0]} + ${apps.length - 1} more`;
  return uniqueName(name);
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export function addLayout(name, desktop, { id = newId() } = {}) {
  const now = Date.now();
  const entry = { id, name: uniqueName(name), createdAt: now, updatedAt: now, desktop };
  const stored = commit([...getLayouts(), entry]);
  return { entry, stored };
}

/** Change one entry; returns it as it was, or null if it is gone. */
function change(id, patch) {
  const was = getLayout(id);
  if (!was) return null;
  commit(getLayouts().map((e) => (e.id === id ? { ...e, ...patch, updatedAt: Date.now() } : e)));
  return was;
}

export const renameLayout = (id, name) => (clean(name) ? change(id, { name: uniqueName(name, id) }) : null);

export const updateLayout = (id, desktop) => change(id, { desktop });

/** Put an entry back as it was, where it was if it has since gone. */
export function putBack(entry, index = Infinity) {
  const list = getLayouts();
  if (list.some((e) => e.id === entry.id)) {
    commit(list.map((e) => (e.id === entry.id ? entry : e)));
    return;
  }
  const next = [...list];
  next.splice(Math.min(index, next.length), 0, entry);
  commit(next);
}

/** Returns what is needed to undo it, or null. */
export function removeLayout(id) {
  const index = getLayouts().findIndex((e) => e.id === id);
  if (index < 0) return null;
  const entry = getLayouts()[index];
  commit(getLayouts().filter((e) => e.id !== id));
  return { entry, index };
}
