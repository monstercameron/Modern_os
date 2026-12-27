/**
 * The saved session: the desktop comes back as it was after a reload.
 *
 * Two slices, so that a large document can never cost anybody their windows:
 *   session        windows, workspaces, tiling and focus views
 *   session.apps   what each window was showing (appState.js)
 * What goes in them is decided by kernel/session.js. This module only says when
 * to save, when to restore and what to do when storage lets us down.
 *
 * captureWorkspace() and openWorkspaceSnapshot() do the same for one workspace,
 * for keeping outside the session.
 */

import { store } from '../../kernel/index.js';
import {
  snapshotDesktop, restoreDesktop, snapshotWorkspace, mergeWorkspace,
} from '../../kernel/session.js';
import { read, write, remove } from '../../services/persistence.js';
import eventBus, { TOPICS } from '../../utils/eventBus.js';
import { packPlayback, unpackPlayback, onPlayback, isPlaying } from '../apps/playback.js';
import {
  onAppState, packAppState, unpackAppState, pruneAppState, forgetWindow, resetAppState,
} from './appState.js';

const SLICE = 'session';
const APPS_SLICE = 'session.apps';
/** Root crashes in a row, just after a restore. */
const STRIKES = 'session.strikes';
/** A session that twice brought the desktop down, set aside rather than lost. */
const SET_ASIDE = 'session.setAside';

const MAX_SESSION = 1_000_000;
const MAX_APPS = 3_000_000;
const SAVE_AFTER = 300;
const HEALTHY_AFTER = 5000;

/** Changes to these are worth saving; the rest of the state is not kept. */
const SAVED = [
  'windows', 'activeId', 'minimizedOrder', 'layouts', 'focusViews', 'focusMemory',
  'workspaces', 'splitPreference', 'launcherOpen', 'prefs',
];

let catalogue = [];
let timer = null;
let healthy = null;
let dirty = false;
let restored = false;
let stops = [];

export function saveNow() {
  clearTimeout(timer);
  timer = null;
  dirty = false;
  const state = store.getState();
  const session = snapshotDesktop(state);
  if (!write(SLICE, session)) {
    // Full: what the windows were showing is the part to give up.
    remove(APPS_SLICE);
    write(SLICE, session);
  }
  const data = { windows: packAppState(state.windows.map((w) => w.id)), playback: packPlayback() };
  if (!write(APPS_SLICE, data)) remove(APPS_SLICE);
}

/** Save soon; a run of changes, a divider being dragged say, saves once. */
export function touch() {
  dirty = true;
  clearTimeout(timer);
  timer = setTimeout(saveNow, SAVE_AFTER);
}

/**
 * Save what has not been yet, and how far a playing track has got. An idle tab
 * never overwrites another's session.
 */
export function flushSession() {
  if (dirty || isPlaying()) saveNow();
}

function restore() {
  if ((read(STRIKES, 0) || 0) >= 2) {
    const bad = read(SLICE, null, { maxLength: MAX_SESSION });
    if (bad) write(SET_ASIDE, bad);
    remove(SLICE);
    remove(APPS_SLICE);
    remove(STRIKES);
    return false;
  }
  const { env } = store.getState();
  const { innerWidth: w, innerHeight: h } = typeof window === 'undefined' ? {} : window;
  // A window not yet given a size measures nothing; the resize that follows fits it.
  const viewport = w >= 200 && h >= 200 ? { w, h } : null;
  const result = restoreDesktop(read(SLICE, null, { maxLength: MAX_SESSION }), {
    apps: catalogue, viewport: viewport ?? undefined,
  });
  if (!result) return false;

  try {
    const data = read(APPS_SLICE, null, { maxLength: MAX_APPS });
    unpackAppState(data?.windows, result.ids);
    if (data?.playback) unpackPlayback(data.playback);
  } catch {
    /* the windows matter more than what was in them */
  }
  // Only what the session holds: tile sizes, say, are already in place.
  const current = store.getState();
  const { state } = result;
  store.replaceState({
    ...current,
    ...Object.fromEntries(SAVED.map((key) => [key, state[key]])),
    env: { ...state.env, gap: current.env.gap },
  });
  return true;
}

/**
 * Bring the saved desktop back and keep saving from here on. Safe to call more
 * than once; a desktop that already has windows is left alone.
 *
 * @param {Array} apps - the APPS catalogue; saved windows of other ids are dropped
 */
export function startSession(apps) {
  catalogue = apps;
  if (stops.length) return;

  try {
    // `?fresh` in the address is the way out if a saved session misbehaves.
    const url = typeof location === 'undefined' ? null : new URL(location.href);
    if (url?.searchParams.has('fresh')) {
      remove(SLICE);
      remove(APPS_SLICE);
      remove(STRIKES);
      url.searchParams.delete('fresh');
      history.replaceState(history.state, '', url);
    }
    if (!store.getState().windows.length) restored = restore();
  } catch (error) {
    console.warn('[session] could not restore, starting fresh:', error);
  }

  let last = store.getState();
  stops.push(store.subscribe(() => {
    const next = store.getState();
    const was = last;
    last = next;
    if (next.windows !== was.windows) pruneAppState(next.windows.map((w) => w.id));
    if (SAVED.some((key) => next[key] !== was[key])) touch();
  }));
  stops.push(onAppState(touch));
  // Worth saving when what is playing changes, not at every second of it.
  const transport = () => JSON.stringify(packPlayback(), (key, value) => (key === 'at' ? undefined : value));
  let playing = transport();
  stops.push(onPlayback(() => {
    const now = transport();
    if (now === playing) return;
    playing = now;
    touch();
  }));

  if (typeof window !== 'undefined') {
    const leaving = () => flushSession();
    const hidden = () => { if (document.visibilityState === 'hidden') flushSession(); };
    window.addEventListener('pagehide', leaving);
    window.addEventListener('modernos:root-crash', noteCrash);
    stops.push(() => window.removeEventListener('modernos:root-crash', noteCrash));
    document.addEventListener('visibilitychange', hidden);
    stops.push(() => window.removeEventListener('pagehide', leaving));
    stops.push(() => document.removeEventListener('visibilitychange', hidden));
  }

  if (restored) {
    healthy = setTimeout(() => {
      healthy = null;
      remove(STRIKES);
    }, HEALTHY_AFTER);
  }
  // Windows that were here before saving began are saved now.
  if (store.getState().windows.length) touch();
}

export function stopSession() {
  clearTimeout(timer);
  clearTimeout(healthy);
  timer = null;
  healthy = null;
  dirty = false;
  stops.forEach((stop) => stop());
  stops = [];
}

/** The root boundary's report. Two soon after a restore and it is set aside. */
export function noteCrash() {
  if (restored && healthy !== null) {
    clearTimeout(healthy);
    write(STRIKES, (read(STRIKES, 0) || 0) + 1);
  }
}

/** Forget every saved window. Nothing is saved again until the page reloads. */
export function clearSavedSession() {
  stopSession();
  remove(SLICE);
  remove(APPS_SLICE);
  remove(STRIKES);
  remove(SET_ASIDE);
}

/** For tests: nothing saved, nothing held, nothing pending. */
export function resetSession() {
  clearSavedSession();
  resetAppState();
  restored = false;
}

/** An app crashing on restored contents starts clean the next time. */
export const forgetWindowContents = (id) => forgetWindow(id);

// ---------- one workspace ----------

/** A workspace and what its windows were showing, as plain data. */
export function captureWorkspace(ws = store.getState().workspaces.current) {
  const snapshot = snapshotWorkspace(store.getState(), ws);
  // Those inside its snapshot tiles were showing things too.
  const idsOf = (desktop) => (desktop?.windows ?? []).flatMap((w) => [w.id, ...idsOf(w.desktop)]);
  return { ...snapshot, apps: packAppState(idsOf(snapshot)) };
}

/**
 * Open a captured workspace onto `ws` as new windows (see mergeWorkspace).
 *
 * @returns {{ids: Map<string,string>, skipped: string[]}}
 */
export function openWorkspaceSnapshot(snapshot, ws = store.getState().workspaces.current, options = {}) {
  const before = store.getState();
  const { state, ids, skipped } = mergeWorkspace(before, snapshot, ws, { ...options, apps: catalogue });
  if (state === before) return { ids, skipped };
  // In place before the windows mount and ask for it.
  unpackAppState(snapshot.apps, ids);
  store.replaceState(state);
  // Task Manager and friends hear of windows from the bus.
  const opened = new Set(ids.values());
  for (const w of before.windows) {
    if (!state.windows.some((x) => x.id === w.id)) {
      eventBus.publish(TOPICS.WINDOW_CLOSE, { windowId: w.id });
    }
  }
  for (const w of state.windows) {
    if (opened.has(w.id)) {
      eventBus.publish(TOPICS.WINDOW_OPEN, {
        windowId: w.id, appId: w.appId, appName: w.t, minimized: w.m,
      });
    }
  }
  return { ids, skipped };
}

// A hot update swaps this module or the store under it: save first, so that the
// new copy picks up exactly here.
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    flushSession();
    stopSession();
  });
}
