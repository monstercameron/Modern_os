import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { APPS } from '../../config/apps.js';
import { useMotion } from '../../hooks/useMotion.js';
import eventBus, { TOPICS } from '../../utils/eventBus.js';
import { focusDesktop } from '../../utils/shellFocus.js';
import { appIdFor, goToApp } from './notifications.js';

export const TOAST_MS = 6000;

/**
 * The pop-up for a notification that asks for one.
 *
 * It never takes focus and is not a live region: the shell's Announcer already
 * says it, politely. It stays while the pointer or the keyboard is on it.
 */
export function NotificationToast({ enabled, preview = true }) {
  const motionSettings = useMotion();
  const [toast, setToast] = useState(null);
  const [heldId, setHeldId] = useState(null);
  const held = useRef(null);
  held.current = heldId;
  const ref = useRef(null);

  useEffect(() => {
    if (!enabled) {
      setToast(null);
      return undefined;
    }
    return eventBus.subscribe(TOPICS.NOTIFICATION_NEW, (data) => {
      if (!data?.popup) return;
      // Do not swap the words out from under someone reaching for them.
      setToast((current) => (current && current.id === held.current ? current : data));
    });
  }, [enabled]);

  useEffect(() => {
    if (!toast || heldId === toast.id) return undefined;
    const t = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(t);
  }, [toast, heldId]);

  const hold = () => setHeldId(toast.id);
  const release = () => {
    if (!ref.current?.contains(document.activeElement)) setHeldId(null);
  };

  const dismiss = () => {
    const hadFocus = ref.current?.contains(document.activeElement);
    setHeldId(null);
    setToast(null);
    if (hadFocus) focusDesktop();
  };

  const open = () => {
    eventBus.publish(TOPICS.NOTIFICATION_READ, toast.id);
    setHeldId(null);
    setToast(null);
    goToApp(appIdFor(toast));
  };

  const Icon = toast && APPS.find((a) => a.id === appIdFor(toast))?.icon;

  return (
    <AnimatePresence>
      {toast && (
        <motion.section
          key={toast.id}
          ref={ref}
          aria-label="New notification"
          data-notification-toast
          className="fixed right-3 bottom-9 z-[1780] flex items-start border w-[320px] max-w-[calc(100vw-24px)]"
          style={{
            backgroundColor: 'var(--theme-surface-elevated)',
            borderColor: 'var(--theme-border)',
            borderLeft: '3px solid var(--theme-accent)',
            boxShadow: 'var(--theme-shadow)',
          }}
          initial={{ x: '110%', opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: '110%', opacity: 0 }}
          transition={motionSettings.spring('normal')}
          onPointerEnter={hold}
          onPointerLeave={release}
          onFocus={hold}
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setHeldId(null); }}
        >
          <button type="button" data-press="flat" onClick={open} className="flex-1 min-w-0 flex gap-3 p-3 text-left cursor-pointer">
            {Icon && <Icon size={18} aria-hidden="true" className="shrink-0 mt-0.5" style={{ color: 'var(--theme-accent)' }} />}
            <span className="min-w-0">
              <span className="block text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--theme-text-muted)' }}>
                {toast.app}
              </span>
              <span className="block text-[13px] font-medium truncate" style={{ color: 'var(--theme-text)' }}>
                {toast.title}
              </span>
              <span className="block text-[12px] leading-snug line-clamp-2" style={{ color: 'var(--theme-text-muted)' }}>
                {preview ? toast.message : 'Preview hidden'}
              </span>
            </span>
          </button>
          <button
            type="button"
            aria-label="Dismiss pop-up"
            // A click here must not pull the caret out of what is being typed.
            onMouseDown={(e) => e.preventDefault()}
            onClick={dismiss}
            className="p-2 cursor-pointer"
            style={{ color: 'var(--theme-text-muted)' }}
          >
            <X size={12} />
          </button>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
