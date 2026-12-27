/**
 * Ctrl+click (Cmd+click on a Mac) and Ctrl+Enter on the start screen: open
 * something and stay there, to open the next.
 *
 * The window opens behind the start screen, so each launch is reported on this
 * topic for LaunchFeedback.jsx to show and read out.
 */

import eventBus from '../../utils/eventBus.js';
import { getMaxInstances, isSingleInstance } from '../../config/manifests.js';
import { sameRealm } from '../../kernel/rooms.js';

export const OPENED_BEHIND = 'launcher.openedBehind';

/** Whether a click or key press asks for the start screen to stay up. */
export const keepsOpen = (event) => !!(event && (event.ctrlKey || event.metaKey));

/** What to call that key where shortcuts are listed. */
export const KEEP_KEY = /Mac|iP(hone|ad|od)/.test(globalThis.navigator?.platform ?? '') ? '⌘' : 'Ctrl';

/** Mouse-down with that key must not move the keyboard off where it is. */
export function holdFocus(e) {
  if (!keepsOpen(e)) return;
  if (e.target.closest?.('[data-tile-control], [data-edit-overlay], input, select, textarea')) return;
  e.preventDefault();
}

/**
 * What opening `app` did, told from the desktop before and after. Null if
 * there is nothing to say.
 */
export function describeLaunch(before, after, app) {
  const report = { id: app.id, title: app.title, icon: app.icon, color: app.color };
  const said = (detail, ok = true) => ({ ...report, detail, ok });
  const had = new Set(before.windows.map((w) => w.id));
  // Each snapshot is a desktop of its own: only this one's windows count.
  const mine = after.windows.filter(
    (w) => w.appId === app.id && sameRealm(w.ws, after.workspaces.current),
  );

  if (mine.some((w) => !had.has(w.id))) return said('Opened behind Start');
  if (!mine.length) return null;
  if (isSingleInstance(app.id)) {
    const [win] = mine;
    if (win.ws !== after.workspaces.current) return said(`Already open on workspace ${win.ws}`);
    const hidden = before.windows.find((w) => w.id === win.id)?.m;
    return said(hidden ? 'Restored behind Start' : 'Already open');
  }
  return said(`Not opened: ${getMaxInstances(app.id)} windows is the limit`, false);
}

export const reportLaunch = (report) => {
  if (report) eventBus.publish(OPENED_BEHIND, report);
};
