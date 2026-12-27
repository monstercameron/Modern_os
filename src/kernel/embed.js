/**
 * One saved layout put inside another as a snapshot tile, without opening
 * either. Both are the session's one-workspace format (session.js).
 */

import * as actions from './actions.js';
import { reducer, initialState } from './reducer.js';
import { readWorkspace, loadInside, snapshotWorkspace } from './session.js';
import { MAX_NEST, SNAPSHOT } from './rooms.js';
import * as bsp from './layout/bsp.js';

/** The saved layouts a saved desktop holds copies of, however deep. */
export function savedOrigins(desktop, found = new Set(), depth = 0) {
  if (depth > MAX_NEST || !Array.isArray(desktop?.windows)) return found;
  for (const w of desktop.windows) {
    if (w?.appId !== SNAPSHOT) continue;
    if (w.origin) found.add(w.origin);
    savedOrigins(w.desktop, found, depth + 1);
  }
  return found;
}

/** How many snapshots deep a saved desktop goes. */
export function savedDepth(desktop, depth = 0) {
  if (depth > MAX_NEST || !Array.isArray(desktop?.windows)) return 0;
  return desktop.windows.reduce(
    (most, w) => (w?.appId === SNAPSHOT ? Math.max(most, 1 + savedDepth(w.desktop, depth + 1)) : most),
    0,
  );
}

/**
 * Why `source` cannot go inside `target`: 'self' (one would hold itself), 'deep'
 * or null. Each is `{ id, desktop }`.
 */
export function embedRefusal(target, source) {
  if (source.id === target.id || savedOrigins(source.desktop).has(target.id)) return 'self';
  return 1 + savedDepth(source.desktop) > MAX_NEST ? 'deep' : null;
}

/**
 * `target` with a copy of `source` as a snapshot tile, first in its order: on
 * the leading side of its first tile.
 *
 * @param {{id: string, desktop: object}} target
 * @param {{id: string, name: string, desktop: object}} source
 * @param {object} options
 * @param {Array} options.apps - APPS
 * @param {object} options.app - the snapshot's APPS-style entry
 * @returns {{desktop: object} | {error: 'self'|'deep'|'full'|'unreadable'}}
 */
export function embedInDesktop(target, source, { apps, app }) {
  const why = embedRefusal(target, source);
  if (why) return { error: why };

  const read = readWorkspace(target.desktop, { apps, ws: 1 });
  if (!read) return { error: 'unreadable' };
  const { viewport, ...pieces } = read;
  const state = { ...initialState, ...pieces, env: { ...initialState.env, viewport } };
  const contents = loadInside(state, source.desktop, { apps, workspace: 1, origin: source.id });
  if (!contents) return { error: 'unreadable' };

  const first = bsp.ids(state.layouts[1] ?? null)[0];
  const box = state.windows.find((w) => w.id === first)?.b;
  const action = actions.addSnapshot(app, source.name, {
    origin: source.id,
    workspace: 1,
    targetId: first,
    side: box && box.h > box.w ? 'top' : 'left',
    contents,
  });
  let next = reducer(state, action);
  if (!next.windows.some((w) => w.id === action.id)) return { error: 'full' };
  // In focus view the reducer splits the first tile instead of docking beside
  // it, so the two trade places. The new tile takes the middle, so it is also
  // the one in use: opening would otherwise bring the old one back over it.
  const view = !!state.focusViews[1];
  if (view) next = { ...next, layouts: { ...next.layouts, 1: bsp.swap(next.layouts[1], action.id, first) } };

  // What each window was showing, under the ids the copies were given.
  const shown = { ...target.desktop.apps };
  for (const [was, id] of contents.ids) {
    const fields = source.desktop.apps?.[was];
    if (fields) shown[id] = fields;
  }
  return {
    desktop: {
      ...snapshotWorkspace({ ...next, activeId: view ? action.id : state.activeId }, 1),
      ...(Object.keys(shown).length && { apps: shown }),
    },
  };
}
