import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, Bell, BellOff, Check, ChevronDown, Settings2,
  Mail, MessageSquare, Calendar, Music, Download, ShieldAlert, Info,
  Wifi, WifiOff, Bluetooth, Volume2, VolumeX, Sun, Moon, Battery, Trash2,
} from 'lucide-react';
import { useSettings } from '../hooks/useSettings.jsx';
import { useTheme } from '../ThemeContext.jsx';
import { useMotion } from '../hooks/useMotion.js';
import { useInertWhenClosed } from '../hooks/useInertWhenClosed.js';
import { useDialogFocus } from '../hooks/useDialogFocus.js';
import { focusablesIn } from '../utils/focus.js';
import MediaControls from './MediaControls.jsx';
import { WindowControlButton, WindowHeaderBar } from './WindowControls.jsx';
import eventBus from '../utils/eventBus.js';
import { TB } from '../utils/constants.js';
import { APPS } from '../config/apps.js';
import { MAX_HISTORY, appIdFor, goToApp, nextNotificationId, useBadgeSync } from '../features/notifications/notifications.js';
import { useDemoNotifications } from '../features/notifications/demo.js';
import { NotificationToast } from '../features/notifications/NotificationToast.jsx';

/**
 * The notification centre.
 *
 * A panel, not a takeover. It used to be a full-screen sheet with a 20px blur
 * over everything, which meant four notifications cost you the entire desktop —
 * and on a tiling desktop that is the layout you were in the middle of reading.
 * It now slides in from the taskbar's status cluster, the width of a column,
 * and leaves your work visible beside it.
 *
 * Notifications group by app so twelve of them read as three sources rather
 * than a wall, each one can be dismissed on its own, and times are real and
 * tick while the panel is open.
 */

/** Lucide stand-ins for the apps that post notifications. */
const APP_ICONS = {
  Email: Mail,
  Messages: MessageSquare,
  Calendar,
  Music,
  Downloads: Download,
  Security: ShieldAlert,
};
const iconFor = (app) => APP_ICONS[app]
  || APPS.find((a) => a.id === appIdFor({ app }))?.icon || Info;

/** "2m", "3h", "yesterday" — short enough to sit beside a title. */
function relativeTime(at, now) {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 45) return 'now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days}d`;
}

/** The unread ones match the starting badges and what Mail and Messages hold. */
const seed = () => {
  const now = Date.now();
  const min = 60 * 1000;
  return [
    { id: 1, app: 'Email', title: 'Sarah Johnson', message: 'Re: Tiling layout review — the dwindle split feels right at three windows.', at: now - 2 * min, unread: true },
    { id: 2, app: 'Messages', title: 'Alex Rivera', message: 'Let\u2019s sync up at 3pm about the roadmap', at: now - 15 * min, unread: true },
    { id: 3, app: 'Email', title: 'Mike Chen', message: 'Event bus subscriber audit', at: now - 18 * min, unread: true },
    { id: 4, app: 'Messages', title: 'Sarah Johnson', message: 'Good. See you at the review.', at: now - 22 * min, unread: true },
    { id: 5, app: 'Calendar', title: 'Layout review', message: 'Starts in 30 minutes · Room 2', at: now - 30 * min, unread: false },
    { id: 6, app: 'Downloads', title: 'modern-os-0.4.tar.gz', message: 'Finished · 48.2 MB', at: now - 95 * min, unread: false },
    { id: 7, app: 'Music', title: 'New in your library', message: 'Summer Vibes — Neon Lights', at: now - 3 * 60 * min, unread: false },
  ];
};

export function NotificationCenter({ isOpen, onClose }) {
  const motionSettings = useMotion();
  const [notifications, setNotifications] = useState(seed);
  const [collapsed, setCollapsed] = useState({});
  const [now, setNow] = useState(() => Date.now());
  const rootRef = useRef(null);

  // The demo feed and its pop-up live here: the panel is always mounted.
  const { settings, updateSetting } = useSettings();
  const paused = Boolean(settings.notifications.demoPaused);
  const silenced = settings.notifications.doNotDisturb || !settings.notifications.enabled;
  useDemoNotifications(paused || !settings.notifications.enabled);
  useBadgeSync(notifications, setNotifications);

  // Closed, but still on screen for a moment: keep it out of the tab order.
  useInertWhenClosed(rootRef, isOpen);

  /*
   * A dialog: focus moves in on open and back to the taskbar button on close,
   * Tab wraps rather than walking out behind the scrim, and Escape closes it
   * through the keymap, ahead of anything the desktop binds.
   */
  const onPanelKeyDown = useDialogFocus(rootRef, { open: isOpen, onClose, name: 'the notification centre' });

  // Dismissing takes the focused button with it. Stand on whatever moved up.
  const focusAt = useRef(0);
  const onPanelFocus = useCallback((e) => {
    focusAt.current = Math.max(0, focusablesIn(rootRef.current).indexOf(e.target));
  }, []);

  // Times are only worth re-rendering while someone is looking at them.
  useEffect(() => {
    if (!isOpen) return undefined;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, [isOpen]);

  useEffect(() => {
    const offs = [
      eventBus.subscribe(eventBus.TOPICS.NOTIFICATION_NEW, (data) => {
        const item = { id: nextNotificationId(), at: Date.now(), unread: true, ...data };
        setNotifications((prev) => [item, ...prev].slice(0, MAX_HISTORY));
      }),
      eventBus.subscribe(eventBus.TOPICS.NOTIFICATION_READ, (id) => {
        setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, unread: false } : n)));
      }),
      eventBus.subscribe(eventBus.TOPICS.NOTIFICATION_CLEAR, (id) => {
        setNotifications((prev) => prev.filter((n) => n.id !== id));
      }),
      eventBus.subscribe(eventBus.TOPICS.NOTIFICATION_CLEAR_ALL, () => setNotifications([])),
    ];
    return () => offs.forEach((off) => off());
  }, []);

  const unread = notifications.filter((n) => n.unread).length;

  useEffect(() => {
    const root = rootRef.current;
    if (!isOpen || !root) return;
    const at = document.activeElement;
    if (at && at !== document.body && !(at.disabled && root.contains(at))) return;
    const left = focusablesIn(root);
    (left[Math.min(focusAt.current, left.length - 1)] || root).focus({ preventScroll: true });
  }, [notifications]);

  /** Newest first, grouped by app, groups ordered by their newest member. */
  const groups = useMemo(() => {
    const byApp = new Map();
    for (const n of [...notifications].sort((a, b) => b.at - a.at)) {
      if (!byApp.has(n.app)) byApp.set(n.app, []);
      byApp.get(n.app).push(n);
    }
    return [...byApp.entries()].map(([app, items]) => ({ app, items }));
  }, [notifications]);

  const dismiss = useCallback((id) => setNotifications((p) => p.filter((n) => n.id !== id)), []);
  const markRead = useCallback((id) => setNotifications((p) => p.map((n) => (n.id === id ? { ...n, unread: false } : n))), []);
  const dismissApp = useCallback((app) => setNotifications((p) => p.filter((n) => n.app !== app)), []);
  const openNotification = useCallback((n) => {
    markRead(n.id);
    const appId = appIdFor(n);
    if (!appId) return;
    onClose();
    goToApp(appId);
  }, [markRead, onClose]);

  return (
    <>
    <NotificationToast enabled={!isOpen && !silenced} preview={settings.notifications.showPreviews} />
    <AnimatePresence>
      {isOpen && (
        <>
          {/*
            A scrim, not a blur wall. It catches the outside click and takes the
            desktop back a step without hiding what you were doing.
          */}
          <motion.div
            className="fixed inset-0 z-[1790]"
            style={{ top: TB, backgroundColor: 'var(--theme-overlay)' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={motionSettings.tween('fast')}
            onClick={onClose}
          />

          <motion.div
            data-notification-center
            ref={rootRef}
            tabIndex={-1}
            onKeyDown={onPanelKeyDown}
            onFocus={onPanelFocus}
            role="dialog"
            aria-modal="true"
            aria-label="Notifications and quick settings"
            className="fixed right-0 z-[1800] flex flex-col border-l w-full sm:w-[400px]"
            style={{
              top: TB,
              bottom: 0,
              backgroundColor: 'var(--theme-surface)',
              borderColor: 'var(--theme-border)',
              boxShadow: 'var(--theme-shadow)',
            }}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={motionSettings.spring('normal')}
          >
            {/* ---- header ---- */}
            <WindowHeaderBar
              className="!min-h-12"
              icon={<Bell size={15} />}
              title="Notifications"
              actions={(
                <>
                  {notifications.length > 0 && (
                    <>
                      <WindowControlButton
                        label="Mark all as read"
                        onClick={() => setNotifications((p) => p.map((n) => ({ ...n, unread: false })))}
                        disabled={unread === 0}
                      >
                        <Check size={14} />
                      </WindowControlButton>
                      <WindowControlButton label="Clear all" onClick={() => setNotifications([])}>
                        <Trash2 size={14} />
                      </WindowControlButton>
                    </>
                  )}
                  <WindowControlButton label="Close notifications" onClick={onClose}>
                    <X size={14} />
                  </WindowControlButton>
                </>
              )}
            >
              {unread > 0 && (
                <span
                  className="px-1.5 py-px text-[10px] font-semibold tabular-nums"
                  style={{
                    backgroundColor: 'var(--theme-accent)',
                    color: 'var(--theme-accent-text)',
                    borderRadius: 'var(--theme-radius-sm)',
                  }}
                >
                  {unread}<span className="sr-only"> unread</span>
                </span>
              )}
            </WindowHeaderBar>

            <button
              type="button"
              role="switch"
              aria-checked={paused}
              data-press="flat"
              onClick={() => updateSetting('notifications.demoPaused', !paused)}
              className="shrink-0 flex items-center gap-2 px-4 h-9 border-b text-left text-[12px] cursor-pointer"
              style={{ borderColor: 'var(--theme-border)', color: 'var(--theme-text)' }}
            >
              <span className="flex-1">Pause demo notifications</span>
              <span
                aria-hidden="true"
                className="flex w-8 h-4 p-0.5 border"
                style={{
                  justifyContent: paused ? 'flex-end' : 'flex-start',
                  backgroundColor: paused ? 'var(--theme-accent)' : 'transparent',
                  borderColor: paused ? 'var(--theme-accent)' : 'var(--theme-text-muted)',
                }}
              >
                <span className="w-2.5 h-full" style={{ backgroundColor: paused ? 'var(--theme-accent-text)' : 'var(--theme-text-muted)' }} />
              </span>
            </button>

            {/* ---- notifications ---- */}
            <div className="flex-1 min-h-0 overflow-y-auto">
              {groups.length === 0 ? (
                <div className="h-full grid place-items-center px-8 text-center">
                  <div>
                    <BellOff size={28} className="mx-auto mb-3 opacity-40" style={{ color: 'var(--theme-text-muted)' }} />
                    <div className="text-[13px] font-medium" style={{ color: 'var(--theme-text)' }}>
                      Nothing new
                    </div>
                    <div className="text-[12px] mt-0.5" style={{ color: 'var(--theme-text-muted)' }}>
                      Notifications from your apps land here.
                    </div>
                  </div>
                </div>
              ) : (
                groups.map(({ app, items }) => {
                  const Icon = iconFor(app);
                  const isCollapsed = collapsed[app];
                  const groupUnread = items.filter((n) => n.unread).length;
                  return (
                    <section key={app} className="border-b" style={{ borderColor: 'var(--theme-border)' }}>
                      <div className="group/head flex items-center gap-2 px-4 h-9">
                        <button
                          onClick={() => setCollapsed((c) => ({ ...c, [app]: !c[app] }))}
                          className="flex items-center gap-2 flex-1 min-w-0 text-left"
                          aria-expanded={!isCollapsed}
                        >
                          <Icon size={13} style={{ color: groupUnread ? 'var(--theme-accent)' : 'var(--theme-text-muted)' }} />
                          <span className="text-[11px] font-semibold uppercase tracking-wide truncate" style={{ color: 'var(--theme-text-muted)' }}>
                            {app}
                          </span>
                          <span className="text-[10px] tabular-nums" style={{ color: 'var(--theme-text-muted)' }}>
                            {items.length}<span className="sr-only"> notifications</span>
                          </span>
                          <motion.span
                            animate={{ rotate: isCollapsed ? -90 : 0 }}
                            transition={motionSettings.tween('fast')}
                            style={{ color: 'var(--theme-text-muted)', lineHeight: 0 }}
                          >
                            <ChevronDown size={12} />
                          </motion.span>
                        </button>
                        <button
                          onClick={() => dismissApp(app)}
                          aria-label={`Clear all from ${app}`}
                          className="opacity-0 group-hover/head:opacity-100 focus:opacity-100 text-[10px] px-1.5 py-0.5 transition-opacity"
                          style={{ color: 'var(--theme-text-muted)' }}
                        >
                          Clear
                        </button>
                      </div>

                      <AnimatePresence initial={false}>
                        {!isCollapsed && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={motionSettings.tween('fast')}
                            className="overflow-hidden"
                          >
                            {items.map((n) => (
                              <NotificationRow
                                key={n.id}
                                preview={settings.notifications.showPreviews}
                                n={n}
                                now={now}
                                onOpen={openNotification}
                                onDismiss={dismiss}
                              />
                            ))}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </section>
                  );
                })
              )}
            </div>

            {/* ---- media + quick settings ---- */}
            <div className="shrink-0 border-t" style={{ borderColor: 'var(--theme-border)' }}>
              <MediaControls />
              <QuickSettingsStrip onClose={onClose} />
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
    </>
  );
}

/** A single notification. Dismiss appears on hover, and on focus for the keyboard. */
function NotificationRow({ n, now, onOpen, onDismiss, preview }) {
  return (
    <div
      className="group/row relative flex gap-3 px-4 py-2.5 transition-colors hover:bg-[var(--theme-surface-alt)]"
      style={{ backgroundColor: n.unread ? 'var(--theme-accent-soft)' : 'transparent' }}
    >
      {/* The unread mark is an edge, not a dot: it survives a dense list. */}
      {n.unread && (
        <span className="absolute left-0 top-0 bottom-0 w-[2px]" style={{ backgroundColor: 'var(--theme-accent)' }} />
      )}

      {/*
        A real button, not a div with a click handler: opening a notification
        is an action, and Tab has to be able to reach it and Enter has to
        work. The button carries the whole body so the hit area is unchanged.
      */}
      <button
        type="button"
        data-press="flat"
        onClick={() => onOpen(n)}
        className="flex-1 min-w-0 text-left cursor-pointer"
      >
        {n.unread && <span className="sr-only">Unread. </span>}
        <div className="flex items-baseline gap-2">
          <span className="text-[12px] font-medium truncate" style={{ color: 'var(--theme-text)' }}>
            {n.title}
          </span>
          <span className="ml-auto text-[10px] tabular-nums shrink-0" style={{ color: 'var(--theme-text-muted)' }}>
            {relativeTime(n.at, now)}
          </span>
        </div>
        <p className="text-[12px] leading-snug line-clamp-2 mt-0.5" style={{ color: 'var(--theme-text-muted)' }}>
          {preview ? n.message : 'Preview hidden'}
        </p>
      </button>

      <button
        onClick={() => onDismiss(n.id)}
        aria-label={`Dismiss: ${n.title}`}
        className="self-start opacity-0 group-hover/row:opacity-100 focus:opacity-100 transition-opacity p-0.5"
        style={{ color: 'var(--theme-text-muted)' }}
      >
        <X size={12} />
      </button>
    </div>
  );
}

/**
 * Quick settings, compressed.
 *
 * These were four large cards and two boxed sliders taking half the screen.
 * They are controls you flick on the way past, so they get one row of square
 * toggles and two inline sliders, and the space goes to the notifications.
 */
function QuickSettingsStrip({ onClose }) {
  const { settings, updateSetting } = useSettings();
  const { currentTheme, setTheme } = useTheme();

  const dark = currentTheme === 'dark';
  const toggles = [
    { key: 'wifi', icon: settings.system.wifi ? Wifi : WifiOff, label: 'Wi-Fi', on: settings.system.wifi,
      act: () => updateSetting('system.wifi', !settings.system.wifi) },
    { key: 'bt', icon: Bluetooth, label: 'Bluetooth', on: settings.system.bluetooth,
      act: () => updateSetting('system.bluetooth', !settings.system.bluetooth) },
    { key: 'theme', icon: dark ? Moon : Sun, label: 'Dark mode', on: dark,
      act: () => { const next = dark ? 'light' : 'dark'; setTheme(next); updateSetting('theme.mode', next); } },
    { key: 'dnd', icon: settings.notifications.doNotDisturb ? BellOff : Bell, label: 'Do not disturb',
      on: settings.notifications.doNotDisturb,
      act: () => updateSetting('notifications.doNotDisturb', !settings.notifications.doNotDisturb) },
  ];

  return (
    <div className="p-3 space-y-3">
      <div className="grid grid-cols-4 gap-1.5">
        {toggles.map((t) => (
          <button
            key={t.key}
            onClick={t.act}
            aria-pressed={t.on}
            title={t.label}
            className="wc-toggle flex flex-col items-center justify-center gap-1 py-2"
          >
            <t.icon size={15} />
            <span className="text-[9px] font-medium leading-none truncate max-w-full px-1">{t.label}</span>
          </button>
        ))}
      </div>

      <Slider
        icon={settings.system.volume === 0 ? VolumeX : Volume2}
        label="Volume"
        value={settings.system.volume}
        onChange={(v) => updateSetting('system.volume', v)}
      />
      <Slider
        icon={Sun}
        label="Brightness"
        value={settings.system.brightness}
        onChange={(v) => updateSetting('system.brightness', v)}
      />

      <div className="flex items-center gap-2 pt-0.5">
        <Battery size={13} style={{ color: 'var(--theme-text-muted)' }} />
        <div className="flex-1 h-1 overflow-hidden" style={{ backgroundColor: 'var(--theme-border)', borderRadius: 'var(--theme-radius-sm)' }}>
          <div className="h-full" style={{ width: '87%', backgroundColor: 'var(--theme-success, var(--theme-accent))' }} />
        </div>
        <span className="text-[10px] tabular-nums" style={{ color: 'var(--theme-text-muted)' }}>87%</span>
        <button
          onClick={() => { eventBus.publish(eventBus.TOPICS.APP_LAUNCH, { appId: 'settings' }); onClose(); }}
          className="flex items-center gap-1 text-[11px] px-1.5 py-1"
          style={{ color: 'var(--theme-text-muted)' }}
          title="Open Settings"
          aria-label="Open Settings"
        >
          <Settings2 size={13} />
        </button>
      </div>
    </div>
  );
}

function Slider({ icon: Icon, label, value, onChange }) {
  return (
    <label className="flex items-center gap-2.5">
      <Icon size={13} className="shrink-0" style={{ color: 'var(--theme-text-muted)' }} />
      <span className="sr-only">{label}</span>
      <input
        type="range"
        min="0"
        max="100"
        value={value}
        aria-label={label}
        onChange={(e) => onChange(parseInt(e.target.value, 10))}
        className="flex-1 h-1 appearance-none cursor-ew-resize"
        style={{
          borderRadius: 'var(--theme-radius-sm)',
          background: `linear-gradient(to right, var(--theme-accent) ${value}%, var(--theme-border) ${value}%)`,
        }}
      />
      <span className="text-[10px] tabular-nums w-7 text-right" style={{ color: 'var(--theme-text-muted)' }}>
        {value}
      </span>
    </label>
  );
}

export default NotificationCenter;
