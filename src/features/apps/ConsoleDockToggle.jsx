import React from 'react';
import { PanelBottom, PanelRight } from 'lucide-react';
import { WindowControlButton } from '../../components/WindowControls.jsx';

/**
 * The console header's switch between docking below the app and beside it.
 *
 * In a window too narrow for both it stays in place, focusable, and its tooltip
 * says why it will not move.
 *
 * @param {object} props.drawer - what useDrawerResize returned
 */
export function ConsoleDockToggle({ drawer }) {
  const { side, canSide, preference, toggleSide } = drawer;

  let label = side ? 'Dock console to the bottom' : 'Dock console to the side';
  if (!canSide) {
    label = preference === 'side'
      ? 'Side by side returns when this window is wider'
      : 'Widen this window to dock the console at the side';
  }
  const Icon = side ? PanelBottom : PanelRight;

  return (
    <WindowControlButton
      label={label}
      size="sm"
      // Negative margins: a full-size button in a slim bar.
      className="-my-1 aria-disabled:opacity-35"
      aria-disabled={!canSide || undefined}
      onClick={toggleSide}
    >
      <Icon size={13} />
    </WindowControlButton>
  );
}

export default ConsoleDockToggle;
