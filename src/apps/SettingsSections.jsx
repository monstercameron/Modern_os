/** The Network, Sound, Apps and Privacy pages of Settings. */
import React, { useState } from 'react';
import { APPS } from '../config/apps.js';
import { dispatch, actions, useKernel } from '../kernel/index.js';
import eventBus, { TOPICS } from '../utils/eventBus.js';
import { goToApp } from '../features/notifications/notifications.js';

export const NETWORKS = ['Home Wi-Fi', 'Studio 5G', 'Café Guest'];
export const OUTPUTS = ['Speakers', 'Headphones', 'Living room'];
const SIZES = ['1x1', '2x1', '2x2', '3x2'];

const Page = ({ title, hint, children }) => (
  <div className="space-y-5">
    <div>
      <h2 className="text-xl font-semibold">{title}</h2>
      {hint && <p className="text-xs text-slate-500 mt-1">{hint}</p>}
    </div>
    {children}
  </div>
);

const Line = ({ label, children }) => (
  <div className="flex items-center justify-between gap-3 py-1">
    <span>{label}</span>
    {children}
  </div>
);

function Network({ settings, updateSetting, Switch }) {
  const current = settings.system.network ?? NETWORKS[0];
  return (
    <Page title="Network" hint="Example networks. Nothing here touches your real connection.">
      <Line label="Wi-Fi">
        <Switch label="Wi-Fi" checked={settings.system.wifi} onChange={(v) => updateSetting('system.wifi', v)} />
      </Line>
      {settings.system.wifi ? (
        <ul className="space-y-1">
          {NETWORKS.map((name) => (
            <li key={name}>
              <Line label={name}>
                <button
                  type="button"
                  className="wc-toggle px-3 py-1 text-sm"
                  disabled={name === current}
                  onClick={() => updateSetting('system.network', name)}
                >
                  {name === current ? 'Connected' : 'Connect'}
                </button>
              </Line>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-500">Wi-Fi is off.</p>}
    </Page>
  );
}

function Sound({ settings, updateSetting, Switch }) {
  const { volume } = settings.system;
  const output = settings.system.output ?? OUTPUTS[0];
  return (
    <Page title="Sound" hint="No sound is played; these drive the demo players and notifications.">
      <div>
        <Line label="Volume"><span className="text-sm text-slate-500">{volume}%</span></Line>
        <input
          type="range" min="0" max="100" value={volume} aria-label="Volume"
          onChange={(e) => updateSetting('system.volume', Number(e.target.value))}
          className="w-full theme-range"
        />
      </div>
      <Line label="Output">
        <select
          aria-label="Output"
          value={output}
          onChange={(e) => updateSetting('system.output', e.target.value)}
          className="px-2 py-1 text-sm border border-slate-300 rounded bg-[var(--theme-surface)]"
        >
          {OUTPUTS.map((o) => <option key={o}>{o}</option>)}
        </select>
      </Line>
      <Line label="Notifications">
        <Switch label="Notifications" checked={settings.notifications.enabled}
          onChange={(v) => updateSetting('notifications.enabled', v)} />
      </Line>
      <Line label="Do not disturb">
        <Switch label="Do not disturb" checked={settings.notifications.doNotDisturb}
          onChange={(v) => updateSetting('notifications.doNotDisturb', v)} />
      </Line>
      <Line label="Demo notifications">
        <Switch label="Demo notifications" checked={!settings.notifications.demoPaused}
          onChange={(v) => updateSetting('notifications.demoPaused', !v)} />
      </Line>
    </Page>
  );
}

function Apps() {
  const sizes = useKernel((s) => s.tiles.sizes);
  const sizeOf = (app) => {
    const [, c, r] = /col-span-(\d) row-span-(\d)/.exec(sizes[app.id] ?? app.size) ?? [null, 1, 1];
    return `${c}x${r}`;
  };
  return (
    <Page title="Apps" hint={`${APPS.length} demo apps. Choose how big each one's tile is, or open it.`}>
      <ul className="space-y-1">
        {APPS.map((app) => (
          <li key={app.id} className="flex items-center gap-2 py-1">
            <app.icon size={16} aria-hidden="true" />
            <span className="flex-1 min-w-0 truncate">{app.title}</span>
            <select
              aria-label={`${app.title} tile size`}
              value={sizeOf(app)}
              onChange={(e) => {
                const [c, r] = e.target.value.split('x');
                dispatch(actions.setTileSize(app.id, `col-span-${c} row-span-${r}`));
              }}
              className="px-1 py-1 text-xs border border-slate-300 rounded bg-[var(--theme-surface)]"
            >
              {[...new Set([...SIZES, sizeOf(app)])].map((s) => <option key={s}>{s}</option>)}
            </select>
            <button type="button" className="wc-toggle px-2 py-1 text-xs" aria-label={`Open ${app.title}`}
              onClick={() => goToApp(app.id)}>
              Open
            </button>
          </li>
        ))}
      </ul>
    </Page>
  );
}

function Privacy({ settings, updateSetting, Switch }) {
  const [cleared, setCleared] = useState(false);
  return (
    <Page title="Privacy" hint="Everything stays in this browser. No camera, microphone or location is requested.">
      <Line label="Show message previews in notifications">
        <Switch label="Show message previews" checked={settings.notifications.showPreviews}
          onChange={(v) => updateSetting('notifications.showPreviews', v)} />
      </Line>
      <div>
        <button
          type="button"
          className="wc-toggle px-4 py-2"
          onClick={() => { eventBus.publish(TOPICS.NOTIFICATION_CLEAR_ALL); setCleared(true); }}
        >
          Clear notification history
        </button>
        {cleared && <p role="status" className="text-sm mt-2">Notification history cleared.</p>}
      </div>
    </Page>
  );
}

export const SECTIONS = { Network, Sound, Apps, Privacy };
