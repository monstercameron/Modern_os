/**
 * What a saved layout holds, and how the shell reads it.
 *
 * The format is the session's (kernel/session.js and features/session): one
 * workspace, with what each of its windows was showing. Nothing here defines a
 * second one.
 */

import { APPS } from '../../config/apps.js';
import { SNAPSHOT_APP } from '../../config/snapshotApp.js';
import { store } from '../../kernel/index.js';
import { readWorkspace } from '../../kernel/session.js';
import { openSnapshot } from '../../kernel/savedLayout.js';
import { viewPlaces } from '../../kernel/focusView.js';
import * as bsp from '../../kernel/layout/bsp.js';
import { captureWorkspace } from '../session/session.js';
import { unpackAppState } from '../session/appState.js';
import eventBus, { TOPICS } from '../../utils/eventBus.js';
import { SN, TB } from '../../utils/constants.js';

/** Characters of JSON past which a layout is saved without window contents. */
export const MAX_LAYOUT = 400_000;

const APP_BY_ID = new Map([...APPS, SNAPSHOT_APP].map((a) => [a.id, a]));
const cache = new WeakMap();

/** A snapshot tile goes by its own name; an app window by its app's. */
const titleOf = (w) => (w.appId === SNAPSHOT_APP.id
  ? w.t ?? SNAPSHOT_APP.title
  : APP_BY_ID.get(w.appId)?.title ?? w.t);

/** The layout's own windows, not those inside its snapshot tiles. */
const topLevel = (read) => read.windows.filter((w) => w.ws === 1);

/** The workspace as session.js reads it, or null. Worked out once per snapshot. */
function parsed(desktop) {
  if (!desktop || typeof desktop !== 'object') return null;
  if (!cache.has(desktop)) {
    let value = null;
    try {
      value = readWorkspace(desktop, { apps: APPS, ws: 1 });
    } catch {
      /* saved data must never take the desktop down */
    }
    cache.set(desktop, value);
  }
  return cache.get(desktop);
}

export const isReadable = (desktop) => parsed(desktop) !== null;

/** The workspace on screen as a layout, or null if it has no windows. */
export function captureLayout() {
  const snapshot = captureWorkspace();
  // An app's About box is not part of an arrangement.
  const windows = snapshot.windows.filter((w) => !w.parentId);
  if (!windows.length) return null;
  const layout = { ...snapshot, windows };
  if (JSON.stringify(layout).length > MAX_LAYOUT) delete layout.apps;
  // As it will read after a reload, sharing nothing with the live desktop.
  return JSON.parse(JSON.stringify(layout));
}

/** The windows' apps, in the order the layout reads. */
export function layoutTitles(desktop) {
  const read = parsed(desktop);
  if (!read) return [];
  const order = bsp.ids(read.layouts[1] ?? null);
  const at = (w) => (order.includes(w.id) ? order.indexOf(w.id) : order.length);
  return topLevel(read).sort((a, b) => at(a) - at(b)).map(titleOf);
}

/** "3 windows: Terminal, Notes ×2 · focus view" */
export function describeLayout(desktop) {
  const titles = layoutTitles(desktop);
  const counts = new Map();
  for (const t of titles) counts.set(t, (counts.get(t) ?? 0) + 1);
  const names = [...counts].map(([t, n]) => (n > 1 ? `${t} ×${n}` : t)).join(', ');
  const view = parsed(desktop)?.focusViews[1] ? ' · focus view' : '';
  return `${titles.length} ${titles.length === 1 ? 'window' : 'windows'}: ${names}${view}`;
}

/** Each window on show as fractions of the desktop, back to front. */
export function previewShapes(desktop) {
  const read = parsed(desktop);
  if (!read) return { aspect: 16 / 9, shapes: [] };
  const { viewport } = read;
  const windows = topLevel(read);
  const tree = read.layouts[1] ?? null;
  const view = read.focusViews[1];
  const places = view ? viewPlaces(view, tree, { viewport, gap: bsp.GAP }) : null;
  const behind = new Set(bsp.buried(tree));
  const height = viewport.h - TB;
  const within = (n) => Math.min(1, Math.max(0, n));

  const shapes = windows
    .filter((w) => !w.m && !behind.has(w.id))
    .sort((a, b) => a.z - b.z)
    .map((w) => {
      const tiled = !w.floating && w.sn !== SN.FULL;
      const r = (tiled && places?.get(w.id)?.slot) || w.b;
      const x = within(r.x / viewport.w);
      const y = within((r.y - TB) / height);
      return {
        appId: w.appId,
        floating: w.floating,
        count: tiled ? bsp.find(tree, w.id)?.stack?.length ?? 1 : 1,
        x,
        y,
        w: within((r.x + r.w) / viewport.w) - x,
        h: within((r.y + r.h - TB) / height) - y,
      };
    });
  return { aspect: viewport.w / height, shapes };
}

const listed = (windows) => [...new Set(windows.map(titleOf))].join(', ');

/**
 * Put a layout on screen. Returns what there is to tell the user, or null when
 * the result speaks for itself.
 */
export function openLayout(desktop, name, { keepOpen = false } = {}) {
  const before = store.getState();
  const result = openSnapshot(before, desktop, { apps: APPS, follow: !keepOpen });
  if (result.error === 'full') return 'Every workspace is in use. Empty one to open this layout.';
  if (result.error) return `“${name}” can no longer be opened.`;

  const { state, ids, workspace, opened, moved, skipped } = result;
  // Before the windows mount and ask; what an open window holds already wins.
  unpackAppState(desktop.apps, ids);
  store.replaceState(state);

  // Task Manager and friends hear of windows from the bus.
  for (const w of opened) {
    eventBus.publish(TOPICS.WINDOW_OPEN, { windowId: w.id, appId: w.appId, appName: w.t, minimized: w.m });
  }
  if (state.workspaces.current !== before.workspaces.current) eventBus.publish('workspace.switch', { workspace });
  if (state.activeId) eventBus.publish(TOPICS.WINDOW_FOCUS, { windowId: state.activeId });

  const told = [];
  if (workspace !== before.workspaces.current) told.push(`Opened “${name}” on workspace ${workspace}.`);
  if (moved.length) told.push(`Moved ${listed(moved)} ${workspace === state.workspaces.current ? 'here' : 'there'}.`);
  if (skipped.length) {
    told.push(`Left out ${listed(skipped.map((appId) => ({ appId })))}: no more windows allowed.`);
  }
  return told.join(' ') || null;
}
