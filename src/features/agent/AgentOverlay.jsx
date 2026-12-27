import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Bot, Check, CornerDownLeft, Plus, Trash2, X } from 'lucide-react';
import { WindowControlButton, WindowHeaderBar } from '../../components/WindowControls.jsx';
import { useInertWhenClosed } from '../../hooks/useInertWhenClosed.js';
import { useMotion } from '../../hooks/useMotion.js';
import { store, useKernel, select } from '../../kernel/index.js';
import keymap, { SCOPES } from '../../services/keymap.js';
import { TB } from '../../utils/constants.js';
import { focusablesIn, wrapTab } from '../../utils/focus.js';
import { ADAPTERS, describeWindow, getAdapter } from './adapters.js';
import {
  clearConversation, closeAgentOverlay, getAgentOverlay, sendPrompt, setAde,
  takeReturnFocus, toggleContext, useAgentOverlay,
} from './overlayStore.js';

/**
 * The summoned agent: an overlay over whatever is on screen.
 *
 * It is not a window. Nothing tiles around it and nothing moves when it opens;
 * Esc or the taskbar button puts it away and the keyboard goes back.
 */

const SUGGESTIONS = ['describe these', 'what is open?', 'workspaces'];
const muted = { color: 'var(--theme-text-muted)' };

/** Put the keyboard back where it was, or on the window that has since taken over. */
function restoreFocus(saved, overlay) {
  if (!saved) return;
  const { activeId } = store.getState();
  const windowEl = [...document.querySelectorAll('[data-window-id]')]
    .find((el) => el.dataset.windowId === activeId);
  const inWindow = windowEl && (focusablesIn(windowEl)[0] || windowEl);

  // A request made here may have opened or focused another window.
  const moved = activeId !== saved.activeId && inWindow;
  const target = moved || (saved.element === document.body ? null : saved.element);

  if (target?.isConnected) target.focus({ preventScroll: true });
  if (target && document.activeElement !== target) inWindow?.focus({ preventScroll: true });
  if (overlay?.contains(document.activeElement)) document.activeElement.blur();
}

export function AgentOverlay() {
  const { open, ade, contextIds, messages, busy } = useAgentOverlay();
  const windows = useKernel(select.allWindows);
  const activeId = useKernel(select.activeWindowId);
  const motionSettings = useMotion();
  const [input, setInput] = useState('');
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const scrollRef = useRef(null);

  useInertWhenClosed(rootRef, open);

  const focusInput = () => inputRef.current?.focus({ preventScroll: true });

  useEffect(() => {
    if (!open) return undefined;
    const overlay = rootRef.current;
    const offScope = keymap.pushScope(SCOPES.MODAL);
    const offBind = keymap.bind('escape', () => closeAgentOverlay(), {
      scope: SCOPES.MODAL,
      description: 'Close the agent overlay',
      owner: 'agent-overlay',
    });
    focusInput();

    // A window takes the keyboard when it gains focus, say because a request
    // here opened it. It is behind the overlay, so take the keyboard back.
    const reclaim = (e) => {
      if (getAgentOverlay().open && e.target.closest?.('[data-window], [data-launcher]')) focusInput();
    };
    document.addEventListener('focusin', reclaim);

    return () => {
      document.removeEventListener('focusin', reclaim);
      offBind();
      offScope();
      restoreFocus(takeReturnFocus(), overlay);
    };
  }, [open]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [open, messages, busy]);

  const adapter = getAdapter(ade);
  const picked = windows.filter((w) => contextIds.includes(w.id)).length;

  const submit = (text) => {
    if (!text.trim() || busy) return;
    setInput('');
    focusInput();
    sendPrompt(text);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="agent-backdrop"
          data-agent-backdrop
          className="fixed inset-0 z-[1760]"
          style={{ top: TB, backgroundColor: 'var(--theme-overlay)' }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, pointerEvents: 'none' }}
          transition={motionSettings.tween('fast')}
          onClick={() => closeAgentOverlay()}
        />
      )}
      {open && (
        <motion.div
          key="agent-panel"
          ref={rootRef}
          role="dialog"
          aria-modal="true"
          aria-label="Agent overlay"
          data-agent-overlay
          tabIndex={-1}
          onKeyDown={(e) => {
            if (wrapTab(rootRef.current, e)) e.preventDefault();
            // The modal scope outranks desktop bindings but does not mute them.
            // Keep window chords from reaching the windows behind the overlay;
            // text editing keys still work, since nothing is prevented.
            if (e.ctrlKey || e.altKey || e.metaKey) e.stopPropagation();
          }}
          className="fixed left-0 right-0 mx-auto z-[1770] flex flex-col overflow-hidden border"
          style={{
            top: TB + 12,
            width: 'min(680px, calc(100vw - 16px))',
            height: `min(600px, calc(100vh - ${TB + 24}px))`,
            backgroundColor: 'var(--theme-surface-elevated)',
            borderColor: 'var(--theme-accent)',
            color: 'var(--theme-text)',
            borderRadius: 'var(--theme-radius)',
            boxShadow: 'var(--theme-shadow)',
          }}
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8, pointerEvents: 'none' }}
          transition={motionSettings.spring('fast')}
        >
          <WindowHeaderBar
            icon={<Bot size={15} />}
            title="Agent"
            actions={(
              <>
                <WindowControlButton
                  label="Clear conversation"
                  disabled={messages.length === 0}
                  onClick={() => { clearConversation(); focusInput(); }}
                >
                  <Trash2 size={14} />
                </WindowControlButton>
                <WindowControlButton label="Close agent overlay" onClick={() => closeAgentOverlay()}>
                  <X size={14} />
                </WindowControlButton>
              </>
            )}
          >
            <div role="group" aria-label="Agent to use" className="flex gap-1">
              {ADAPTERS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  data-ade={a.id}
                  aria-pressed={a.id === ade}
                  onClick={() => setAde(a.id)}
                  className="wc-toggle px-2 py-0.5 text-[11px]"
                >
                  {a.label}
                </button>
              ))}
            </div>
          </WindowHeaderBar>

          {!adapter.connected && (
            <p
              data-agent-notice
              role="status"
              className="m-0 px-3 py-1.5 text-[11px] border-b shrink-0"
              style={{ backgroundColor: 'var(--theme-accent-soft)', borderColor: 'var(--theme-border)' }}
            >
              <strong>{adapter.label} is not connected yet.</strong>{' '}
              Replies come from this desktop’s built-in local agent, not from {adapter.label}.
            </p>
          )}

          <section
            aria-label="Windows in context"
            className="shrink-0 border-b px-2 py-2"
            style={{ borderColor: 'var(--theme-border)' }}
          >
            <h3 className="px-1 mb-1 text-[10px] font-semibold uppercase tracking-wider" style={muted}>
              Context · {picked} of {windows.length} window{windows.length === 1 ? '' : 's'}
            </h3>
            {windows.length === 0 ? (
              <div className="px-1 text-[12px]" style={muted}>Nothing is open.</div>
            ) : (
              <div className="max-h-[132px] overflow-y-auto space-y-1">
                {windows.map((w) => {
                  const info = describeWindow(w, activeId);
                  const on = contextIds.includes(w.id);
                  return (
                    <button
                      key={w.id}
                      type="button"
                      data-context-window={w.id}
                      aria-pressed={on}
                      title={on ? 'Remove from context' : 'Add to context'}
                      onClick={() => toggleContext(w.id)}
                      className="wc-card w-full flex items-center gap-2 px-2 py-1 text-left text-[12px]"
                    >
                      {on
                        ? <Check size={13} className="shrink-0" style={{ color: 'var(--theme-accent)' }} />
                        : <Plus size={13} className="shrink-0" style={muted} />}
                      <span className="truncate font-medium">{info.title}</span>
                      <span className="ml-auto shrink-0 text-[11px]" style={muted}>
                        {info.app} · workspace {info.workspace} · {info.state}
                        {info.focused ? ' · focused' : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <div ref={scrollRef} role="log" aria-label="Conversation" className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
            {messages.length === 0 && (
              <div className="flex flex-wrap gap-1.5">
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" onClick={() => submit(s)} className="wc-toggle px-2 py-1 text-[11px]">
                    {s}
                  </button>
                ))}
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} data-from={m.from} className="flex gap-2">
                <span
                  className="text-[10px] font-mono shrink-0 pt-0.5 w-12 text-right"
                  style={{ color: m.from === 'you' ? 'var(--theme-accent-ink)' : 'var(--theme-text-muted)' }}
                >
                  {m.from}
                </span>
                <div className="flex-1 min-w-0">
                  <pre className="text-[12px] whitespace-pre-wrap break-words font-sans m-0 leading-relaxed">{m.text}</pre>
                  {m.context && (
                    <div className="text-[10px] truncate" style={muted}>
                      with {m.context.length ? m.context.map((w) => w.title).join(', ') : 'no windows'}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {busy && <div className="pl-14 text-[12px]" style={muted}>working…</div>}
          </div>

          <form
            onSubmit={(e) => { e.preventDefault(); submit(input); }}
            className="flex items-center gap-2 px-3 py-2 border-t shrink-0"
            style={{ borderColor: 'var(--theme-border)' }}
          >
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about the windows in context"
              aria-label="Agent overlay input"
              className="flex-1 bg-transparent outline-none text-[13px]"
              style={{ color: 'var(--theme-text)' }}
              spellCheck={false}
              autoComplete="off"
            />
            <WindowControlButton label="Send" type="submit" size="sm" disabled={!input.trim() || busy}>
              <CornerDownLeft size={13} />
            </WindowControlButton>
          </form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default AgentOverlay;
