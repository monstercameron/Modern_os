/**
 * What the notification system shares: the history cap, which app a
 * notification belongs to, going to that app, and keeping badges in step.
 */

import { useEffect, useRef } from 'react';
import { APPS } from '../../config/apps.js';
import { store, dispatch, actions } from '../../kernel/index.js';
import { focusDesktop } from '../../utils/shellFocus.js';
import { windowToFloat } from '../wm/floatApp.js';

/** The most notifications the panel keeps; the oldest go first. */
export const MAX_HISTORY = 50;

let sequence = 0;
/** Unique even for two posts in the same millisecond, which the feeds do. */
export const nextNotificationId = () => `n${++sequence}`;

/** Posters that are not named after their app. */
const ALIASES = { Downloads: 'files' };

export const appIdFor = (n) => n.appId
  ?? ALIASES[n.app]
  ?? APPS.find((a) => a.title === n.app)?.id;

/** Show the app: the window it already has, or a new one. */
export function goToApp(appId) {
  const app = APPS.find((a) => a.id === appId);
  if (!app) return;
  const open = windowToFloat(store.getState(), appId);
  if (open) {
    dispatch([actions.focusWindow(open.id), actions.closeLauncher(), actions.clearBadge(appId)]);
  } else {
    dispatch(actions.openWindow(app, {}));
  }
  // A window that was already the active one does not ask for focus again.
  requestAnimationFrame(() => focusDesktop());
}

const unreadByApp = (list) => list.reduce((out, n) => {
  const id = n.unread && appIdFor(n);
  if (id) out[id] = (out[id] ?? 0) + 1;
  return out;
}, {});

/**
 * Badges and tile counts follow the history, both ways: reading or dropping a
 * notification takes it off the badge, and clearing a badge (opening the app,
 * "Mark read" on a tile) marks that app's notifications read.
 */
export function useBadgeSync(notifications, setNotifications) {
  const counted = useRef(null);
  if (counted.current === null) counted.current = unreadByApp(notifications);

  useEffect(() => {
    const now = unreadByApp(notifications);
    const before = counted.current;
    counted.current = now;
    for (const [appId, had] of Object.entries(before)) {
      const gone = had - (now[appId] ?? 0);
      const badge = store.getState().badges[appId] ?? 0;
      if (gone > 0 && badge > 0) dispatch(actions.setBadge(appId, Math.max(0, badge - gone)));
    }
  }, [notifications]);

  useEffect(() => {
    let before = store.getState().badges;
    return store.subscribe(() => {
      const { badges } = store.getState();
      if (badges === before) return;
      const cleared = new Set(Object.keys(before).filter((id) => before[id] > 0 && !badges[id]));
      before = badges;
      if (!cleared.size) return;
      setNotifications((list) => (list.some((n) => n.unread && cleared.has(appIdFor(n)))
        ? list.map((n) => (n.unread && cleared.has(appIdFor(n)) ? { ...n, unread: false } : n))
        : list));
    });
  }, [setNotifications]);
}
