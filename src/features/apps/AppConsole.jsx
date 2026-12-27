import React, { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Terminal as TerminalIcon, X, CornerDownLeft } from 'lucide-react';
import { useMotion } from '../../hooks/useMotion.js';
import { useWindowKeys } from '../../hooks/useWindowKeys.js';
import { WindowControlButton } from '../../components/WindowControls.jsx';
import eventBus from '../../utils/eventBus.js';
import { APP_CONSOLE_OPEN, APP_CONSOLE_ASK } from '../agent/desktopAgent.js';
import { useDrawerResize } from './useDrawerResize.js';
import { ConsoleDockToggle } from './ConsoleDockToggle.jsx';
import { ConsoleTabStrip } from './ConsoleTabStrip.jsx';
import { useConsoleTabs, remember, recall } from './useConsoleTabs.js';
import { useWindowField } from '../session/appState.js';
import { uid } from '../../utils/constants.js';
import { store } from '../../kernel/index.js';
import { Miniature } from '../../components/miniature.js';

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
 *
 * Like a terminal it has tabs (useConsoleTabs), each a conversation of its own.
 *
 * It docks below the app or beside it, so it takes the app as its children and
 * lays the two out together.
 */

// Unique across reloads too: a restored transcript keeps its ids.
const nextId = () => `msg-${uid()}`;

/** Commands every app answers, so the console is never empty-handed. */
function baseCommands({ appTitle, suggestions }) {
  return {
    help: () => ({
      text:
        `${appTitle} console. Type a request in plain words, or use a command:\n` +
        `  /help      this list\n` +
        `  /clear     clear the transcript\n` +
        `  /about     what this app is for\n` +
        `\nUp and Down bring back what you asked in this tab.\n` +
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
  children,
}) {
  const [open, setOpen] = useWindowField('console.open', false);
  const {
    tabs, active, update: updateTab, select: selectTab, add: newTab, close: dropTab,
  } = useConsoleTabs();
  const { input, busy } = active;
  // Which side the transcript slides in from after a change of tab.
  const [turn, setTurn] = useState(null);
  // Where each tab's transcript was left, unless that was the end.
  const leftAt = useRef(new Map());
  const tabUid = useId();
  const tabId = (id) => `${tabUid}-tab-${id}`;
  const panelId = `${tabUid}-panel`;
  const inputRef = useRef(null);
  // Lets the event subscription call the latest submit without re-subscribing.
  const submitRef = useRef(null);
  const scrollRef = useRef(null);
  const motionSettings = useMotion();
  const resize = useDrawerResize(appId, open);
  const { side } = resize;
  const hintRef = useRef(null);
  // The drawer slides open and shut, but changes sides at once.
  const drawnSide = useRef(side);
  const changedSides = drawnSide.current !== side;
  useEffect(() => { drawnSide.current = side; });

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
  const pictured = useContext(Miniature);
  useEffect(() => {
    if (pictured) return undefined;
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
  }, [appId, setOpen, pictured]);

  // Opening takes the keyboard; a window that comes back with it open does not.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (!open) setTurn(null);
    else if (!wasOpen.current) inputRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  // Every tab opens on the app's introduction.
  const messages = [
    { id: 'intro', from: 'app', text: intro || `${appTitle} console. Ask a question, or type /help.` },
    ...active.messages,
  ];

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = leftAt.current.get(active.id) ?? el.scrollHeight;
  }, [open, active.id, active.messages, active.busy]);

  // Changing sides or size can move the reader's place, or the end; keep it.
  useEffect(() => {
    const el = scrollRef.current;
    if (!open || !el) return undefined;
    const observer = new ResizeObserver(() => {
      el.scrollTop = leftAt.current.get(active.id) ?? el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [open, active.id]);

  const submit = async (raw) => {
    const value = raw.trim();
    if (!value || active.busy) return;
    // The reply goes to the tab that asked, whichever is showing by then.
    const { id } = active;
    const say = (from, text) => {
      const message = { id: nextId(), from, text };
      leftAt.current.delete(id);
      updateTab(id, (tab) => ({ messages: [...tab.messages, message] }));
    };

    say('user', value);
    updateTab(id, (tab) => ({
      ...remember(tab, value),
      title: tab.title ?? value,
      // A suggestion, or a question sent from elsewhere, leaves the draft be.
      input: tab.input.trim() === value ? '' : tab.input,
    }));
    // A suggestion or the send button is about to disappear or be disabled.
    inputRef.current?.focus({ preventScroll: true });

    const commands = baseCommands({ appTitle, suggestions });

    if (value === '/clear') {
      // With nothing left to name it after, the tab is new again.
      updateTab(id, () => ({ messages: [], title: null }));
      return;
    }
    if (value.startsWith('/')) {
      const name = value.slice(1).split(/\s+/)[0];
      if (commands[name]) {
        say('app', commands[name]().text);
        return;
      }
    }

    updateTab(id, () => ({ busy: true }));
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
      updateTab(id, () => ({ busy: false }));
    }
  };

  useEffect(() => { submitRef.current = submit; });

  const focusPrompt = () => {
    const field = inputRef.current;
    field?.focus({ preventScroll: true });
    field?.setSelectionRange(field.value.length, field.value.length);
  };

  const showTab = (id) => {
    if (id === active.id) return;
    const at = (which) => tabs.findIndex((t) => t.id === which);
    setTurn(at(id) > at(active.id) ? 'forward' : 'back');
    selectTab(id);
  };

  const pickTab = (id) => { showTab(id); focusPrompt(); };

  const addTab = () => { setTurn('forward'); newTab(); focusPrompt(); };

  const closeTab = (id, byKey) => {
    if (id === active.id) setTurn(tabs.at(-1).id === id ? 'back' : 'forward');
    // The last one takes the drawer with it, and the keyboard goes back.
    if (tabs.length === 1) setOpen(false);
    else if (!byKey) focusPrompt();
    leftAt.current.delete(id);
    dropTab(id);
  };

  // Up and Down step through what this tab has been asked, as in a shell.
  const onHistoryKey = (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing
      || store.getState().resizeMode) return;
    e.preventDefault();
    const step = recall(active, e.key === 'ArrowUp' ? -1 : 1);
    if (step) updateTab(active.id, () => step);
  };

  return (
    <>
      {/* The same elements in either layout, so changing it remounts nothing. */}
      <div
        ref={resize.splitRef}
        data-console-split={side ? 'side' : 'bottom'}
        className={`flex min-h-0 flex-1 ${side ? 'flex-row' : 'flex-col'}`}
      >
        {/* Beside the console the app is narrower than its frame, and lays
            itself out for the width it actually has. */}
        <div
          data-console-app
          className="flex min-h-0 min-w-0 flex-1 flex-col"
          style={side ? { containerType: 'inline-size' } : undefined}
        >
          {children}
        </div>

        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              key="console"
              data-app-console={appId}
              className={`relative shrink-0 flex flex-col overflow-hidden ${side ? 'border-l' : 'border-t'}`}
              style={{ borderColor: 'var(--theme-border)', backgroundColor: 'var(--theme-surface-alt)' }}
              // Both dimensions every time: one left over from the other
              // layout would stick.
              initial={side ? { width: 0, height: 'auto', opacity: 0 } : { width: 'auto', height: 0, opacity: 0 }}
              animate={side
                ? { width: resize.size, height: 'auto', opacity: 1 }
                : { width: 'auto', height: resize.size, opacity: 1 }}
              exit={{ ...(side ? { width: 0 } : { height: 0 }), opacity: 0, transition: motionSettings.tween('fast') }}
              // A drag has to track the pointer, not chase it.
              transition={resize.dragging || changedSides ? { duration: 0 } : motionSettings.tween('fast')}
            >
              <div
                {...resize.handleProps}
                // Beside the app it lies over the console's side padding, so
                // the rules across the console still reach the divider.
                className={`group flex shrink-0 touch-none select-none items-center justify-center ${
                  side ? 'absolute inset-y-0 left-0 z-10 w-[9px] cursor-ew-resize' : 'h-[9px] cursor-ns-resize'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none bg-[var(--theme-text-muted)] opacity-40 group-focus-visible:bg-[var(--theme-accent)] group-focus-visible:opacity-100 group-hover:bg-[var(--theme-accent)] group-hover:opacity-100 group-active:bg-[var(--theme-accent)] group-active:opacity-100 group-data-[dragging=true]:bg-[var(--theme-accent)] group-data-[dragging=true]:opacity-100 ${
                    side ? 'h-8 w-[2px]' : 'h-[2px] w-8'
                  }`}
                  style={{ borderRadius: 'var(--theme-radius-sm)' }}
                />
              </div>

              <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                <div
                  data-console-header
                  className={`@container/head flex items-center gap-2 pl-3 pr-2 border-b shrink-0 ${side ? 'pt-1' : ''}`}
                  style={{ borderColor: 'var(--theme-border)' }}
                >
                  <TerminalIcon size={12} className="shrink-0 @max-[280px]/head:hidden" style={{ color: 'var(--theme-accent)' }} />
                  <ConsoleTabStrip
                    label={`${appTitle} console tabs`}
                    tabs={tabs}
                    activeId={active.id}
                    tabId={tabId}
                    panelId={panelId}
                    onSelect={showTab}
                    onPick={pickTab}
                    onClose={closeTab}
                    onAdd={addTab}
                    onType={focusPrompt}
                  />
                  <div className="ml-auto flex shrink-0 items-center gap-0.5">
                    <span className="mr-1.5 hidden whitespace-nowrap text-[10px] @min-[440px]/head:inline" style={{ color: 'var(--theme-text-muted)' }}>
                      Esc to close
                    </span>
                    <ConsoleDockToggle drawer={resize} />
                    <WindowControlButton
                      label="Close console"
                      size="sm"
                      className="-my-1"
                      onClick={() => setOpen(false)}
                    >
                      <X size={13} />
                    </WindowControlButton>
                  </div>
                </div>

                <div id={panelId} role="tabpanel" aria-labelledby={tabId(active.id)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
                  <div
                    // One log per tab, so changing tab does not read the whole of it out.
                    key={active.id}
                    ref={scrollRef}
                    data-console-turn={turn ?? undefined}
                    onScroll={(e) => {
                      const el = e.currentTarget;
                      // With nothing to scroll, as for a frame while the drawer
                      // changes sides, there is no place to read.
                      if (el.scrollHeight <= el.clientHeight) return;
                      if (el.scrollHeight - el.scrollTop - el.clientHeight < 2) leftAt.current.delete(active.id);
                      else leftAt.current.set(active.id, el.scrollTop);
                    }}
                    role="log"
                    aria-label={`${appTitle} console transcript`}
                    tabIndex={0}
                    className="grow basis-10 min-h-0 overflow-y-auto px-3 py-2 space-y-2"
                  >
                    {messages.map((m) => (
                      <div key={m.id} className="flex gap-2">
                        <span
                          className="text-[10px] font-mono shrink-0 pt-0.5 w-10 text-right"
                          style={{ color: m.from === 'user' ? 'var(--theme-accent-ink)' : 'var(--theme-text-muted)' }}
                        >
                          {m.from === 'user' ? 'you' : 'app'}
                        </span>
                        <pre
                          className="min-w-0 text-[12px] whitespace-pre-wrap break-words font-sans m-0 leading-relaxed"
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
                    // Short of room, these give way before the transcript does.
                    <div className="shrink-999 px-3 pb-2 flex gap-1.5 flex-wrap min-h-0 overflow-y-auto">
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
                      onChange={(e) => {
                        const { value } = e.target;
                        updateTab(active.id, () => ({ input: value, recalled: null }));
                      }}
                      onKeyDown={onHistoryKey}
                      placeholder={`Ask ${appTitle} something, or /help`}
                      aria-label={`Ask ${appTitle} something`}
                      className="min-w-0 flex-1 bg-transparent outline-none text-[12px]"
                      style={{ color: 'var(--theme-text)' }}
                      spellCheck={false}
                      autoComplete="off"
                    />
                    <button type="submit" aria-label="Send" disabled={!input.trim() || busy} className="disabled:opacity-40">
                      <CornerDownLeft size={13} />
                    </button>
                  </form>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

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
    </>
  );
}

export default AppConsole;
