/**
 * The two questions snapshot tiles ask: which one to add here, and what to call
 * one. Mounted once, over everything.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Plus } from 'lucide-react';
import eventBus from '../../utils/eventBus.js';
import { useKernel, select, store, dispatch, actions } from '../../kernel/index.js';
import { useDialogFocus } from '../../hooks/useDialogFocus.js';
import { useMotion } from '../../hooks/useMotion.js';
import { TB } from '../../utils/constants.js';
import { LayoutPreview } from '../layouts/LayoutPreview.jsx';
import { getLayouts, MAX_NAME } from '../layouts/savedLayouts.js';
import { describeLayout } from '../layouts/layoutSnapshot.js';
import {
  SNAPSHOT_ADD_ASK, SNAPSHOT_RENAME_ASK, cannotPlace, placeSnapshot,
} from './snapshotCommands.js';
import { placeLabel } from '../../kernel/rooms.js';

const panel = {
  backgroundColor: 'var(--theme-surface-elevated)',
  borderColor: 'var(--theme-border)',
  color: 'var(--theme-text)',
  borderRadius: 'var(--theme-radius)',
  boxShadow: 'var(--theme-shadow)',
};

const muted = { color: 'var(--theme-text-muted)' };

/** A small dialog below the taskbar; a press outside it closes it. */
function Sheet({ label, name, onClose, children, ...rest }) {
  const rootRef = useRef(null);
  const motionSettings = useMotion();
  const onKeyDown = useDialogFocus(rootRef, { onClose, name, holdChords: true });
  return (
    <div
      className="absolute inset-0 z-[1900] flex justify-center items-start"
      style={{ backgroundColor: 'var(--theme-overlay)', paddingTop: TB + 24 }}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <motion.div
        ref={rootRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="w-[min(22rem,calc(100vw-2rem))] max-h-[calc(100vh-6rem)] overflow-auto border p-3 flex flex-col gap-2.5"
        style={panel}
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={motionSettings.spring('fast')}
        {...rest}
      >
        {children}
      </motion.div>
    </div>
  );
}

function Choice({ label, detail, why, picture, onPick }) {
  return (
    <button
      type="button"
      className="wc-btn flex items-center gap-3 p-2 text-left disabled:opacity-50"
      disabled={!!why}
      onClick={onPick}
      aria-label={`Add ${label}`}
      aria-description={why ?? detail}
    >
      <span className="shrink-0 w-20 h-12 grid place-items-center">{picture}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold">{label}</span>
        <span className="block text-[11px]" style={muted}>{why ?? detail}</span>
      </span>
    </button>
  );
}

/** Which snapshot to put on the desktop: a saved layout, or an empty one. */
function Picker({ spot, onClose }) {
  const state = store.getState();
  const ws = spot.workspace ?? state.workspaces.current;
  const layouts = getLayouts();
  const add = (layoutId) => {
    onClose();
    placeSnapshot(layoutId, spot);
  };
  return (
    <Sheet label="Add snapshot" name="add snapshot" onClose={onClose} data-snapshot-picker>
      <p className="text-[13px] font-semibold">Add a snapshot to {placeLabel(state.windows, ws)}</p>
      {layouts.map((entry) => (
        <Choice
          key={entry.id}
          label={entry.name}
          detail={describeLayout(entry.desktop)}
          why={cannotPlace(state, entry, ws)}
          picture={<LayoutPreview desktop={entry.desktop} />}
          onPick={() => add(entry.id)}
        />
      ))}
      <Choice
        label="Empty snapshot"
        detail="A blank desktop to fill"
        why={cannotPlace(state, null, ws)}
        picture={<Plus size={22} />}
        onPick={() => add(null)}
      />
      <div className="flex justify-end text-[12px]">
        <button type="button" className="wc-btn px-3 py-1.5" onClick={onClose}>Cancel</button>
      </div>
    </Sheet>
  );
}

function Rename({ id, initial, onClose }) {
  const [name, setName] = useState(initial);
  const inputRef = useRef(null);
  useEffect(() => { inputRef.current?.select(); }, []);
  const submit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    dispatch(actions.renameSnapshot(id, name));
    onClose();
  };
  return (
    <Sheet label="Rename snapshot" name="snapshot name" onClose={onClose} data-snapshot-rename>
      <form onSubmit={submit} className="flex flex-col gap-2.5">
        <label htmlFor="snapshot-name" className="text-[13px] font-semibold">Rename snapshot</label>
        <input
          id="snapshot-name"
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
            Rename
          </button>
        </div>
      </form>
    </Sheet>
  );
}

export function SnapshotsHost() {
  const [request, setRequest] = useState(null);
  const workspace = useKernel(select.currentWorkspace);
  const close = useCallback(() => setRequest(null), []);

  useEffect(() => {
    const offAdd = eventBus.subscribe(SNAPSHOT_ADD_ASK, (spot) => (
      setRequest({ kind: 'add', spot: { ...spot } })
    ));
    const offRename = eventBus.subscribe(SNAPSHOT_RENAME_ASK, ({ id }) => {
      const win = store.getState().windows.find((w) => w.id === id);
      if (win) setRequest({ kind: 'rename', id, initial: win.t });
    });
    return () => { offAdd(); offRename(); };
  }, []);

  // A question asked on one desktop does not follow to another.
  useEffect(close, [workspace, close]);

  if (!request) return null;
  return request.kind === 'add'
    ? <Picker spot={request.spot} onClose={close} />
    : <Rename id={request.id} initial={request.initial} onClose={close} />;
}

export default SnapshotsHost;
