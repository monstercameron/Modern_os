/**
 * State for the agent overlay.
 *
 * It lives outside the component so the conversation survives closing, and
 * outside the kernel because the overlay is not a window: it has no place in
 * the layout.
 *
 * toggleAgentOverlay() is the one action to put on a key.
 */

import { useSyncExternalStore } from 'react';
import { store as kernel } from '../../kernel/index.js';
import { read, write } from '../../services/persistence.js';
import { describeWindow, getAdapter } from './adapters.js';

const ADE_SLICE = 'agentOverlayAde';

const initialState = () => ({
  open: false,
  ade: getAdapter(read(ADE_SLICE, null)).id,
  contextIds: [],
  messages: [],
  busy: false,
});

let state = initialState();
let returnTo = null;
let conversation = 0;
let messageCount = 0;
const listeners = new Set();

const set = (patch) => {
  state = { ...state, ...patch };
  for (const listener of [...listeners]) listener();
};
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const getAgentOverlay = () => state;
const isOpen = () => state.open;

export const useAgentOverlay = () => useSyncExternalStore(subscribe, getAgentOverlay, getAgentOverlay);
export const useAgentOverlayOpen = () => useSyncExternalStore(subscribe, isOpen, isOpen);

export function openAgentOverlay() {
  if (state.open) return;
  const { windows, activeId, workspaces } = kernel.getState();
  // Remembered now, before anything the overlay renders can move it.
  returnTo = { element: document.activeElement, activeId };
  const focused = windows.find((w) => w.id === activeId && !w.m && w.ws === workspaces.current);
  set({ open: true, contextIds: focused ? [focused.id] : [] });
}

/** Pass restoreFocus: false when the user is on their way somewhere else. */
export function closeAgentOverlay({ restoreFocus = true } = {}) {
  if (!state.open) return;
  if (!restoreFocus) returnTo = null;
  set({ open: false });
}

export function toggleAgentOverlay() {
  if (state.open) closeAgentOverlay();
  else openAgentOverlay();
}

/** Where focus was when the overlay opened; readable once. */
export function takeReturnFocus() {
  const saved = returnTo;
  returnTo = null;
  return saved;
}

export function setAde(id) {
  const ade = getAdapter(id).id;
  write(ADE_SLICE, ade);
  set({ ade });
}

export function toggleContext(id) {
  set({
    contextIds: state.contextIds.includes(id)
      ? state.contextIds.filter((x) => x !== id)
      : [...state.contextIds, id],
  });
}

export async function sendPrompt(raw) {
  const text = raw.trim();
  if (!text || state.busy) return;

  const adapter = getAdapter(state.ade);
  const { windows, activeId } = kernel.getState();
  const context = windows
    .filter((w) => state.contextIds.includes(w.id))
    .map((w) => describeWindow(w, activeId));
  const history = state.messages;
  const asked = conversation;
  set({ busy: true, messages: [...history, { id: ++messageCount, from: 'you', text, context }] });

  let reply;
  try {
    reply = await adapter.send({ prompt: text, windows: context, history });
  } catch (err) {
    reply = { text: `That failed: ${err?.message || 'unknown error'}` };
  }
  // Cleared while waiting: the answer belongs to a conversation that is gone.
  if (asked !== conversation) return;
  set({
    busy: false,
    messages: [...state.messages, {
      id: ++messageCount,
      from: adapter.connected ? adapter.label : 'local',
      text: reply.text,
    }],
  });
}

export function clearConversation() {
  conversation += 1;
  set({ messages: [], busy: false });
}

/** Back to a fresh load, keeping what is persisted. For tests. */
export function resetAgentOverlay() {
  conversation += 1;
  returnTo = null;
  set(initialState());
}
