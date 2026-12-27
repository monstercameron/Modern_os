import React, { useSyncExternalStore } from 'react';
import { LayoutGrid } from 'lucide-react';
import { useKernel, select } from '../../kernel/index.js';
import keymap, { MOD_CHOICES } from '../../services/keymap.js';
import { TB } from '../../utils/constants.js';
import { useCarriedId } from '../wm/carry.js';

/**
 * What a desktop with nothing on it says. The start screen comes up by itself
 * on an empty workspace, so this is seen only once the user has shut it.
 */
export function EmptyDesktopHint() {
  const launcherOpen = useKernel(select.isLauncherOpen);
  const windows = useKernel(select.visibleWindows);
  const mod = useSyncExternalStore(keymap.onModChange, keymap.getMod);
  // A window in hand is over it: the words would run through the drop slot.
  const carried = useCarriedId();
  if (launcherOpen || carried || windows.length > 0) return null;
  return (
    // Words only: it takes no pointer, so clicks reach the desktop as before.
    <div
      data-empty-hint
      className="pointer-events-none absolute inset-x-0 bottom-0 grid place-items-center px-6 text-center text-sm"
      style={{ top: TB, color: 'var(--theme-text-muted)' }}
    >
      <p>
        Press Start <LayoutGrid size={14} aria-hidden="true" className="inline align-[-2px]" />
        {' '}or {MOD_CHOICES[mod]?.label || mod}+Space to open apps
      </p>
    </div>
  );
}

export default EmptyDesktopHint;
