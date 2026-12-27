/**
 * The agents the overlay can be set to.
 *
 * An adapter is the whole surface a real ADE has to fill in:
 *
 *   {
 *     id, label,
 *     connected: boolean,
 *     send({ prompt, windows, history }) => Promise<{ text }>
 *   }
 *
 * `windows` is the context the user picked, as describeWindow() records, and
 * `history` is the transcript before this prompt. The overlay credits a reply
 * to the ADE only when `connected` is true.
 *
 * None is connected yet, so each one answers with the local desktop agent.
 */

import { APPS } from '../../config/apps.js';
import { SN } from '../../utils/constants.js';
import { isRoom } from '../../kernel/rooms.js';
import { runDesktopAgent } from './desktopAgent.js';

export const windowState = (w) => {
  if (w.m) return 'hidden';
  if (w.sn === SN.FULL) return 'fullscreen';
  return w.floating ? 'floating' : 'tiled';
};

/** A window as an agent is told about it: plain data, no kernel internals. */
export const describeWindow = (w, focusedId) => ({
  id: w.id,
  appId: w.appId,
  app: APPS.find((a) => a.id === w.appId)?.title ?? w.appId,
  title: w.t,
  workspace: w.ws,
  place: isRoom(w.ws) ? 'inside a snapshot' : `workspace ${w.ws}`,
  state: windowState(w),
  focused: w.id === focusedId,
});

const summarize = (windows) => (windows.length
  ? [
    `${windows.length} window${windows.length === 1 ? '' : 's'} in context:`,
    ...windows.map((w) => `${w.title} — ${w.app} app, ${w.place}, ${w.state}${w.focused ? ', focused' : ''}`),
  ].join('\n')
  : 'No window is in context.');

const ASKS = /^(what|which|where|describe|summari[sz]e|explain|show|tell me about|about|status)\b/;
const POINTS = /\b(this|these|that|those|it|them|selected|selection|context)\b/;
const OTHER_TOPIC = /theme|colou?r|shortcut|keys/;

export async function answerLocally(prompt, windows) {
  const q = prompt.trim().toLowerCase();
  if (ASKS.test(q) && POINTS.test(q) && !OTHER_TOPIC.test(q)) return summarize(windows);

  const reply = await runDesktopAgent(prompt, { targets: windows.map((w) => w.id) });
  return reply ?? (
    'The local agent cannot answer that. It can describe, close, float or move ' +
    `the windows in context, and answer about the desktop.\n\n${summarize(windows)}`
  );
}

const unconnected = (id, label) => ({
  id,
  label,
  connected: false,
  send: async ({ prompt, windows }) => ({ text: await answerLocally(prompt, windows) }),
});

export const ADAPTERS = [
  unconnected('codex', 'Codex'),
  unconnected('claude-code', 'Claude Code'),
];

export const getAdapter = (id) => ADAPTERS.find((a) => a.id === id) ?? ADAPTERS[0];
