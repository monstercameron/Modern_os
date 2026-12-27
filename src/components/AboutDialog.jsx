import React, { useRef } from "react";
import { motion } from "framer-motion";
import { X } from "lucide-react";
import { WindowControlButton, WindowHeaderBar } from "./WindowControls.jsx";
import { useDialogFocus } from "../hooks/useDialogFocus.js";

export function AboutDialog({ appTitle, appIcon, onClose }) {
  const aboutMessages = {
    browser: {
      icon: '🌐',
      title: 'Browser',
      description: 'A modern web browser for Modern OS',
      version: '1.0.0'
    },
    terminal: {
      icon: '⌨️',
      title: 'Terminal',
      description: 'A powerful terminal emulator for Modern OS',
      version: '1.0.0'
    }
  };

  const rootRef = useRef(null);
  const onKeyDown = useDialogFocus(rootRef, { onClose, name: `About ${appTitle}` });

  const appInfo = aboutMessages[appTitle?.toLowerCase()] || {
    icon: appIcon || '❓',
    title: appTitle || 'Application',
    description: 'A Modern OS application',
    version: '1.0.0'
  };

  return (
    <motion.div
      className="fixed inset-0 flex items-center justify-center z-[9998]"
      style={{ backgroundColor: 'var(--theme-overlay)' }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        ref={rootRef}
        role="dialog"
        aria-modal="true"
        aria-label={`About ${appTitle}`}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        data-about-dialog
        className="w-96 overflow-hidden border"
        style={{
          backgroundColor: 'var(--theme-surface-elevated)',
          borderColor: 'var(--theme-chrome-border)',
          color: 'var(--theme-text)',
          borderRadius: 'var(--theme-radius)',
          boxShadow: 'var(--theme-shadow)',
        }}
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        <WindowHeaderBar
          title={`About ${appTitle}`}
          actions={(
            <WindowControlButton label="Close" variant="danger" onClick={onClose}>
              <X size={16} />
            </WindowControlButton>
          )}
        />

        {/* Content */}
        <div className="p-6 text-center">
          <div className="text-6xl mb-4">
            {typeof appInfo.icon === 'string' ? appInfo.icon : <appInfo.icon size={56} className="mx-auto" />}
          </div>
          <p className="text-3xl font-bold mb-2">{appInfo.title}</p>
          <p className="text-lg mb-4" style={{ color: 'var(--theme-text-muted)' }}>{appInfo.description}</p>
          <p className="text-sm" style={{ color: 'var(--theme-text-muted)' }}>Version {appInfo.version}</p>
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 p-4 border-t" style={{ borderColor: 'var(--theme-border)' }}>
          <button type="button" onClick={onClose} data-variant="accent" className="wc-toggle px-4 py-2 text-sm">
            Close
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
