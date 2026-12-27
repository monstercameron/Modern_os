import { useCallback, useEffect, useRef } from 'react';
import { SN } from '../utils/constants.js';
import { useDragManager } from './useDragManager.js';
import { APPS } from '../config/apps.js';
import eventBus, { TOPICS } from '../utils/eventBus.js';
import { store, dispatch, useKernel, actions, select } from '../kernel/index.js';
import { read, write } from '../services/persistence.js';
import { startFeeds } from '../features/tiles/feeds.js';
import { floatApp } from '../features/wm/floatApp.js';
import { pickUp, carryOver, carriedId, releaseAt, putBack, letGo } from '../features/wm/carry.js';

/**
 * React binding for the kernel's window state.
 *
 * The kernel owns the state; this hook translates the legacy
 * act(id, "type", payload) vocabulary that Win.jsx and Taskbar.jsx speak into
 * kernel actions, and manages the drag session (which is transient UI state,
 * not desktop state, so it stays out of the kernel).
 */
export function useWindowManager() {
  const windows = useKernel(select.allWindows);
  const actId = useKernel(select.activeWindowId);
  const badges = useKernel(select.badges);
  const animatingBadge = useKernel(select.animatingBadge);

  const { drag, primeDrag, handleDrag, endDrag, clearDrag } = useDragManager();
  /** Id of the window being dragged; null once the drag is over or abandoned. */
  const dragSession = useRef(null);
  /** Where the pointer last went down: where a drag was grabbed from. */
  const grabPoint = useRef(null);
  /** Where the drag last was. framer reports a move before it reports the start. */
  const dragPoint = useRef(null);

  useEffect(() => {
    const onDown = (e) => {
      grabPoint.current = { x: e.pageX, y: e.pageY };
      dragPoint.current = null;
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, []);

  /*
   * A window closed, hidden, maximized or sent away mid-drag (all reachable
   * from the keyboard) may never report a drag end, which left the snap
   * overlay on screen for good.
   */
  const workspace = useKernel(select.currentWorkspace);
  useEffect(() => {
    if (!drag.activeId) return;
    const win = windows.find((w) => w.id === drag.activeId);
    // Carried to another workspace, it is in hand although it is not yet there.
    const inHand = win && (win.ws === workspace || carriedId() === win.id);
    if (inHand && !win.m && win.floating && win.sn !== SN.FULL) return;
    dragSession.current = null;
    clearDrag();
    putBack();
  }, [drag.activeId, windows, workspace, clearDrag]);

  /*
   * Live tiles.
   *
   * This was a single setInterval that added one to the email badge every ten
   * seconds. Every simulated source now lives in features/tiles/feeds.js, on
   * one scheduler that staggers them, so the board reads as separate things
   * happening rather than a metronome — and the feeds that represent messages
   * push their counts into the kernel and post to the notification bus, so the
   * tile, its taskbar badge and the notification centre stay in agreement.
   */
  useEffect(() => startFeeds(), []);

  /*
   * The shell measures, the kernel computes.
   *
   * The reducer used to read window.innerWidth and getComputedStyle itself,
   * which made it a function of the browser as well as its arguments. It now
   * reads both from state; this is the only place that measures them, and a
   * measurement change retiles every workspace.
   */
  useEffect(() => {
    const measure = () => {
      const raw = getComputedStyle(document.documentElement)
        .getPropertyValue('--theme-window-gap');
      const gap = parseFloat(raw);
      dispatch(actions.setEnv({
        viewport: { w: window.innerWidth, h: window.innerHeight },
        gap: Number.isFinite(gap) ? gap : undefined,
      }));
    };

    measure();
    let frame = 0;
    const onResize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    window.addEventListener('resize', onResize);

    // The gap is a theme token, so it changes without the window resizing.
    const observer = new MutationObserver(measure);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-theme-name'] });

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
      observer.disconnect();
    };
  }, []);

  // ---------- persist tile sizes ----------
  const tileSizes = useKernel(select.tileSizes);
  useEffect(() => {
    write('tileSizes', tileSizes);
  }, [tileSizes]);

  const setActive = useCallback((id, options) => {
    // Focusing the window in hand would follow it back to where it came from.
    if (id && id === carriedId()) return;
    dispatch(actions.focusWindow(id, options));
  }, []);

  const openA = useCallback((app, init = {}) => {
    // Callers pass either an APPS entry or a bare app id.
    const entry = typeof app === 'string' ? APPS.find((a) => a.id === app) : app;
    if (!entry) return;
    const { float, keepOpen, ...data } = init;
    if (float) floatApp(entry, data);
    else dispatch(actions.openWindow(entry, data, { keepLauncher: keepOpen }));
  }, []);

  /**
   * Legacy action bridge. Every branch resolves to kernel actions.
   */
  const act = useCallback((id, type, payload) => {
    switch (type) {
      case 'close': return void dispatch(actions.closeWindow(id));
      case 'min': return void dispatch(actions.minimizeWindow(id));
      case 'unmin': return void dispatch(actions.restoreWindow(id));
      case 'max': return void dispatch(actions.maximizeWindow(id));
      case 'unmax': return void dispatch(actions.unmaximizeWindow(id));
      case 'dbl': return void dispatch(actions.toggleMaximizeWindow(id));
      case 'toggleFloat': return void dispatch(actions.toggleFloating(id));
      case 'center': return void dispatch(actions.centerWindow(id));
      case 'snap': return void dispatch(actions.snapWindow(id, payload));
      case 'snapQuad': return void dispatch(actions.snapWindowQuad(id, payload));
      case 'snapToBounds':
        return void dispatch(actions.setWindowBounds(id, payload, { snapped: true }));
      case 'resize':
        return void dispatch(actions.setWindowBounds(id, payload));

      case 'prime':
      case 'dragStart': {
        const win = store.getState().windows.find((w) => w.id === id);
        if (win) {
          primeDrag(win, grabPoint.current);
          pickUp(id);
          if (dragPoint.current) carryOver(dragPoint.current);
        }
        dragSession.current = win ? id : null;
        return;
      }

      case 'drag':
        dragPoint.current = payload;
        if (dragSession.current === id) carryOver(payload);
        return void handleDrag(id, payload);

      // Escape: the window stays where it was, on the workspace it came from.
      case 'dragCancel':
        if (dragSession.current !== id) return;
        dragSession.current = null;
        clearDrag();
        putBack();
        return;

      case 'dragEnd': {
        if (dragSession.current !== id) return;
        dragSession.current = null;

        const target = endDrag(payload);
        const win = store.getState().windows.find((w) => w.id === id);
        if (!win) return void letGo();

        const { to, onButton } = releaseAt(payload);
        // Let go on the button of its own workspace: put back.
        if (onButton && to === win.ws) return void putBack();
        // Carried to another workspace, or let go on its button: it goes there.
        if (to !== win.ws) dispatch(actions.moveWindowToWorkspace(id, to));
        letGo();
        // A button says which workspace, not whereabouts: the place is kept.
        if (onButton) return;

        const from = grabPoint.current;
        const dx = from ? payload.x - from.x : 0;
        const dy = from ? payload.y - from.y : 0;

        if (target) {
          dispatch(actions.setWindowBounds(id, target.payload, { snapped: true }));
          return;
        }
        // moveWindowTo puts the title bar's middle on the point it is given, so
        // aim it there from where the window now is: no jump to the pointer.
        const point = from
          ? { x: win.b.x + dx + win.b.w / 2, y: win.b.y + dy + 20 }
          : payload;
        dispatch(actions.moveWindowTo(id, point.x, point.y));
        return;
      }

      default:
        return;
    }
  }, [primeDrag, handleDrag, endDrag, clearDrag]);

  const unmin = useCallback((id) => dispatch(actions.restoreWindow(id)), []);

  const openAboutWindow = useCallback((parentWindowId, appTitle) => {
    const aboutApp = APPS.find((a) => a.id === 'about');
    if (!aboutApp) return;
    dispatch({
      type: 'window/openChild',
      app: aboutApp,
      parentId: parentWindowId,
      title: `About ${appTitle}`,
      init: { appTitle },
    });
  }, []);

  // ---------- taskbar events ----------
  useEffect(() => {
    const offClick = eventBus.subscribe(
      TOPICS.TASKBAR_WINDOW_CLICK,
      ({ winId, isMinimized, isActive }) => {
        if (isMinimized) dispatch(actions.restoreWindow(winId));
        // Under the start screen a click means "show me", never "hide it".
        else if (store.getState().launcherOpen) {
          dispatch([actions.closeLauncher(), actions.focusWindow(winId)]);
        } else if (isActive && !store.getState().windows.find((w) => w.id === winId)?.behindTiles) {
          dispatch(actions.minimizeWindow(winId));
        } else dispatch(actions.focusWindow(winId));
      }
    );

    const offAction = eventBus.subscribe(
      TOPICS.TASKBAR_WINDOW_ACTION,
      ({ winId, action }) => {
        if (action === 'activate') dispatch([actions.closeLauncher(), actions.focusWindow(winId)]);
        else act(winId, action);
      }
    );

    return () => { offClick(); offAction(); };
  }, [act]);

  const setBadges = useCallback((updater) => {
    const current = store.getState().badges;
    const next = typeof updater === 'function' ? updater(current) : updater;
    dispatch(Object.entries(next).map(([appId, count]) => actions.setBadge(appId, count)));
  }, []);

  return {
    wns: windows,
    actId,
    badges,
    drag,
    animatingBadge,
    setActive,
    openA,
    act,
    unmin,
    openAboutWindow,
    setBadges,
  };
}

/** Restore persisted tile sizes into the kernel at boot. */
export function hydrateTileSizes() {
  const saved = read('tileSizes', null);
  if (saved && typeof saved === 'object') {
    dispatch(
      Object.entries(saved).map(([appId, size]) => actions.setTileSize(appId, size))
    );
  }
}

export { SN };
