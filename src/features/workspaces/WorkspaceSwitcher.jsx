import React, { useRef, useSyncExternalStore } from 'react';
import { motion } from 'framer-motion';
import { useKernel, dispatch, actions, select } from '../../kernel/index.js';
import keymap, { MOD_CHOICES } from '../../services/keymap.js';
import { useDropWorkspace, HOVER_DELAY } from '../wm/carry.js';

/** Minimum gap between wheel steps, so one trackpad swipe is not five. */
const WHEEL_STEP_MS = 150;

/** "Workspace 2: Notes, Terminal ×2" */
function describe({ index, titles }) {
  if (titles.length === 0) return `Workspace ${index}: empty`;
  const counts = new Map();
  for (const t of titles) counts.set(t, (counts.get(t) || 0) + 1);
  const names = [...counts].map(([t, n]) => (n > 1 ? `${t} \u00d7${n}` : t));
  return `Workspace ${index}: ${names.join(', ')}`;
}

/**
 * Workspace indicator for the taskbar.
 *
 * One cell per workspace: accented when it is the one on screen, solid with a
 * dot when it holds windows, dashed and dim when empty. Clicking or scrolling
 * switches; the same thing the $mod+N binding does. A dragged window can be
 * dropped on a cell, or rested there until that workspace comes up.
 */
export function WorkspaceSwitcher() {
  const workspaces = useKernel(select.workspaceOccupancy);
  const mod = useSyncExternalStore(keymap.onModChange, keymap.getMod);
  const modLabel = MOD_CHOICES[mod]?.label || mod;
  const launcherOpen = useKernel(select.isLauncherOpen);
  /** The cell a dragged window is over. */
  const dropWorkspace = useDropWorkspace();
  const lastWheel = useRef(0);

  const onWheel = (e) => {
    const delta = e.deltaY || e.deltaX;
    if (!delta || e.timeStamp - lastWheel.current < WHEEL_STEP_MS) return;
    lastWheel.current = e.timeStamp;
    const current = workspaces.find((ws) => ws.current).index;
    const next = current + Math.sign(delta);
    // Stops at the ends rather than wrapping.
    if (next >= 1 && next <= workspaces.length) dispatch(actions.switchWorkspace(next));
  };

  return (
    <div
      className="flex items-center gap-1 mr-3 pr-3 border-r"
      style={{ borderColor: 'var(--theme-border)' }}
      role="group"
      aria-label="Workspaces"
      onWheel={onWheel}
    >
      {workspaces.map((ws) => (
        <button
          key={ws.index}
          type="button"
          aria-current={ws.current ? 'true' : undefined}
          aria-label={`Workspace ${ws.index}${ws.windowCount ? `, ${ws.windowCount} window${ws.windowCount === 1 ? '' : 's'}` : ', empty'}`}
          title={`${describe(ws)} (${modLabel}+${ws.index})`}
          data-workspace={ws.index}
          data-current={ws.current ? 'true' : 'false'}
          data-occupied={ws.occupied ? 'true' : 'false'}
          data-drop-hover={dropWorkspace === ws.index ? 'true' : undefined}
          onClick={() => dispatch(actions.switchWorkspace(ws.index))}
          // Clicking the current workspace toggles back to it: it dismisses the
          // start screen over windows, or brings it up on an empty workspace.
          className={`relative isolate w-6 h-6 grid place-items-center text-[10px] font-medium transition-colors hover:brightness-125 ${
            ws.current && launcherOpen !== ws.occupied ? 'cursor-default' : 'cursor-pointer'
          }`}
          style={{
            // Theme tokens rather than fixed white, so the indicator stays
            // legible on a light taskbar.
            color: ws.current
              ? 'var(--theme-accent-text)'
              : ws.occupied ? 'var(--theme-text)' : 'var(--theme-text-muted)',
            backgroundColor: ws.current ? 'var(--theme-accent)' : 'transparent',
            border: `1px ${ws.current || ws.occupied ? 'solid' : 'dashed'} ${ws.current ? 'var(--theme-accent)' : 'var(--theme-border)'}`,
            borderRadius: 'var(--theme-radius-sm)',
            ...(dropWorkspace === ws.index
              ? { outline: '2px solid var(--theme-accent)', outlineOffset: 1 }
              : null),
          }}
        >
          {/* Fills over the wait, so it is plain that resting here does something. */}
          {dropWorkspace === ws.index && !ws.current && (
            <motion.span
              aria-hidden="true"
              data-drop-wait
              className="absolute inset-0 -z-10 pointer-events-none"
              style={{ backgroundColor: 'var(--theme-accent)', opacity: 0.4, originY: 1 }}
              initial={{ scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{ duration: HOVER_DELAY / 1000, ease: 'linear' }}
            />
          )}
          {ws.index}
          {!ws.current && ws.occupied && (
            <motion.span
              layoutId={`ws-dot-${ws.index}`}
              className="absolute bottom-0.5 w-1 h-1 rounded-full"
              style={{ backgroundColor: 'var(--theme-accent)' }}
            />
          )}
        </button>
      ))}
    </div>
  );
}

export default WorkspaceSwitcher;
