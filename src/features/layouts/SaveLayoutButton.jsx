import React from 'react';
import { BookmarkPlus } from 'lucide-react';
import { WindowControlButton } from '../../components/WindowControls.jsx';
import { closeAgentOverlay } from '../agent/overlayStore.js';
import { useKernel } from '../../kernel/index.js';
import keymap, { MOD_CHOICES } from '../../services/keymap.js';
import { askSave, hasSomethingToSave } from './layoutCommands.js';

/** $mod+$alt+L as it is typed with the modifier in use. */
const chordLabel = () => {
  const mod = keymap.getMod();
  const third = mod.split('+').includes('alt') ? 'Shift' : 'Alt';
  return `${MOD_CHOICES[mod]?.label ?? mod}+${third}+L`;
};

/** The taskbar's way to keep the arrangement on screen. */
export function SaveLayoutButton() {
  const available = useKernel(hasSomethingToSave);

  return (
    <WindowControlButton
      label="Save layout"
      title={available ? `Save layout (${chordLabel()})` : 'Save layout needs a window on this workspace'}
      // Not “disabled”, which would drop keyboard focus.
      aria-disabled={!available || undefined}
      aria-haspopup="dialog"
      size="sm"
      className="aria-disabled:opacity-40"
      data-save-layout
      onClick={() => {
        if (!available) return;
        closeAgentOverlay({ restoreFocus: false });
        askSave();
      }}
    >
      <BookmarkPlus size={15} />
    </WindowControlButton>
  );
}

export default SaveLayoutButton;
