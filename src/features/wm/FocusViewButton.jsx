import React from 'react';
import { WindowControlButton } from '../../components/WindowControls.jsx';
import { closeAgentOverlay } from '../agent/overlayStore.js';
import { useKernel, dispatch, actions, select } from '../../kernel/index.js';
import keymap, { MOD_CHOICES } from '../../services/keymap.js';

/** One window in the middle with others round it. */
function RingIcon() {
  return (
    <svg
      width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" aria-hidden="true"
    >
      <rect x="7" y="7" width="10" height="10" />
      <path d="M9 3h6M9 21h6M3 9v6M21 9v6" />
    </svg>
  );
}

/** $mod+$alt+F as it is typed with the modifier in use. */
const chordLabel = () => {
  const mod = keymap.getMod();
  const third = mod.split('+').includes('alt') ? 'Shift' : 'Alt';
  return `${MOD_CHOICES[mod]?.label ?? mod}+${third}+F`;
};

/**
 * The taskbar's way in and out of the focus view.
 *
 * @param {object} props
 * @param {boolean} props.available whether this workspace has a tiled window
 */
export function FocusViewButton({ available }) {
  const on = useKernel(select.focusViewOn);
  const launcherOpen = useKernel(select.isLauncherOpen);
  // Under the start screen the view is out of sight, so not shown as pressed.
  const pressed = on && !launcherOpen;

  return (
    <WindowControlButton
      label="Focus view"
      title={available
        ? `${pressed ? 'Leave focus view' : 'Focus view'} (${chordLabel()})`
        : 'Focus view needs a tiled window'}
      aria-pressed={pressed}
      // Not “disabled”, which would drop keyboard focus.
      aria-disabled={!available || undefined}
      // The size of its neighbours: the taskbar has little to spare when narrow.
      size="sm"
      className="aria-disabled:opacity-40"
      data-focus-view-toggle
      onClick={() => {
        if (!available) return;
        closeAgentOverlay({ restoreFocus: false });
        // Under the start screen a press means "show me", never "leave".
        if (launcherOpen) dispatch([actions.closeLauncher(), actions.setFocusView(true)]);
        else dispatch(actions.toggleFocusView());
      }}
    >
      <RingIcon />
    </WindowControlButton>
  );
}

export default FocusViewButton;
