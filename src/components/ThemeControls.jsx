import React from 'react';
import { Check, Pipette } from 'lucide-react';
import { useTheme } from '../ThemeContext.jsx';
import { ACCENT_SWATCHES, RADIUS_OPTIONS, readableText } from '../services/theme.js';

/**
 * Theme, accent and corner pickers, shared by the taskbar popover and
 * Settings so the two cannot disagree.
 */

export function PresetPicker({ detailed = false }) {
  const { theme, presets, setTheme } = useTheme();
  return (
    <div className="grid grid-cols-2 gap-2" role="group" aria-label="Theme">
      {Object.entries(presets).map(([key, preset]) => (
        <button
          key={key}
          type="button"
          onClick={() => setTheme(key)}
          aria-pressed={theme.preset === key}
          data-preset={key}
          className="wc-card flex items-center gap-2 p-2 text-left"
        >
          {/* A miniature of the preset, so these are its colours, not ours. */}
          <span
            aria-hidden="true"
            className="w-8 h-6 shrink-0 flex items-end gap-0.5 p-0.5 border"
            style={{ backgroundColor: preset.colors.background, borderColor: preset.colors.border }}
          >
            <span className="flex-1 h-3" style={{ backgroundColor: preset.colors.surface }} />
            <span className="w-2 h-3" style={{ backgroundColor: theme.accentOverride || preset.colors.accent }} />
          </span>
          <span className="min-w-0">
            <span className="block text-xs font-medium truncate">{preset.name}</span>
            {detailed && (
              <span className="block text-[10px] truncate" style={{ color: 'var(--theme-text-muted)' }}>
                {preset.radius}px radius &middot; {preset.shadow} shadow
              </span>
            )}
          </span>
        </button>
      ))}
    </div>
  );
}

function Swatch({ id, name, color, selected, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={name}
      title={name}
      aria-pressed={selected}
      data-accent={id}
      className="w-6 h-6 grid place-items-center border"
      style={{
        backgroundColor: color,
        color: readableText(color),
        borderColor: selected ? 'var(--theme-text)' : 'var(--theme-control-border)',
        borderRadius: 'var(--theme-radius-sm)',
      }}
    >
      {selected && <Check size={13} strokeWidth={3} />}
    </button>
  );
}

export function AccentPicker() {
  const { theme, presets, setAccent } = useTheme();
  const chosen = theme.accentOverride?.toLowerCase() ?? null;
  const own = presets[theme.preset]?.colors.accent ?? theme.colors.accent;
  const custom = chosen !== null && !ACCENT_SWATCHES.some((s) => s.value === chosen);

  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Accent color">
      {ACCENT_SWATCHES.map((s) => (
        <Swatch
          key={s.id}
          id={s.id}
          name={s.name}
          color={s.value}
          selected={chosen === s.value}
          onClick={() => setAccent(s.value)}
        />
      ))}
      <button
        type="button"
        onClick={() => setAccent(null)}
        aria-pressed={chosen === null}
        title="Use the theme's own accent"
        data-accent="default"
        className="wc-toggle h-6 px-2 flex items-center gap-1.5 text-[11px]"
      >
        <span aria-hidden="true" className="w-2.5 h-2.5 border border-current" style={{ backgroundColor: own }} />
        Theme
      </button>
      <label
        className="wc-card h-6 px-1.5 flex items-center gap-1.5 text-[11px] cursor-pointer"
        style={custom ? { borderColor: 'var(--theme-accent)' } : undefined}
      >
        <Pipette size={12} />
        <input
          type="color"
          aria-label="Custom accent color"
          value={theme.colors.accent}
          onChange={(e) => setAccent(e.target.value)}
          className="w-5 h-4 p-0 border-0 bg-transparent cursor-pointer"
        />
        <span className="font-mono tabular-nums">{theme.colors.accent}</span>
      </label>
    </div>
  );
}

export function RadiusPicker() {
  const { theme, updateTheme } = useTheme();
  return (
    <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Corners">
      {RADIUS_OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => updateTheme({ radius: o.value })}
          aria-pressed={theme.radius === o.value}
          data-radius={o.value}
          className="wc-toggle py-1 text-[11px]"
        >
          {o.name} {o.value}px
        </button>
      ))}
    </div>
  );
}
