import React, { useRef, useState } from "react";
import { useWindowField } from "../features/session/appState.js";
import { useTheme } from "../ThemeContext.jsx";
import { dispatch, actions, useKernel, select } from "../kernel/index.js";
import { useSettings } from "../hooks/useSettings.jsx";
import { resetExampleData } from "../features/apps/exampleData.js";
import { SessionSettings } from "../features/session/SessionSettings.jsx";
import { useTileWidget } from "../features/wm/tileWidget.js";
import { SECTIONS } from "./SettingsSections.jsx";
import { useDialogFocus } from "../hooks/useDialogFocus.js";
import { AccentPicker, PresetPicker, RadiusPicker } from "../components/ThemeControls.jsx";
import { Sun, Moon, RefreshCw, Download, Upload, Trash2, AlertTriangle } from "lucide-react";


/** Colour tokens exposed in Settings, in the order they are shown. */
const COLOR_TOKENS = [
  ['accentText', 'Accent Text'],
  ['background', 'Background'],
  ['surface', 'Surface'],
  ['surfaceAlt', 'Surface (alt)'],
  ['text', 'Text'],
  ['textMuted', 'Muted Text'],
  ['border', 'Borders'],
];

/** A labelled slider for the numeric shape tokens. */
function RangeSetting({ label, value, min, max, onChange, hint }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-xs text-slate-500 tabular-nums">{value}px</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full theme-range"
      />
      {hint && <div className="text-xs text-slate-500 mt-1">{hint}</div>}
    </div>
  );
}

function ColorPicker({ label, value, onChange }) {
  return (
    <div className="flex items-center justify-between py-2">
      <span className="text-sm">{label}</span>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-8 h-8 border border-slate-300 cursor-pointer"
        />
        <span className="text-xs text-slate-500 font-mono">{value}</span>
      </div>
    </div>
  );
}

function Switch({ label, checked, onChange }) {
  return (
    <label className="relative inline-flex items-center cursor-pointer">
      <input
        type="checkbox"
        aria-label={label}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="sr-only peer"
      />
      <div className="w-11 h-6 rounded-full bg-[var(--theme-control-active)] peer-checked:bg-[var(--theme-accent)] peer-focus-visible:outline-2 peer-focus-visible:outline-[var(--theme-focus-ring)] after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-[var(--theme-surface-elevated)] after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-full peer-checked:after:bg-[var(--theme-accent-text)]"></div>
    </label>
  );
}

/** Reset Confirmation Modal */
function ResetConfirm({ onCancel, onConfirm }) {
  const ref = useRef(null);
  // Cancel is first, so it is what takes focus: Enter must not reset anything.
  const onKeyDown = useDialogFocus(ref, { onClose: onCancel, name: 'the reset confirmation' });
  return (
    <div className="fixed inset-0 bg-[var(--theme-overlay)] flex items-center justify-center z-50">
      <div
        ref={ref}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="reset-title"
        aria-describedby="reset-detail"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        data-popup
        className="bg-[var(--theme-surface-elevated)] rounded-[var(--theme-radius)] border border-slate-300 p-6 max-w-md mx-4 shadow-xl"
      >
        <div className="flex items-start gap-3 mb-4">
          <AlertTriangle className="text-[var(--theme-danger)] flex-shrink-0" size={24} />
          <div>
            <h3 id="reset-title" className="text-lg font-semibold mb-2">Reset All Settings?</h3>
            <div id="reset-detail">
              <p className="text-sm text-slate-600">
                This will reset all settings to their default values, including:
              </p>
              <ul className="text-sm text-slate-600 mt-2 list-disc list-inside">
                <li>Theme and appearance</li>
                <li>Layout preferences</li>
                <li>System settings</li>
                <li>Notification preferences</li>
                <li>App configurations</li>
              </ul>
              <p className="text-sm text-[var(--theme-danger-ink)] font-medium mt-3">
                This action cannot be undone.
              </p>
            </div>
          </div>
        </div>
        <div className="flex gap-3 justify-end">
          <button onClick={onCancel} className="wc-toggle px-4 py-2">
            Cancel
          </button>
          <button onClick={onConfirm} data-variant="danger" className="wc-toggle px-4 py-2">
            Reset All Settings
          </button>
        </div>
      </div>
    </div>
  );
}

export function SettingsApp() {
  const { theme, shadowLevels, motionLevels, motionEffects, setTheme, updateTheme, setColor, toggleLightDark, resetTheme, isLight } = useTheme();
  const focusFollowsMouse = useKernel(select.focusFollowsMouse);
  const { settings, updateSetting, resetSettings, resetSection, exportSettings, importSettings } = useSettings();
  const sections = ["System", "Display", "Network", "Sound", "Personalization", "Apps", "Privacy", "Data & Storage"];
  const [activeSection, setActiveSection] = useWindowField("section", "Personalization", (v) => sections.includes(v));
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  /** What the last data action did, said in place rather than in an alert. */
  const [status, setStatus] = useState('');
  const [themeNote, setThemeNote] = useState('');
  useTileWidget({ section: activeSection, theme: theme.name, mode: theme.mode, accent: theme.colors.accent });

  const handleExportSettings = () => {
    const json = exportSettings();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `metro-os-settings-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportSettings = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json';
    input.onchange = (e) => {
      const file = e.target.files[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = (event) => {
          const success = importSettings(event.target.result);
          setStatus(success ? 'Settings imported.' : 'That file is not a settings export.');
        };
        reader.readAsText(file);
      }
    };
    input.click();
  };

  const handleResetAllSettings = () => {
    setShowResetConfirm(true);
  };

  const confirmReset = () => {
    resetSettings();
    setShowResetConfirm(false);
    setStatus('All settings have been reset to defaults.');
  };

  const renderContent = () => {
    switch (activeSection) {
      case "Personalization":
        return (
          <div className="space-y-6">
            <h2 className="text-xl font-semibold">Theme Customization</h2>

            <div className="space-y-4">
              <div>
                <h3 className="text-lg font-medium mb-3">Light / Dark Mode</h3>
                <div className="flex items-center gap-3 flex-wrap">
                  <button
                    onClick={toggleLightDark}
                    className="wc-toggle flex items-center gap-2 px-4 py-2"
                  >
                    {isLight ? <Moon size={18} /> : <Sun size={18} />}
                    <span>{isLight ? 'Switch to Dark' : 'Switch to Light'}</span>
                  </button>
                  <button
                    onClick={() => { resetTheme(); setThemeNote('Default theme restored.'); }}
                    className="wc-toggle flex items-center gap-2 px-4 py-2"
                    title="Reset to the default dark theme"
                  >
                    <RefreshCw size={18} />
                    <span>Reset Theme</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full" style={{ backgroundColor: theme.colors.accent }}></div>
                    <span className="text-sm text-slate-600">{theme.name}</span>
                  </div>
                  <span role="status" className="text-xs text-slate-500">{themeNote}</span>
                </div>
              </div>

              <div>
                <h3 className="text-lg font-medium mb-3">Theme Presets</h3>
                <PresetPicker detailed />
              </div>

              <div>
                <h3 className="text-lg font-medium mb-1">Accent Color</h3>
                <p className="text-xs text-slate-500 mb-3">Kept when you switch themes. Label text adjusts for contrast.</p>
                <AccentPicker />
              </div>

              <div>
                <h3 className="text-lg font-medium mb-3">Colors</h3>
                <div className="space-y-3">
                  {COLOR_TOKENS.map(([key, label]) => (
                    <ColorPicker
                      key={key}
                      label={label}
                      value={theme.colors[key]}
                      onChange={(value) => setColor(key, value)}
                    />
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-lg font-medium mb-3">Shape &amp; Depth</h3>
                <div className="space-y-4">
                  <RadiusPicker />
                  <RangeSetting
                    label="Corner radius"
                    value={theme.radius}
                    min={0}
                    max={24}
                    onChange={(v) => updateTheme({ radius: v })}
                  />
                  <RangeSetting
                    label="Border width"
                    value={theme.borderWidth}
                    min={0}
                    max={6}
                    hint="A focused window thickens its border only above 1px"
                    onChange={(v) => updateTheme({ borderWidth: v })}
                  />
                  <RangeSetting
                    label="Tile gap"
                    value={theme.tileGap}
                    min={0}
                    max={24}
                    onChange={(v) => updateTheme({ tileGap: v })}
                  />
                  <RangeSetting
                    label="Window gap"
                    value={theme.windowGap}
                    min={0}
                    max={32}
                    hint="Space between tiled windows"
                    onChange={(v) => updateTheme({ windowGap: v })}
                  />
                  <div>
                    <div className="text-sm font-medium mb-2">Shadow</div>
                    <div className="flex gap-2 flex-wrap">
                      {shadowLevels.map((level) => (
                        <button
                          key={level}
                          onClick={() => updateTheme({ shadow: level })}
                          className="px-3 py-1.5 text-sm border rounded capitalize transition-colors"
                          style={{
                            borderColor: theme.shadow === level ? 'var(--theme-accent)' : 'var(--theme-border)',
                            backgroundColor: theme.shadow === level ? 'var(--theme-accent)' : 'transparent',
                            color: theme.shadow === level ? 'var(--theme-accent-text)' : 'var(--theme-text)',
                          }}
                        >
                          {level}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <h3 className="text-lg font-medium mb-3">Motion</h3>
                <p className="text-xs text-slate-500 mb-3">
                  Your system&rsquo;s reduce-motion setting is a floor: if it is on, Full behaves as Reduced.
                </p>
                <div className="space-y-4">
                  <div>
                    <div className="text-sm font-medium mb-2">Level</div>
                    <div className="flex gap-2 flex-wrap">
                      {motionLevels.map((level) => (
                        <button
                          key={level}
                          data-motion-level={level}
                          onClick={() => updateTheme({ motion: { ...theme.motion, level } })}
                          className="px-3 py-1.5 text-sm border rounded capitalize transition-colors"
                          style={{
                            borderColor: theme.motion.level === level ? 'var(--theme-accent)' : 'var(--theme-border)',
                            backgroundColor: theme.motion.level === level ? 'var(--theme-accent)' : 'transparent',
                            color: theme.motion.level === level ? 'var(--theme-accent-text)' : 'var(--theme-text)',
                          }}
                        >
                          {level}
                        </button>
                      ))}
                    </div>
                    <div className="text-xs text-slate-500 mt-2">
                      {theme.motion.level === 'full' && 'Everything animates, including tile tilt and gloss.'}
                      {theme.motion.level === 'reduced' && 'Movement and fades only. No tilt, gloss or flourish.'}
                      {theme.motion.level === 'none' && 'Nothing animates. Every change is instant.'}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-sm font-medium">Speed</span>
                      <span className="text-xs text-slate-500 tabular-nums">
                        {theme.motion.speed.toFixed(2)}&times;
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={3}
                      step={0.25}
                      value={theme.motion.speed}
                      aria-label="Animation speed"
                      disabled={theme.motion.level === 'none'}
                      onChange={(e) => updateTheme({ motion: { ...theme.motion, speed: Number(e.target.value) } })}
                      className="w-full theme-range"
                    />
                    <div className="text-xs text-slate-500 mt-1">
                      Lower is quicker. 1&times; is the default pace.
                    </div>
                  </div>

                  <div>
                    <div className="text-sm font-medium mb-2">Individual effects</div>
                    <div className="space-y-2">
                      {Object.entries(motionEffects).map(([key, label]) => (
                        <label key={key} className="flex items-center gap-3 cursor-pointer">
                          <input
                            type="checkbox"
                            data-motion-effect={key}
                            checked={theme.motion.effects[key] !== false}
                            disabled={theme.motion.level === 'none'}
                            onChange={(e) => updateTheme({
                              motion: {
                                ...theme.motion,
                                effects: { ...theme.motion.effects, [key]: e.target.checked },
                              },
                            })}
                          />
                          <span className="text-sm">{label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <h3 className="text-lg font-medium mb-3">Behaviour</h3>
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={focusFollowsMouse}
                    onChange={(e) => dispatch(actions.setPref('focusFollowsMouse', e.target.checked))}
                  />
                  <span className="text-sm">Focus follows mouse</span>
                </label>
              </div>
            </div>
          </div>
        );

      case "System":
        return (
          <div className="space-y-6">
            <h2 className="text-xl font-semibold">System Settings</h2>
            
            <div className="space-y-4">
              <div>
                <h3 className="text-lg font-medium mb-3">Quick Settings</h3>
                <div className="space-y-3">
                  <div className="flex items-center justify-between py-2">
                    <span>Wi-Fi</span>
                    <Switch label="Wi-Fi" checked={settings.system.wifi} onChange={(v) => updateSetting('system.wifi', v)} />
                  </div>
                  
                  <div className="flex items-center justify-between py-2">
                    <span>Bluetooth</span>
                    <Switch label="Bluetooth" checked={settings.system.bluetooth} onChange={(v) => updateSetting('system.bluetooth', v)} />
                  </div>
                  
                  <div className="py-2">
                    <div className="flex justify-between mb-2">
                      <span>Volume</span>
                      <span className="text-sm text-slate-500">{settings.system.volume}%</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={settings.system.volume}
                      aria-label="Volume"
                      onChange={(e) => updateSetting('system.volume', parseInt(e.target.value))}
                      className="w-full theme-range cursor-ew-resize"
                    />
                  </div>
                  
                  <div className="py-2">
                    <div className="flex justify-between mb-2">
                      <span>Brightness</span>
                      <span className="text-sm text-slate-500">{settings.system.brightness}%</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={settings.system.brightness}
                      aria-label="Brightness"
                      onChange={(e) => updateSetting('system.brightness', parseInt(e.target.value))}
                      className="w-full theme-range cursor-ew-resize"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      
      case "Display":
        return (
          <div className="space-y-6">
            <h2 className="text-xl font-semibold">Display Settings</h2>
            
            <div className="space-y-4">
              <div>
                <h3 className="text-lg font-medium mb-3">Layout</h3>
                <div className="space-y-3">
                  <div className="flex items-center justify-between py-2">
                    <span>Show Labels<span className="block text-xs text-slate-500">Window names on the taskbar</span></span>
                    <Switch label="Show Labels" checked={settings.layout.showLabels} onChange={(v) => updateSetting('layout.showLabels', v)} />
                  </div>
                  
                  <div className="flex items-center justify-between py-2">
                    <span>Compact Mode<span className="block text-xs text-slate-500">Tighter rows and headers in apps</span></span>
                    <Switch label="Compact Mode" checked={settings.layout.compactMode} onChange={(v) => updateSetting('layout.compactMode', v)} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      
      case "Data & Storage":
        return (
          <div className="space-y-6">
            <h2 className="text-xl font-semibold">Data & Storage</h2>
            
            <div className="space-y-4">
              <div>
                <h3 className="text-lg font-medium mb-3">Settings Management</h3>
                <div className="space-y-3">
                  <button
                    onClick={handleExportSettings}
                    data-variant="accent"
                    className="wc-toggle flex items-center gap-2 px-4 py-2"
                  >
                    <Download size={18} />
                    Export Settings
                  </button>
                  
                  <button
                    onClick={handleImportSettings}
                    className="wc-toggle flex items-center gap-2 px-4 py-2"
                  >
                    <Upload size={18} />
                    Import Settings
                  </button>
                </div>
              </div>
              
              <div className="pt-4 border-t border-slate-200">
                <h3 className="text-lg font-medium mb-1">Example data</h3>
                <p className="text-sm text-slate-600 mb-3">
                  Mail, notes, tasks, files and the rest remember what you change. This puts the originals back.
                </p>
                <button
                  onClick={() => { resetExampleData(); setStatus('Example data is back to its originals.'); }}
                  className="wc-toggle flex items-center gap-2 px-4 py-2"
                >
                  <RefreshCw size={18} />
                  Reset Example Data
                </button>
                {status && <p role="status" className="text-sm mt-2">{status}</p>}
              </div>

              <SessionSettings />

              <div className="pt-4 border-t border-slate-200">
                <h3 className="text-lg font-medium mb-3 text-[var(--theme-danger-ink)]">Danger Zone</h3>
                <p className="text-sm text-slate-600 mb-3">
                  Reset all settings to their default values. This action cannot be undone.
                </p>
                <button
                  onClick={handleResetAllSettings}
                  data-variant="danger"
                  className="wc-toggle flex items-center gap-2 px-4 py-2"
                >
                  <Trash2 size={18} />
                  Reset All Settings
                </button>
                
                <div className="mt-3 p-3 bg-[var(--theme-accent-soft)] border border-[var(--theme-accent)] rounded-[var(--theme-radius-sm)] text-sm">
                  <div className="flex items-start gap-2">
                    <AlertTriangle size={16} className="text-[var(--theme-accent)] mt-0.5" />
                    <div>
                      <strong>Keyboard shortcut:</strong> Press <kbd className="px-2 py-1 bg-[var(--theme-surface)] border border-slate-300 rounded text-xs">Ctrl+Shift+Alt+R</kbd> for emergency reset
                    </div>
                  </div>
                </div>
              </div>
              
              <div className="pt-4 border-t border-slate-200">
                <h3 className="text-lg font-medium mb-3">Current Settings</h3>
                <pre className="p-4 bg-slate-100 rounded text-xs overflow-auto max-h-64">
                  {JSON.stringify(settings, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        );
      
      default: {
        const Section = SECTIONS[activeSection];
        return <Section settings={settings} updateSetting={updateSetting} Switch={Switch} />;
      }
    }
  };

  return (
    <div className="h-full grid grid-cols-12">
      <div className="col-span-4 border-r border-slate-300 p-4 space-y-1">
        {sections.map(s => (
          <button
            type="button"
            key={s}
            onClick={() => setActiveSection(s)}
            aria-current={activeSection === s || undefined}
            className={`w-full text-left px-3 py-2 cursor-pointer flex items-center justify-between rounded ${
              activeSection === s ? 'bg-[var(--theme-accent-soft)] shadow-[inset_2px_0_0_var(--theme-accent)]' : 'hover:bg-[var(--theme-control-hover)]'
            }`}
          >
            <span>{s}</span>
            <span aria-hidden="true" className="text-slate-400">›</span>
          </button>
        ))}
      </div>
      <div className="col-span-8 p-6 overflow-auto">
        {renderContent()}
      </div>
      
      {showResetConfirm && (
        <ResetConfirm onCancel={() => setShowResetConfirm(false)} onConfirm={confirmReset} />
      )}
    </div>
  );
}