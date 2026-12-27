import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Terminal as TerminalIcon, X, CornerDownLeft } from 'lucide-react';
import { useMotion } from '../../hooks/useMotion.js';
import { useWindowKeys } from '../../hooks/useWindowKeys.js';
import eventBus from '../../utils/eventBus.js';
import { APP_CONSOLE_OPEN, APP_CONSOLE_ASK } from '../agent/desktopAgent.js';
import { useDrawerResize } from './useDrawerResize.js';

/**
 * The in-app console.
 *
 * Every app gets one, opened with `~`. It is a chat transcript rather than a
 * shell: you type a request in plain words or a slash command, and the app
 * answers. Apps supply a handler that knows their own data; anything the
 * handler does not recognise falls through to a shared set of commands.
 *
 * The point is not to emulate a terminal. It is to give every app one text
 * surface that can explain itself and act on what it is showing.
 */

let idCounter = 0;
const nextId = () => `msg-${++idCounter}`;

/** Commands every app answers, so the console is never empty-handed. */
function baseCommands({ appTitle, suggestions }) {
  return {
    help: () => ({
      text:
        `${appTitle} console. Type a request in plain words, or use a command:\n` +
        `  /help      this list\n` +
        `  /clear     clear the transcript\n` +
        `  /about     what this app is for\n` +
        (suggestions?.length ? `\nTry: ${suggestions.map((s) => `"${s}"`).join(', ')}` : ''),
    }),
    about: () => ({
      text:
        `${appTitle} is one of the demo apps in this desktop. It runs entirely in ` +
        `the browser with no backend, so everything here is local sample data ` +
        `meant to show the app's shape rather than real records.`,
    }),
  };
}

export function AppConsole({
  frameRef,
  appId,
  appTitle,
  intro,
  suggestions = [],
  handler,
}) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState([]);
  const inputRef = useRef(null);
  // Lets the event subscription call the latest submit without re-subscribing.
  const submitRef = useRef(null);
  const scrollRef = useRef(null);
  const motionSettings = useMotion();
  const resize = useDrawerResize(`consoleHeight:${appId}`, open);
  const hintRef = useRef(null);

  /*
   * On close the keyboard goes back where it came from, and the drawer stops
   * being part of the page while it slides away. Declared ahead of the effect
   * that takes focus, so the opener is still the focused element here.
   */
  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    // This window's own: another window of the app has a console of its own.
    const panel = () => frameRef.current?.querySelector('[data-app-console]');
    panel()?.removeAttribute('inert');
    return () => {
      const el = panel();
      const at = document.activeElement;
      const here = !at || at === document.body || el?.contains(at);
      el?.setAttribute('inert', '');
      if (!here) return;
      // The resting button that opened it is a new element by now.
      const back = opener?.isConnected && opener !== document.body ? opener : hintRef.current;
      back?.focus({ preventScroll: true });
    };
  }, [open, frameRef]);

  /*
   * `~` opens the console, from anywhere in its own window. It stands down
   * while the caret is in a field — otherwise a tilde could never be typed.
   */
  useWindowKeys(frameRef, (e) => {
    if (e.key === '~') setOpen(true);
    else if (e.key === 'Escape' && open) setOpen(false);
    else return;
    e.preventDefault();
  });

  // Escape from the console's own field, which the above leaves alone.
  // `open` is read through a ref so the listener is attached once and never
  // sees a stale value — re-attaching on every toggle was dropping Escape.
  const openRef = useRef(false);
  useEffect(() => { openRef.current = open; }, [open]);

  useEffect(() => {
    const frame = frameRef.current;
    const onKeyDown = (e) => {
      if (e.key !== 'Escape' || !openRef.current) return;
      // Stop here so the desktop keymap does not also act on this Escape.
      e.stopPropagation();
      setOpen(false);
    };
    frame.addEventListener('keydown', onKeyDown);
    return () => frame.removeEventListener('keydown', onKeyDown);
  }, [frameRef]);

  /*
   * The desktop can open this console, or hand it a question, without the app
   * knowing who asked — $mod+` opens the focused app's agent, and the global
   * agent forwards "ask <app> ..." here.
   */
  useEffect(() => {
    const offOpen = eventBus.subscribe(APP_CONSOLE_OPEN, (data) => {
      if (data?.appId === appId) setOpen(true);
    });
    const offAsk = eventBus.subscribe(APP_CONSOLE_ASK, (data) => {
      if (data?.appId !== appId || !data.text) return;
      setOpen(true);
      // Let the panel mount before the question lands in the transcript.
      setTimeout(() => submitRef.current?.(data.text), 60);
    });
    return () => { offOpen(); offAsk(); };
  }, [appId]);

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
      if (messages.length === 0) {
        setMessages([{
          id: nextId(),
          from: 'app',
          text: intro || `${appTitle} console. Ask a question, or type /help.`,
        }]);
      }
    }
  }, [open, intro, appTitle, messages.length]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  const say = useCallback((from, text) => {
    setMessages((prev) => [...prev, { id: nextId(), from, text }]);
  }, []);

  const submit = useCallback(async (raw) => {
    const value = raw.trim();
    if (!value || busy) return;

    say('user', value);
    setInput('');
    // A suggestion or the send button is about to disappear or be disabled.
    inputRef.current?.focus({ preventScroll: true });

    const commands = baseCommands({ appTitle, suggestions });

    if (value === '/clear') {
      setMessages([]);
      return;
    }
    if (value.startsWith('/')) {
      const name = value.slice(1).split(/\s+/)[0];
      if (commands[name]) {
        say('app', commands[name]().text);
        return;
      }
    }

    setBusy(true);
    try {
      // The app's own handler gets first refusal.
      const reply = handler ? await handler(value, { appId }) : null;
      if (reply) {
        say('app', typeof reply === 'string' ? reply : reply.text);
      } else if (value.startsWith('/')) {
        say('app', `Unknown command "${value.split(/\s+/)[0]}". Type /help for what this app understands.`);
      } else {
        say('app', commands.help().text);
      }
    } catch (err) {
      say('app', `That failed: ${err?.message || 'unknown error'}`);
    } finally {
      setBusy(false);
    }
  }, [busy, say, handler, appId, appTitle, suggestions]);

  useEffect(() => { submitRef.current = submit; }, [submit]);

  return (
    <>
      {/* Resting hint, so the console is discoverable rather than a secret. */}
      {!open && (
        <button
          ref={hintRef}
          onClick={() => setOpen(true)}
          className="shrink-0 flex items-center gap-1.5 px-3 py-1 text-[10px] border-t w-full text-left transition-colors"
          style={{
            borderColor: 'var(--theme-border)',
            backgroundColor: 'var(--theme-surface-alt)',
            color: 'var(--theme-text-muted)',
            transitionDuration: 'var(--motion-fast)',
          }}
          title="Open the app console"
        >
          <TerminalIcon size={11} />
          <span>
            Press <kbd className="font-mono font-semibold">~</kbd> to ask {appTitle} something
          </span>
        </button>
      )}

      <AnimatePresence>
        {open && (
          <motion.div
            key="console"
            ref={resize.ref}
            data-app-console={appId}
            className="shrink-0 flex flex-col border-t overflow-hidden"
            style={{ borderColor: 'var(--theme-accent)', backgroundColor: 'var(--theme-surface-alt)' }}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: resize.height, opacity: 1 }}
            exit={{ height: 0, opacity: 0, transition: motionSettings.tween('fast') }}
            // A drag has to track the pointer, not chase it.
            transition={resize.dragging ? { duration: 0 } : motionSettings.tween('fast')}
          >
            <div
              {...resize.handleProps}
              className="group flex h-[9px] shrink-0 cursor-ns-resize touch-none select-none items-center justify-center"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none h-[3px] w-10 bg-[var(--theme-text-muted)] opacity-60 group-hover:bg-[var(--theme-accent)] group-hover:opacity-100 group-data-[dragging=true]:bg-[var(--theme-accent)] group-data-[dragging=true]:opacity-100"
                style={{ borderRadius: 'var(--theme-radius-sm)' }}
              />
            </div>

            <div
              className="flex items-center gap-2 px-3 pb-1.5 border-b shrink-0"
              style={{ borderColor: 'var(--theme-border)' }}
            >
              <TerminalIcon size={12} style={{ color: 'var(--theme-accent)' }} />
              <span className="text-[11px] font-semibold">{appTitle} console</span>
              <span className="text-[10px] ml-auto" style={{ color: 'var(--theme-text-muted)' }}>
                Esc to close
              </span>
              <button onClick={() => setOpen(false)} aria-label="Close console" className="p-0.5">
                <X size={12} />
              </button>
            </div>

            <div ref={scrollRef} role="log" aria-label={`${appTitle} console transcript`} tabIndex={0} className="flex-1 min-h-0 overflow-y-auto px-3 py-2 space-y-2">
              {messages.map((m) => (
                <div key={m.id} className="flex gap-2">
                  <span
                    className="text-[10px] font-mono shrink-0 pt-0.5 w-10 text-right"
                    style={{ color: m.from === 'user' ? 'var(--theme-accent-ink)' : 'var(--theme-text-muted)' }}
                  >
                    {m.from === 'user' ? 'you' : 'app'}
                  </span>
                  <pre
                    className="text-[12px] whitespace-pre-wrap break-words font-sans m-0 leading-relaxed"
                    style={{ color: 'var(--theme-text)' }}
                  >
                    {m.text}
                  </pre>
                </div>
              ))}
              {busy && (
                <div className="flex gap-2">
                  <span className="text-[10px] font-mono w-10 text-right" style={{ color: 'var(--theme-text-muted)' }}>app</span>
                  <span className="text-[12px]" style={{ color: 'var(--theme-text-muted)' }}>thinking…</span>
                </div>
              )}
            </div>

            {suggestions.length > 0 && messages.length <= 1 && (
              <div className="px-3 pb-2 flex gap-1.5 flex-wrap min-h-0 overflow-y-auto">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    onClick={() => submit(s)}
                    className="px-2 py-1 text-[11px] border"
                    style={{
                      borderColor: 'var(--theme-border)',
                      color: 'var(--theme-text-muted)',
                      borderRadius: 'var(--theme-radius-sm)',
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => { e.preventDefault(); submit(input); }}
              className="flex items-center gap-2 px-3 py-2 border-t shrink-0"
              style={{ borderColor: 'var(--theme-border)' }}
            >
              <span className="font-mono text-[12px]" style={{ color: 'var(--theme-accent)' }}>&gt;</span>
              <input
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={`Ask ${appTitle} something, or /help`}
                aria-label={`Ask ${appTitle} something`}
                className="flex-1 bg-transparent outline-none text-[12px]"
                style={{ color: 'var(--theme-text)' }}
                spellCheck={false}
                autoComplete="off"
              />
              <button type="submit" aria-label="Send" disabled={!input.trim() || busy} className="disabled:opacity-40">
                <CornerDownLeft size={13} />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

export default AppConsole;
