/**
 * A tile's quick action, delivered to the app it belongs to.
 *
 * "Compose" on the mail tile has to end up in the compose sheet, whether Mail
 * is already open, minimised on another workspace or not running at all. The
 * request waits here until the app is on screen to take it.
 */
import { useContext, useEffect, useRef } from 'react';
import { goToApp } from '../notifications/notifications.js';
import { Miniature } from '../../components/miniature.js';

/** Requests that are really another app's job. */
const ROUTES = { 'contacts:message': 'messages' };

const pending = new Map();
const listeners = new Set();

export function runQuickAction(appId, intent = {}) {
  const target = ROUTES[`${appId}:${intent.action}`] ?? appId;
  pending.set(target, intent);
  goToApp(target);
  listeners.forEach((fn) => fn());
}

/** Drop anything undelivered (tests). */
export const clearIntents = () => pending.clear();

export function useIntent(appId, handler) {
  const latest = useRef(handler);
  const pictured = useContext(Miniature);
  useEffect(() => { latest.current = handler; });
  useEffect(() => {
    if (pictured) return undefined;
    const take = () => {
      if (!pending.has(appId)) return;
      const intent = pending.get(appId);
      pending.delete(appId);
      latest.current(intent);
    };
    listeners.add(take);
    take();
    return () => { listeners.delete(take); };
  }, [appId, pictured]);
}
