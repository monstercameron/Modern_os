import React, { useCallback, useRef, useEffect, useState } from 'react';
import { motion, AnimatePresence, useIsPresent } from 'framer-motion';
import { DesktopGrid } from '../../components/DesktopGrid.jsx';
import { useKernel, dispatch, actions, select, store } from '../../kernel/index.js';
import keymap, { SCOPES } from '../../services/keymap.js';
import eventBus from '../../utils/eventBus.js';
import { LAUNCHER_PAN, LAUNCHER_ZOOM } from '../../components/DesktopGrid.jsx';
import { TB } from '../../utils/constants.js';
import { useInertWhenClosed } from '../../hooks/useInertWhenClosed.js';
import { useMotion } from '../../hooks/useMotion.js';
import { AppList } from './AppList.jsx';
import { turnstileIn, turnstileOut } from './turnstile.js';
import { describeLaunch, reportLaunch } from './keepOpen.js';
import { LaunchToast } from './LaunchFeedback.jsx';

/** One of the two screens. On its way out it is no longer part of the page. */
function Layer(props) {
  const present = useIsPresent();
  return <motion.div {...props} inert={!present} />;
}

/**
 * The start screen, presented as an overlay above the windows.
 *
 * Tapping the WM modifier on its own opens it; Esc, a click on the backdrop, or
 * launching an app closes it, unless Ctrl (Cmd) is held for the launch. While it
 * is open the launcher scope is active, so its bindings shadow the desktop's.
 */
export function Launcher({ apps, badges, onOpen, onQuick, animatingBadge }) {
  const open = useKernel(select.isLauncherOpen);
  const tileSizes = useKernel(select.tileSizes);
  const editMode = useKernel(select.tileEditMode);
  const rootRef = useRef(null);

  // A shut start screen must not be in the tab order while it animates away.
  useInertWhenClosed(rootRef, open);

  // Counts openings, purely to key the board so its filter and selection start
  // fresh every time.
  const [openCount, setOpenCount] = useState(0);
  // Which of the two screens is up: the tiles, or every app by letter.
  const [view, setView] = useState('start');
  useEffect(() => {
    if (!open) return;
    setOpenCount((n) => n + 1);
    setView('start');
  }, [open]);

  /*
   * Turnstile. The tiles do the arriving and leaving themselves, so the layers
   * around them hold still and fade late instead of sliding away underneath.
   */
  const motionSettings = useMotion();
  const animated = motionSettings.allows('launcher');
  const turnstile = animated && !motionSettings.plain;
  const { speed } = motionSettings;
  const boardRef = useRef(null);
  const launched = useRef(undefined);
  const swings = useRef([]);
  const cancelSwings = () => {
    for (const animation of swings.current) animation.cancel();
    swings.current = [];
  };

  const launch = useCallback((app, init) => {
    const id = typeof app === 'string' ? app : app.id;
    if (init?.keepOpen) {
      const before = store.getState();
      onOpen(app, init);
      const entry = apps.find((a) => a.id === id);
      if (entry) reportLaunch(describeLaunch(before, store.getState(), entry));
      return;
    }
    launched.current = id;
    onOpen(app, init);
  }, [apps, onOpen]);

  // In, each time the tiles come up. Two frames on, when the rows are measured.
  useEffect(() => {
    if (!open || view !== 'start' || !turnstile) return undefined;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        swings.current = turnstileIn(boardRef.current, { speed });
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, openCount, view, turnstile, speed]);

  // Out, when the screen shuts; whatever was launched leaves last.
  useEffect(() => {
    cancelSwings();
    if (open) launched.current = undefined;
    else if (turnstile) swings.current = turnstileOut(boardRef.current, { speed, last: launched.current });
  }, [open]);

  /*
   * Hand focus to the board, so typing filters and the arrow keys move a
   * selection without the user first clicking anything. After the commit that
   * mounted it: it is remounted on each open, and on the way back from the app
   * list, and a frame callback could find the one being replaced.
   */
  useEffect(() => {
    if (!open || view !== 'start') return;
    boardRef.current?.querySelector('[data-launcher-grid]')?.focus({ preventScroll: true });
  }, [open, openCount, view]);

  // Claim the launcher scope for as long as the overlay is up.
  useEffect(() => {
    if (!open) return undefined;
    const release = keymap.pushScope(SCOPES.LAUNCHER);
    // Claiming the browser's own zoom chords keeps the page from zooming too.
    const zoomChords = [
      ['=', 1, 'Zoom tiles in'], ['shift+=', 1, 'Zoom tiles in'],
      ['-', -1, 'Zoom tiles out'], ['0', 0, 'Reset tile zoom'],
    ].flatMap(([key, direction, description]) => ['ctrl', 'meta'].map((modifier) => [
      `${modifier}+${key}`,
      () => eventBus.publish(LAUNCHER_ZOOM, { direction }),
      { scope: SCOPES.LAUNCHER, description, owner: 'launcher' },
    ]));
    const unbind = keymap.bindAll([
      ...zoomChords,
      ['$mod+right', () => eventBus.publish(LAUNCHER_PAN, { direction: 1 }),
        { scope: SCOPES.LAUNCHER, description: 'Pan the board right', owner: 'launcher' }],
      ['$mod+left', () => eventBus.publish(LAUNCHER_PAN, { direction: -1 }),
        { scope: SCOPES.LAUNCHER, description: 'Pan the board left', owner: 'launcher' }],
      ['$mod+down', () => setView('all'),
        { scope: SCOPES.LAUNCHER, description: 'Show all apps', owner: 'launcher' }],
      ['$mod+up', () => setView('start'),
        { scope: SCOPES.LAUNCHER, description: 'Back to the tiles', owner: 'launcher' }],
    ]);
    return () => { unbind(); release(); };
  }, [open]);

  const close = () => dispatch(actions.closeLauncher());

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="launcher"
          ref={rootRef}
          data-launcher="open"
          className="absolute inset-0 z-[1400]"
          style={{ top: TB }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{
            opacity: 0,
            // Long enough for the last tile to have swung away.
            transition: turnstile
              ? { delay: 0.24 * speed, duration: 0.1 * speed }
              : { duration: animated ? 0.16 : 0 },
          }}
          transition={{ duration: animated ? 0.16 : 0, ease: 'easeOut' }}
        >
          {/* Backdrop: dims the windows underneath and closes on click. */}
          <motion.div
            className="absolute inset-0"
            style={{ backgroundColor: 'var(--theme-background)' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.97 }}
            exit={{ opacity: 0 }}
            onClick={close}
          />

          <motion.div
            className="absolute inset-0"
            initial={turnstile ? { opacity: 0 } : { y: animated ? -12 : 0, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={turnstile ? {} : { y: animated ? -12 : 0, opacity: 0 }}
            transition={!animated
              ? { duration: 0 }
              : turnstile ? { duration: 0.1 } : { type: 'spring', stiffness: 460, damping: 38, mass: 0.7 }}
          >
            {/* The app list comes up from below, the tiles leaving upwards. */}
            <AnimatePresence initial={false}>
              {view === 'start' ? (
                <Layer
                  key="start"
                  ref={boardRef}
                  className="absolute inset-0"
                  initial={turnstile ? false : { opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: turnstile ? -48 : 0, opacity: 0, pointerEvents: 'none' }}
                  transition={{ duration: animated ? 0.22 * speed : 0, ease: [0.1, 0.9, 0.2, 1] }}
                >
                  {/* Remounted on each open so the board always comes up
                      unfiltered with nothing selected, rather than resuming the
                      last search. */}
                  <DesktopGrid
                    key={openCount}
                    apps={apps}
                    badges={badges}
                    onOpen={launch}
                    onQuick={onQuick}
                    onShowAll={() => setView('all')}
                    tileEditMode={editMode}
                    tileSizes={tileSizes}
                    onUpdateTileSize={(appId, size) => dispatch(actions.setTileSize(appId, size))}
                    animatingBadge={animatingBadge}
                  />
                </Layer>
              ) : (
                <Layer
                  key="all"
                  className="absolute inset-0"
                  initial={{ y: turnstile ? 80 : 0, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: turnstile ? 80 : 0, opacity: 0, pointerEvents: 'none' }}
                  transition={{ duration: animated ? 0.35 * speed : 0, ease: [0.1, 0.9, 0.2, 1] }}
                >
                  <AppList
                    apps={apps}
                    badges={badges}
                    onOpen={launch}
                    onBack={() => setView('start')}
                  />
                </Layer>
              )}
            </AnimatePresence>
          </motion.div>
          <LaunchToast />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default Launcher;
