/**
 * A made-up notification every 15 seconds while the desktop is on screen.
 *
 * It goes through the same bus as any other, so the panel, the badge and the
 * tile all hear about it. `popup` asks for a toast as well.
 */

import { useEffect } from 'react';
import { store, dispatch, actions } from '../../kernel/index.js';
import eventBus, { TOPICS } from '../../utils/eventBus.js';
import { appIdFor, nextNotificationId } from './notifications.js';

export const DEMO_INTERVAL = 15000;

export const DEMO = {
  Email: [
    ['Sarah Johnson', 'Re: Tiling layout review'],
    ['Mike Chen', 'The subscriber audit is ready to read'],
    ['Priya Nair', 'Usage numbers for the demo'],
  ],
  Messages: [
    ['Alex Rivera', 'Are you free at 3?'],
    ['Tom Okafor', 'Pushed the fix, can you check?'],
    ['Sarah Johnson', 'Did the tilt land?'],
  ],
  Chat: [
    ['Team Standup', 'Alex: notes are up'],
    ['Design', 'Sarah shared a mockup'],
    ['Release', 'Build passed on main'],
  ],
  Calendar: [
    ['Design review', 'Starts in 10 minutes · Room 2'],
    ['1:1 with Priya', 'Moved to 4:30 pm'],
    ['Retro', 'Tomorrow at 11:00'],
  ],
  Tasks: [
    ['Due today', 'Finish the presentation'],
    ['Assigned to you', 'Triage the drag bug'],
  ],
  Music: [
    ['New release', 'Kite Season added an album'],
    ['Playlist updated', '12 new tracks in Focus'],
  ],
  Downloads: [
    ['design-assets.zip', 'Finished · 112 MB'],
    ['meeting-recording.mp4', 'Finished · 340 MB'],
  ],
  Photos: [
    ['Camera roll', '4 new photos added'],
    ['Shared album', 'Tom added “Offsite”'],
  ],
  News: [
    ['Top story', 'New telescope image released'],
    ['Local', 'City transit adds two night routes'],
  ],
  Weather: [
    ['San Francisco', 'Light rain expected by 5 pm'],
    ['Tomorrow', 'Clear, with a high of 68°'],
  ],
};

const pick = (list) => list[Math.floor(Math.random() * list.length)];
let lastApp = null;

/** Post one, from a different app than the last. Returns its app id. */
export function postDemoNotification() {
  const app = pick(Object.keys(DEMO).filter((name) => name !== lastApp));
  const [title, message] = pick(DEMO[app]);
  lastApp = app;
  const appId = appIdFor({ app });
  const count = (store.getState().badges[appId] ?? 0) + 1;
  dispatch([actions.setBadge(appId, count), actions.animateBadge(appId)]);
  eventBus.publish(TOPICS.NOTIFICATION_NEW, {
    id: nextNotificationId(), app, appId, title, message, at: Date.now(), popup: true,
  });
  return appId;
}

/**
 * The schedule. One timeout at a time, dropped while the tab is hidden and
 * started afresh on return, so nothing queues up to arrive all at once.
 */
export function useDemoNotifications(paused) {
  useEffect(() => {
    if (paused) return undefined;
    let next = 0;
    let settle = 0;
    const arm = () => {
      clearTimeout(next);
      if (document.hidden) return;
      next = setTimeout(() => {
        const appId = postDemoNotification();
        settle = setTimeout(() => {
          if (store.getState().animatingBadge === appId) dispatch(actions.animateBadge(null));
        }, 600);
        arm();
      }, DEMO_INTERVAL);
    };
    arm();
    document.addEventListener('visibilitychange', arm);
    return () => {
      clearTimeout(next);
      clearTimeout(settle);
      document.removeEventListener('visibilitychange', arm);
    };
  }, [paused]);
}
