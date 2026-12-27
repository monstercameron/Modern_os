/**
 * "Embed in another layout" on a saved layout's menu: every other layout, those
 * that cannot take this one greyed out and saying why.
 */

import { MENU_ACTIONS } from '../../utils/contextMenuStateMachine.js';
import { embedRefusal } from '../../kernel/embed.js';
import { SNAPSHOT } from '../../kernel/rooms.js';
import { embedLayout } from '../snapshots/snapshotCommands.js';
import { getLayout, getLayouts } from './savedLayouts.js';

/** Why `source` cannot be put in `target`, short enough for a menu, or null. */
function reason(target, source) {
  const why = embedRefusal(target, source);
  if (why === 'self') return 'Is inside this layout';
  if (target.desktop.windows.some((w) => w.appId === SNAPSHOT && w.origin === source.id)) {
    return 'Already in it';
  }
  return why === 'deep' ? 'Would nest too deep' : null;
}

/** The menu's items for the layout `sourceId`. Each target carries `run`. */
export function embedMenu(sourceId) {
  const source = getLayout(sourceId);
  if (!source) return [];
  const item = { id: 'embed', label: 'Embed in another layout', icon: '⧉' };
  const others = getLayouts().filter((e) => e.id !== sourceId);
  if (!others.length) return [{ ...item, disabled: true, note: 'There is no other layout yet' }];
  return [{
    ...item,
    submenu: others.map((target) => {
      const note = reason(target, source);
      return {
        id: `embed-${target.id}`,
        label: target.name,
        icon: '▣',
        action: MENU_ACTIONS.EMBED_LAYOUT,
        ...(note && { disabled: true, note }),
        run: () => embedLayout(sourceId, target.id),
      };
    }),
  }];
}
