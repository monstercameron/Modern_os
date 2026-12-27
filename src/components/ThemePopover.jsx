import React, { useRef } from 'react';
import { motion } from 'framer-motion';
import { Palette, X } from 'lucide-react';
import { useMotion } from '../hooks/useMotion.js';
import { useDialogFocus } from '../hooks/useDialogFocus.js';
import { TB } from '../utils/constants.js';
import { WindowControlButton, WindowHeaderBar } from './WindowControls.jsx';
import { AccentPicker, PresetPicker, RadiusPicker } from './ThemeControls.jsx';

/**
 * The taskbar's theme and accent popover. The desktop behind it is not dimmed:
 * watching it change is the point.
 */
export function ThemePopover({ onClose }) {
  const motionSettings = useMotion();
  const rootRef = useRef(null);

  // Takes focus on open and hands it back to the taskbar button on close.
  const onKeyDown = useDialogFocus(rootRef, { onClose, name: 'the theme picker' });

  return (
    <>
      <div className="fixed inset-0 z-[1640]" style={{ top: TB }} onClick={onClose} data-theme-backdrop />
      <motion.div
        ref={rootRef}
        role="dialog"
        aria-modal="true"
        aria-label="Theme and accent"
        data-theme-popover
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="fixed right-2 z-[1650] w-[336px] max-w-[calc(100vw-16px)] flex flex-col overflow-hidden border"
        style={{
          top: TB + 4,
          maxHeight: `calc(100vh - ${TB + 12}px)`,
          backgroundColor: 'var(--theme-surface-elevated)',
          borderColor: 'var(--theme-chrome-border)',
          color: 'var(--theme-text)',
          borderRadius: 'var(--theme-radius)',
          boxShadow: 'var(--theme-shadow)',
        }}
        initial={{ opacity: 0, y: -4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={motionSettings.tween('fast')}
      >
        <WindowHeaderBar
          icon={<Palette size={15} />}
          title="Theme & Accent"
          actions={(
            <WindowControlButton label="Close theme picker" onClick={onClose}>
              <X size={14} />
            </WindowControlButton>
          )}
        />
        <div className="p-3 space-y-3 overflow-y-auto">
          <Section title="Theme"><PresetPicker /></Section>
          <Section title="Accent"><AccentPicker /></Section>
          <Section title="Corners"><RadiusPicker /></Section>
        </div>
      </motion.div>
    </>
  );
}

function Section({ title, children }) {
  return (
    <section>
      <h3
        className="text-[10px] font-semibold uppercase tracking-wider mb-1.5"
        style={{ color: 'var(--theme-text-muted)' }}
      >
        {title}
      </h3>
      {children}
    </section>
  );
}
