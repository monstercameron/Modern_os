import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import eventBus from '../../utils/eventBus.js';
import { useKernel, select } from '../../kernel/index.js';
import { useDialogFocus } from '../../hooks/useDialogFocus.js';
import { useMotion } from '../../hooks/useMotion.js';
import { focusDesktop, focusIsLost } from '../../utils/shellFocus.js';
import { TB } from '../../utils/constants.js';
import { LayoutPreview } from './LayoutPreview.jsx';
import { LAYOUT_NAME, LAYOUT_NOTICE, notice } from './layoutCommands.js';
import { addLayout, renameLayout, getLayout, suggestName, MAX_NAME } from './savedLayouts.js';
import { captureLayout, layoutTitles, describeLayout } from './layoutSnapshot.js';

/** How long a notice stays, unless the pointer or the keyboard is on it. */
export const NOTICE_MS = 7000;

const panel = {
  backgroundColor: 'var(--theme-surface-elevated)',
  borderColor: 'var(--theme-border)',
  color: 'var(--theme-text)',
  borderRadius: 'var(--theme-radius)',
  boxShadow: 'var(--theme-shadow)',
};

/** The small field a layout is named in, for saving and for renaming. */
function NameDialog({ request, onClose }) {
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const motionSettings = useMotion();
  const saving = request.mode === 'save';
  const [name, setName] = useState(request.initial);
  const onKeyDown = useDialogFocus(rootRef, { onClose, name: 'layout name', holdChords: true });

  useEffect(() => { inputRef.current?.select(); }, []);

  const submit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (saving) {
      const { entry, stored } = addLayout(name, request.desktop);
      notice(stored
        ? `Saved “${entry.name}”. It is on the start screen.`
        : `Saved “${entry.name}”, but the browser would not store it: it lasts until reload.`);
    } else renameLayout(request.id, name);
    onClose();
  };

  const title = saving ? 'Save layout' : 'Rename layout';

  return (
    <div
      className="absolute inset-0 z-[1900] flex justify-center items-start"
      style={{ backgroundColor: 'var(--theme-overlay)', paddingTop: TB + 24 }}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <motion.form
        ref={rootRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-layout-dialog={request.mode}
        onSubmit={submit}
        onKeyDown={onKeyDown}
        className="w-[min(20rem,calc(100vw-2rem))] border p-3 flex flex-col gap-2.5"
        style={panel}
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={motionSettings.spring('fast')}
      >
        <label htmlFor="layout-name" className="text-[13px] font-semibold">{title}</label>
        {saving && (
          <>
            <div className="h-28"><LayoutPreview desktop={request.desktop} /></div>
            <p className="text-[11px]" style={{ color: 'var(--theme-text-muted)' }}>
              {describeLayout(request.desktop)}
            </p>
          </>
        )}
        <input
          id="layout-name"
          ref={inputRef}
          value={name}
          maxLength={MAX_NAME}
          onChange={(e) => setName(e.target.value)}
          spellCheck={false}
          autoComplete="off"
          className="w-full border px-2 py-1.5 text-[13px]"
          style={{
            backgroundColor: 'var(--theme-background)',
            borderColor: 'var(--theme-border)',
            color: 'var(--theme-text)',
            borderRadius: 'var(--theme-radius-sm)',
          }}
        />
        <div className="flex justify-end gap-2 text-[12px]">
          <button type="button" className="wc-btn px-3 py-1.5" onClick={onClose}>Cancel</button>
          <button
            type="submit"
            data-accent-fill
            disabled={!name.trim()}
            className="px-3 py-1.5 font-semibold disabled:opacity-40"
            style={{
              backgroundColor: 'var(--theme-accent)',
              color: 'var(--theme-accent-text)',
              borderRadius: 'var(--theme-radius-sm)',
            }}
          >
            {saving ? 'Save' : 'Rename'}
          </button>
        </div>
      </motion.form>
    </div>
  );
}

/** What just happened, with a way back where there is one. */
function Notice({ shown, onClose }) {
  const [held, setHeld] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (held) return undefined;
    const timer = setTimeout(onClose, NOTICE_MS);
    return () => clearTimeout(timer);
  }, [shown, held, onClose]);

  // The button that had the keyboard goes with the notice.
  const leave = () => {
    const had = ref.current?.contains(document.activeElement);
    onClose();
    if (had) requestAnimationFrame(() => { if (focusIsLost()) focusDesktop(); });
  };

  return (
    <div className="absolute left-1/2 -translate-x-1/2 bottom-4 z-[1800] w-max max-w-[calc(100vw-2rem)]">
      <div
        ref={ref}
        data-layout-notice
        className="border px-3 py-2 flex items-center gap-3 text-[12px]"
        style={panel}
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
      >
        <span>{shown.message}</span>
        {shown.undo && (
          <button
            type="button"
            className="wc-btn px-2 py-1 font-semibold"
            style={{ color: 'var(--theme-accent-ink)' }}
            onClick={() => { shown.undo(); leave(); }}
          >
            Undo
          </button>
        )}
      </div>
    </div>
  );
}

/** Draws whatever the layout commands ask for. Mounted once, over everything. */
export function LayoutsHost() {
  const [request, setRequest] = useState(null);
  const [shown, setShown] = useState(null);
  const workspace = useKernel(select.currentWorkspace);

  useEffect(() => eventBus.subscribe(LAYOUT_NAME, ({ mode, id }) => {
    if (mode === 'rename') {
      const entry = getLayout(id);
      if (entry) setRequest({ mode, id, initial: entry.name, key: `rename-${id}` });
      return;
    }
    // Taken now, so what is saved is what was on screen when asked.
    const desktop = captureLayout();
    if (desktop) setRequest({ mode, desktop, initial: suggestName(layoutTitles(desktop)), key: `save-${Date.now()}` });
  }), []);

  useEffect(() => {
    let count = 0;
    return eventBus.subscribe(LAYOUT_NOTICE, (data) => setShown({ ...data, key: (count += 1) }));
  }, []);

  // A dialog asked for on one workspace does not follow to another.
  useEffect(() => { setRequest((r) => (r?.mode === 'save' ? null : r)); }, [workspace]);

  const closeDialog = useCallback(() => setRequest(null), []);
  const closeNotice = useCallback(() => setShown(null), []);

  return (
    <>
      {request && <NameDialog key={request.key} request={request} onClose={closeDialog} />}
      {/* Always there, so that what appears in it is read out. */}
      <div role="status" className="contents">
        {shown && <Notice key={shown.key} shown={shown} onClose={closeNotice} />}
      </div>
    </>
  );
}

export default LayoutsHost;
