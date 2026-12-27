import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { motion } from 'framer-motion';
import { useKernel, dispatch, actions, select } from '../../kernel/index.js';
import keymap, { MOD_CHOICES } from '../../services/keymap.js';
import { useDropWorkspace, useCarryAtBar, HOVER_DELAY } from '../wm/carry.js';

/** Minimum gap between wheel steps, so one trackpad swipe is not five. */
const WHEEL_STEP_MS = 150;

/** A phone's bar has no room for every cell beside a window list. */
export const FOLD_QUERY = '(max-width: 519px)';

function useMediaQuery(query) {
  const subscribe = useCallback((listener) => {
    const mq = window.matchMedia?.(query);
    mq?.addEventListener?.('change', listener);
    return () => mq?.removeEventListener?.('change', listener);
  }, [query]);
  return useSyncExternalStore(subscribe, () => !!window.matchMedia?.(query).matches);
}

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
 *
 * On a phone only the current cell shows. A press unfolds the rest, and so does
 * bringing a dragged window up to the bar.
 */
export function WorkspaceSwitcher() {
  const workspaces = useKernel(select.workspaceOccupancy);
  const mod = useSyncExternalStore(keymap.onModChange, keymap.getMod);
  const modLabel = MOD_CHOICES[mod]?.label || mod;
  const launcherOpen = useKernel(select.isLauncherOpen);
  /** The cell a dragged window is over. */
  const dropWorkspace = useDropWorkspace();
  const lastWheel = useRef(0);

  const narrow = useMediaQuery(FOLD_QUERY);
  const dragging = useCarryAtBar();
  const [unfolded, setUnfolded] = useState(false);
  const folded = narrow && !unfolded && !dragging;
  const current = workspaces.find((ws) => ws.current).index;
  const groupRef = useRef(null);

  // Folds again on a press elsewhere, on Escape, or once the workspace changes.
  useEffect(() => { setUnfolded(false); }, [current, narrow]);
  useEffect(() => {
    if (!unfolded) return undefined;
    const away = (e) => { if (!groupRef.current?.contains(e.target)) setUnfolded(false); };
    const escape = (e) => { if (e.key === 'Escape') setUnfolded(false); };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', escape);
    };
  }, [unfolded]);

  const onWheel = (e) => {
    const delta = e.deltaY || e.deltaX;
    if (!delta || e.timeStamp - lastWheel.current < WHEEL_STEP_MS) return;
    lastWheel.current = e.timeStamp;
    const next = current + Math.sign(delta);
    // Stops at the ends rather than wrapping.
    if (next >= 1 && next <= workspaces.length) dispatch(actions.switchWorkspace(next));
  };

  return (
    <div
      ref={groupRef}
      className="flex shrink-0 items-center gap-1 mr-3 pr-3 max-sm:gap-0.5 max-sm:mr-0.5 max-sm:pr-1 border-r"
      style={{ borderColor: 'var(--theme-border)' }}
      role="group"
      aria-label="Workspaces"
      onWheel={onWheel}
    >
      {(folded ? workspaces.filter((ws) => ws.current) : workspaces).map((ws) => (
        <button
          key={ws.index}
          type="button"
          aria-current={ws.current ? 'true' : undefined}
          aria-label={`Workspace ${ws.index}${ws.windowCount ? `, ${ws.windowCount} window${ws.windowCount === 1 ? '' : 's'}` : ', empty'}`}
          title={folded ? 'Show all workspaces' : `${describe(ws)} (${modLabel}+${ws.index})`}
          aria-expanded={narrow && ws.current ? !folded : undefined}
          data-workspace={ws.index}
          data-current={ws.current ? 'true' : 'false'}
          data-occupied={ws.occupied ? 'true' : 'false'}
          data-drop-hover={dropWorkspace === ws.index ? 'true' : undefined}
          onClick={() => {
            if (folded) {
              setUnfolded(true);
              return;
            }
            setUnfolded(false);
            dispatch(actions.switchWorkspace(ws.index));
          }}
          // Clicking the current workspace toggles back to it: it dismisses the
          // start screen over windows, or brings it up on an empty workspace.
          className={`relative isolate w-6 h-6 max-[360px]:w-5 grid place-items-center text-[10px] font-medium transition-colors hover:brightness-125 ${
            !folded && ws.current && launcherOpen !== ws.occupied ? 'cursor-default' : 'cursor-pointer'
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
          {/* A corner mark: there are more cells folded away. */}
          {folded && (
            <span
              aria-hidden="true"
              data-fold-mark
              className="absolute right-0 bottom-0 border-[3px] border-transparent"
              style={{ borderRightColor: 'currentColor', borderBottomColor: 'currentColor' }}
            />
          )}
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
