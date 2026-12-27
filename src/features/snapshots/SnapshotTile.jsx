/**
 * A snapshot placed on a desktop: its name, a live picture of the desktop
 * inside it, and the press that goes in.
 *
 * The picture's apps are the real ones, drawn at the size their windows have in
 * there and scaled down, so they show what those windows hold and publish the
 * same widgets the focus view uses. They are there to be looked at only
 * (components/miniature.js). A snapshot inside the picture is drawn as blocks:
 * one level of apps is enough to read, and six would not be cheap.
 */

import React, { memo, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Layers, Maximize2 } from 'lucide-react';
import { useKernel, select, store, dispatch, actions } from '../../kernel/index.js';
import { isSnapshot } from '../../kernel/rooms.js';
import * as bsp from '../../kernel/layout/bsp.js';
import { viewPlaces } from '../../kernel/focusView.js';
import { APPS } from '../../config/apps.js';
import { SN, TB } from '../../utils/constants.js';
import { AppHeader } from '../../components/AppHeader.jsx';
import { AppErrorBoundary } from '../../components/ErrorBoundary.jsx';
import { ContextMenu } from '../../components/ContextMenu.jsx';
import { WindowChrome } from '../../components/windowChrome.js';
import { Miniature } from '../../components/miniature.js';
import { useContextMenu } from '../../hooks/useContextMenu.js';
import { CONTEXT_TYPES, MENU_ACTIONS } from '../../utils/contextMenuStateMachine.js';
import { Button } from '../apps/AppFrame.jsx';
import { WidgetWindow, useWidgetEntry } from '../wm/tileWidget.js';
import { FACES } from '../wm/tileWidgetFaces.jsx';
import { roomOn } from '../wm/FocusTile.jsx';
import { askRename, enterSnapshot, layerMenu } from './snapshotCommands.js';
import './snapshot.css';

const APP_BY_ID = new Map(APPS.map((a) => [a.id, a]));
const NONE = [];
/** Above this share of full size an app's own text reads well enough. */
const READS_AT = 0.6;
const pct = (n) => `${Math.round(n * 1000) / 10}%`;

/** What is on show in a room: each window's slot and the size it is drawn at. */
function panesOf(windows, tree, view, env) {
  const inside = windows.filter((w) => !w.m);
  const places = view ? viewPlaces(view, tree, env) : null;
  const behind = new Set(bsp.buried(tree));
  return inside
    .filter((w) => !behind.has(w.id))
    .sort((a, b) => a.z - b.z)
    .map((win) => {
      const place = !win.floating && win.sn !== SN.FULL ? places?.get(win.id) : null;
      return { win, slot: place?.slot ?? win.b, box: place?.box ?? win.b };
    });
}

/** A slot as a place on the picture, in shares of it. */
const within = (slot, screen) => ({
  left: pct(slot.x / screen.w),
  top: pct((slot.y - TB) / screen.h),
  width: pct(slot.w / screen.w),
  height: pct(slot.h / screen.h),
});

function useRoom(room) {
  const all = useKernel(select.allWindows);
  const tree = useKernel(useCallback((s) => s.layouts[room] ?? null, [room]));
  const view = useKernel(useCallback((s) => s.focusViews[room] ?? null, [room]));
  const env = useKernel(useCallback((s) => s.env, []));
  const windows = useMemo(() => all.filter((w) => w.ws === room), [all, room]);
  const panes = useMemo(() => panesOf(windows, tree, view, env), [windows, tree, view, env]);
  const screen = useMemo(
    () => ({ w: env.viewport.w, h: Math.max(1, env.viewport.h - TB) }),
    [env.viewport.w, env.viewport.h],
  );
  return { windows, panes, screen };
}

/** A snapshot seen inside another's picture: its windows as blocks of colour. */
function Blocks({ room, name }) {
  const { panes, screen } = useRoom(room);
  return (
    <div className="snapshot-blocks">
      {panes.map(({ win, slot }) => {
        const app = APP_BY_ID.get(win.appId);
        const Icon = isSnapshot(win) ? Layers : app?.icon;
        return (
          <span key={win.id} className={`snapshot-block ${app?.color ?? 'bg-emerald-800'}`} style={within(slot, screen)}>
            {Icon && <Icon size={10} />}
          </span>
        );
      })}
      <span className="snapshot-chip">
        <Layers size={11} />
        <span className="truncate">{name}</span>
      </span>
    </div>
  );
}

/** One app, running for show. Redrawn only when it is another window's. */
const Running = memo(function Running({ id, appId, init }) {
  const app = APP_BY_ID.get(appId);
  const Content = app.content;
  return (
    <AppErrorBoundary appId={appId} appName={app.title}>
      <WidgetWindow.Provider value={id}>
        <Content init={init} />
      </WidgetWindow.Provider>
    </AppErrorBoundary>
  );
});

/** The focus view's widget for an app, over its picture where that reads better. */
function Face({ win, app, width, height }) {
  const entry = useWidgetEntry(win.id);
  const face = entry ? FACES[app.id] : null;
  if (!face || !width) return null;
  const room = roomOn({ w: width, h: height });
  const { body, screen = false } = face(entry.data, room, () => () => {});
  return (
    <div
      className={`fw ${app.color}`}
      data-widget={app.id}
      data-screen={screen || undefined}
      data-size={room.mini ? 'mini' : room.large ? 'large' : 'small'}
      data-wide={room.wide || undefined}
      style={{ '--fv-scale': 1 }}
    >
      <div className="fw-body">{body}</div>
    </div>
  );
}

function Pane({ pane, screen, scale }) {
  const { win, slot, box } = pane;
  const app = APP_BY_ID.get(win.appId);
  if (isSnapshot(win)) {
    return (
      <div className="snapshot-pane" style={within(slot, screen)} data-mini-window="snapshot">
        <Blocks room={win.room} name={win.t} />
      </div>
    );
  }
  if (!app?.content) return null;
  const shrink = (slot.w * scale) / Math.max(1, box.w);
  const Icon = app.icon;
  return (
    <div className="snapshot-pane" style={within(slot, screen)} data-mini-window={win.appId}>
      <div
        className="snapshot-app"
        data-app-surface
        data-app-id={win.appId}
        style={{ width: box.w, height: box.h, transform: `scale(${shrink})` }}
      >
        <Running id={win.id} appId={win.appId} init={win.init} />
      </div>
      {shrink < READS_AT && <Face win={win} app={app} width={slot.w * scale} height={slot.h * scale} />}
      {slot.h * scale >= 44 && (
        <span className="snapshot-chip">
          {Icon && <Icon size={11} />}
          <span className="truncate">{win.t}</span>
        </span>
      )}
    </div>
  );
}

/** How wide the picture is on screen, before and after it can be measured. */
function useWidth(ref, guess) {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    // Its own width, whatever transform it is being shown through.
    const measure = () => setWidth(el.offsetWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return width || guess;
}

export function SnapshotTile() {
  const id = useContext(WidgetWindow);
  const win = useKernel(useCallback((s) => s.windows.find((w) => w.id === id), [id]));
  return win && isSnapshot(win) ? <Snapshot win={win} /> : null;
}

function Snapshot({ win }) {
  const { windows, panes, screen } = useRoom(win.room);
  const screenRef = useRef(null);
  const guess = Math.max(0, Math.min(win.b.w - 24, ((win.b.h - 68) * screen.w) / screen.h));
  const width = useWidth(screenRef, guess);
  const titles = windows.map((w) => w.t).join(', ');
  const count = `${windows.length} ${windows.length === 1 ? 'window' : 'windows'}`;
  const open = () => enterSnapshot(win.id);

  const {
    contextMenuState, handleContextMenu, handleCloseMenu, handleSelectItem,
  } = useContextMenu(CONTEXT_TYPES.SNAPSHOT_TILE, { name: win.t });
  const [layers, setLayers] = useState(NONE);

  const openMenu = (e) => {
    setLayers(layerMenu(store.getState(), win.id));
    handleContextMenu(e);
  };

  const onSelect = (item) => {
    handleSelectItem(item);
    switch (item.action) {
      case MENU_ACTIONS.OPEN: open(); break;
      case MENU_ACTIONS.RENAME_SNAPSHOT: askRename(win.id); break;
      case MENU_ACTIONS.FLOAT: dispatch(actions.toggleFloating(win.id)); break;
      case MENU_ACTIONS.MOVE_LAYER: item.run?.(); break;
      case MENU_ACTIONS.CLOSE: dispatch(actions.closeWindow(win.id)); break;
      default: break;
    }
  };

  // The window around it takes a press as one on itself, which leads back out.
  const press = (e) => {
    e.stopPropagation();
    open();
  };

  return (
    <div className="snapshot" data-snapshot={win.id} onContextMenu={openMenu}>
      <AppHeader
        title={win.t}
        subtitle={`Snapshot · ${count}`}
        actions={(
          <Button variant="accent" onClick={press} aria-label={`Open ${win.t}`}>
            <Maximize2 size={13} />
            Open
          </Button>
        )}
      />
      <div className="snapshot-body">
        <div className="snapshot-fit">
          <div
            ref={screenRef}
            className="snapshot-screen"
            data-snapshot-screen={win.id}
            style={{ width: `min(100cqw, ${(100 * screen.w) / screen.h}cqh)`, aspectRatio: `${screen.w} / ${screen.h}` }}
          >
            {/* Looked at, not used: out of reach of pointer, keys and readers. */}
            <div className="snapshot-picture" inert>
              <Miniature.Provider value>
                <WindowChrome.Provider value={null}>
                  {panes.map((pane) => (
                    <Pane key={pane.win.id} pane={pane} screen={screen} scale={width / screen.w} />
                  ))}
                </WindowChrome.Provider>
              </Miniature.Provider>
            </div>
            {!windows.length && <span className="snapshot-empty">Empty. Open it, then add apps.</span>}
          </div>
        </div>
        <button
          type="button"
          className="snapshot-open"
          data-snapshot-open
          aria-label={`Open snapshot ${win.t}: ${titles || 'empty'}`}
          onClick={press}
        />
      </div>
      <ContextMenu
        contextMenuState={{ ...contextMenuState, metadata: { name: win.t, layerMenu: layers } }}
        onClose={handleCloseMenu}
        onSelectItem={onSelect}
      />
    </div>
  );
}

export default SnapshotTile;
