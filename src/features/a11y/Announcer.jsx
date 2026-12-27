/**
 * Says out loud what the screen shows only by moving.
 *
 * One polite live region for the whole shell. Opening or focusing a window is
 * left alone: focus moves there and the screen reader reads its name. What is
 * announced is what focus cannot tell you: a window closed, hidden or sent
 * away, a change of workspace or mode, and notifications, which are batched so
 * a busy feed cannot talk over everything else.
 */

import { useEffect, useRef, useState } from 'react';
import { store } from '../../kernel/index.js';
import { useSettings } from '../../hooks/useSettings.jsx';
import eventBus, { TOPICS } from '../../utils/eventBus.js';
import { SN } from '../../utils/constants.js';
import * as bsp from '../../kernel/layout/bsp.js';

/** At most one notification announcement in this long. */
export const NOTIFY_GAP = 45000;

const WHERE = { v: 'beside', h: 'below' };

const list = (names) => (names.length > 2 ? `${names.length} windows` : names.join(' and '));

/** The other windows sharing a tile with this one, by title. */
function stackMates(state, id) {
  const win = state.windows.find((w) => w.id === id);
  const leaf = win && bsp.leaves(state.layouts?.[win.ws] || null).find((l) => l.stack?.includes(id));
  return leaf ? leaf.stack.filter((other) => other !== id)
    .map((other) => state.windows.find((w) => w.id === other)?.t) : [];
}

/** The sentences that describe how the desktop changed between two states. */
export function describeChanges(before, after) {
  const said = [];
  const old = new Map(before.windows.map((w) => [w.id, w]));
  const kept = new Set(after.windows.map((w) => w.id));
  const current = after.workspaces.current;

  const closed = before.windows.filter((w) => !kept.has(w.id)).map((w) => w.t);
  if (closed.length) said.push(`${list(closed)} closed`);

  const changed = after.windows.filter((w) => old.has(w.id) && old.get(w.id) !== w);
  const where = (test) => changed.filter((w) => test(old.get(w.id), w));
  const say = (windows, text) => { if (windows.length) said.push(`${list(windows.map((w) => w.t))} ${text}`); };

  const sent = where((was, w) => was.ws !== w.ws);
  for (const w of sent) said.push(`${w.t} moved to workspace ${w.ws}`);
  const stayed = (test) => where((was, w) => was.ws === w.ws && test(was, w));
  say(stayed((was, w) => !was.m && w.m), 'hidden');
  say(stayed((was, w) => was.m && !w.m), 'restored');
  say(stayed((was, w) => !was.floating && w.floating), 'floating');
  say(stayed((was, w) => was.floating && !w.floating), 'tiled');
  say(stayed((was, w) => was.sn !== SN.FULL && w.sn === SN.FULL), 'maximized');
  say(stayed((was, w) => was.sn === SN.FULL && w.sn !== SN.FULL && !w.m), 'no longer maximized');

  // Stacking changes neither the window nor where focus is, so say so.
  const focus = after.activeId;
  if (before.layouts !== after.layouts && old.has(focus) && !closed.length && !sent.length) {
    const was = stackMates(before, focus);
    const is = stackMates(after, focus);
    const { t } = old.get(focus);
    if (!was.length && is.length) said.push(`${t} stacked with ${list(is)}`);
    if (was.length && !is.length) said.push(`${t} unstacked`);
  }

  if (before.workspaces.current !== current && !sent.length) {
    const here = after.windows.filter((w) => w.ws === current && !w.m).map((w) => w.t);
    said.push(`Workspace ${current}: ${here.length ? here.join(', ') : 'empty'}`);
  }

  if (before.resizeMode !== after.resizeMode) {
    said.push(after.resizeMode
      ? 'Resize mode. Arrows size, Alt and arrows move, Escape leaves'
      : 'Resize mode off');
  }
  if (before.splitPreference !== after.splitPreference) {
    said.push(`Next window: ${WHERE[after.splitPreference] || 'automatic'}`);
  }
  return said;
}

export function Announcer() {
  const [message, setMessage] = useState({ text: '', n: 0 });
  const { settings } = useSettings();
  const quiet = settings.notifications.doNotDisturb || !settings.notifications.enabled;
  const quietRef = useRef(quiet);
  quietRef.current = quiet;

  const announce = useRef((text) => setMessage((m) => ({ text, n: m.n + 1 }))).current;

  useEffect(() => {
    let before = store.getState();
    return store.subscribe(() => {
      const after = store.getState();
      const said = describeChanges(before, after);
      before = after;
      if (said.length) announce(said.join('. '));
    });
  }, [announce]);

  useEffect(() => {
    let waiting = [];
    let timer = 0;
    let last = -Infinity;
    const flush = () => {
      timer = 0;
      if (!waiting.length || quietRef.current) { waiting = []; return; }
      const [first] = waiting;
      announce(waiting.length === 1
        ? `Notification from ${first.app}: ${first.title}`
        : `${waiting.length} new notifications`);
      waiting = [];
      last = Date.now();
    };
    const off = eventBus.subscribe(TOPICS.NOTIFICATION_NEW, (data) => {
      if (quietRef.current) return;
      waiting.push(data);
      if (!timer) timer = setTimeout(flush, Math.max(0, last + NOTIFY_GAP - Date.now()));
    });
    return () => { off(); clearTimeout(timer); };
  }, [announce]);

  return (
    <div className="sr-only" role="status" aria-live="polite" aria-atomic="true" data-announcer>
      {/* A repeat of the same words still has to count as a change. */}
      {message.text && <span key={message.n}>{message.text}</span>}
    </div>
  );
}

export default Announcer;
