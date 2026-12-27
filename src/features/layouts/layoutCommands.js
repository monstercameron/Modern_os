/**
 * What the shell can do with saved layouts. The taskbar, the menus, the keymap
 * and the tiles all call these; LayoutsHost.jsx draws what they ask for.
 */

import { LayoutGrid } from 'lucide-react';
import eventBus from '../../utils/eventBus.js';
import { store } from '../../kernel/index.js';
import { placeLabel } from '../../kernel/rooms.js';
import { getLayout, updateLayout, removeLayout, putBack } from './savedLayouts.js';
import { captureLayout, openLayout } from './layoutSnapshot.js';
import { reportLaunch } from '../launcher/keepOpen.js';

export const LAYOUT_NAME = 'layouts.name';
export const LAYOUT_NOTICE = 'layouts.notice';

export const notice = (message, undo) => eventBus.publish(LAYOUT_NOTICE, { message, undo });

/** Whether the workspace on screen has anything a layout could hold. */
export const hasSomethingToSave = (state) =>
  state.windows.some((w) => w.ws === state.workspaces.current && !w.parentId);

/** Ask for a name, then save the workspace on screen. */
export function askSave() {
  if (!hasSomethingToSave(store.getState())) {
    notice('Nothing to save: this workspace has no windows.');
    return;
  }
  eventBus.publish(LAYOUT_NAME, { mode: 'save' });
}

export function askRename(id) {
  if (getLayout(id)) eventBus.publish(LAYOUT_NAME, { mode: 'rename', id });
}

/** `keepOpen` opens it behind the start screen. */
export function openSaved(id, { keepOpen = false } = {}) {
  const entry = getLayout(id);
  if (!entry) return;
  const before = store.getState();
  const message = openLayout(entry.desktop, entry.name, { keepOpen });
  if (message) notice(message);
  // A refusal leaves the desktop as it was, and has said why.
  if (!keepOpen || store.getState() === before) return;
  reportLaunch({
    id: `layout:${id}`, title: entry.name, icon: LayoutGrid, color: 'bg-slate-800',
    detail: 'Layout opened behind Start', ok: true, quiet: !!message,
  });
}

/** Replace what a layout holds with the workspace on screen. */
export function updateSaved(id) {
  const desktop = captureLayout();
  if (!desktop) {
    notice('Nothing to save: this workspace has no windows.');
    return;
  }
  const was = updateLayout(id, desktop);
  if (!was) return;
  const { windows, workspaces } = store.getState();
  notice(`Updated “${was.name}” from ${placeLabel(windows, workspaces.current)}.`, () => putBack(was));
}

export function deleteSaved(id) {
  const removed = removeLayout(id);
  if (!removed) return;
  notice(`Deleted “${removed.entry.name}”.`, () => putBack(removed.entry, removed.index));
}
