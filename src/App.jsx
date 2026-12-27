import React, { useEffect, useCallback, memo } from "react";
import { MotionConfig } from "framer-motion";
import { APPS } from "./config/apps.js";
import { useWindowManager, hydrateTileSizes } from "./hooks/useWindowManager.js";
import { useClock } from "./hooks/useClock.js";
import { useSettingsShortcuts } from "./hooks/useSettings.jsx";
import { useDesktopKeymap } from "./hooks/useDesktopKeymap.js";
import { runSmokeTests } from "./tests/smokeTests.js";
import { Taskbar } from "./components/Taskbar.jsx";
import { SnapOverlay } from "./components/SnapOverlay.jsx";
import { Win } from "./components/Win.jsx";
import { AppErrorBoundary } from "./components/ErrorBoundary.jsx";
import { StubApp } from "./apps/StubApp.jsx";
import { Launcher } from "./features/launcher/Launcher.jsx";
import { EmptyDesktopHint } from "./features/launcher/EmptyDesktopHint.jsx";
import { AgentOverlay } from "./features/agent/AgentOverlay.jsx";
import { ShortcutHelper } from "./features/shortcuts/ShortcutHelper.jsx";
import { ResizeModeBar } from "./features/shortcuts/ResizeModeBar.jsx";
import { HiddenWindows } from "./features/wm/HiddenWindows.jsx";
import { TileGutters } from "./features/wm/TileGutters.jsx";
import { TileDragOverlay } from "./features/wm/TileDragOverlay.jsx";
import { PlaceOverlay } from "./features/wm/PlaceOverlay.jsx";
import { StackMotion } from "./features/wm/StackMotion.jsx";
import { SplitPreferenceHint } from "./features/wm/SplitPreferenceHint.jsx";
import { usePointerLayers } from "./features/wm/pointerLayers.js";
import { useCarriedId } from "./features/wm/carry.js";
import { WidgetWindow } from "./features/wm/tileWidget.js";
import { useKernel, dispatch, actions, select } from "./kernel/index.js";
import { Announcer } from "./features/a11y/Announcer.jsx";
import { runQuickAction } from "./features/apps/intents.js";
import { goToApp } from "./features/notifications/notifications.js";
import { SystemEffects } from "./features/system/SystemEffects.jsx";
import { LayoutsHost } from "./features/layouts/LayoutsHost.jsx";
import { migrateLegacyKeys } from "./services/persistence.js";
import { startSession, forgetWindowContents } from "./features/session/session.js";
import { seedSample } from "./features/snapshots/sample.js";
import { SnapshotTile } from "./features/snapshots/SnapshotTile.jsx";
import { SnapshotsHost } from "./features/snapshots/SnapshotsHost.jsx";
import { LayerZoom } from "./features/snapshots/LayerZoom.jsx";
import { SNAPSHOT_APP } from "./config/snapshotApp.js";
import eventBus from "./utils/eventBus.js";

// What a window can be: the start screen's apps, and a snapshot placed as a tile.
const APP_BY_ID = new Map(
  [...APPS, { ...SNAPSHOT_APP, content: SnapshotTile }].map((a) => [a.id, a]),
);

const WindowWrapper = memo(function WindowWrapper({ win, active, setActive, act, AppComponent, app, stack }) {
  const handleAction = useCallback((type, payload) => act(win.id, type, payload), [act, win.id]);

  return (
    <Win win={win} active={active} setActive={setActive} on={handleAction} app={app} stack={stack}>
      {/* A crash may be down to restored contents, so the retry starts without them. */}
      <AppErrorBoundary appId={win.appId} appName={win.t} onError={() => forgetWindowContents(win.id)}>
        {/* data-app-surface is what the theme bridge in index.css hangs off,
            so an app inherits the theme even when it hardcodes Tailwind
            neutrals internally. */}
        <div className="w-full h-full" data-app-surface data-app-id={win.appId}>
          {/* So the app's widget is filed under this window. */}
          <WidgetWindow.Provider value={win.id}>
            <AppComponent init={win.init} />
          </WidgetWindow.Provider>
        </div>
      </AppErrorBoundary>
    </Win>
  );
}, (prev, next) =>
  prev.win.id === next.win.id &&
  prev.win.b === next.win.b &&
  prev.win.sn === next.win.sn &&
  prev.win.z === next.win.z &&
  prev.win.ws === next.win.ws &&
  prev.win.t === next.win.t &&
  prev.active === next.active &&
  prev.stack === next.stack &&
  prev.AppComponent === next.AppComponent
);

// Boot-time work that must happen once, before the first render commits.
migrateLegacyKeys();
hydrateTileSizes();
// The windows that were open before a reload, and saving from here on.
startSession(APPS);
// The "Workload B" sample, once. Tests start from a bare start screen.
if (import.meta.env.MODE !== "test") seedSample();

export default function App() {
  const { actId, badges, drag, animatingBadge, setActive, openA, act } = useWindowManager();
  const clock = useClock();
  useSettingsShortcuts();
  useDesktopKeymap();
  usePointerLayers();

  const visibleWindows = useKernel(select.visibleWindows);
  const allWindows = useKernel(select.allWindows);
  // A window dragged to another workspace is on screen before it belongs there.
  const carriedId = useCarriedId();
  // In the kernel's order, so React never has to move the one in hand.
  const onScreen = carriedId
    ? allWindows.filter((w) => w.id === carriedId || visibleWindows.includes(w))
    : visibleWindows;
  const workspaceWindows = useKernel(select.windowsOnWorkspace);
  const stacks = useKernel(select.stacks);
  const launcherOpen = useKernel(select.isLauncherOpen);

  // Smoke tests read the viewport, so run them after layout has settled. They
  // report to the console in development; nothing goes on screen.
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined;
    const id = requestAnimationFrame(() => {
      const failed = runSmokeTests(StubApp).list.filter((r) => !r.ok);
      if (failed.length) console.warn('[smoke] failed:', failed);
    });
    return () => cancelAnimationFrame(id);
  }, []);

  // Tile edit mode is published by long-press and by the tile context menu.
  useEffect(() => {
    const offEnter = eventBus.subscribe(eventBus.TOPICS.TILE_LONG_PRESS, () =>
      dispatch(actions.setTileEditMode(true))
    );
    const offExit = eventBus.subscribe(eventBus.TOPICS.TILE_EDIT_EXIT, () =>
      dispatch(actions.setTileEditMode(false))
    );
    // "Settings" in the desktop menu, the taskbar menu and the notification panel.
    const offLaunch = eventBus.subscribe(eventBus.TOPICS.APP_LAUNCH, ({ appId }) => goToApp(appId));
    return () => { offEnter(); offExit(); offLaunch(); };
  }, []);

  return (
    // The system's reduce-motion setting drops transform animations too.
    <MotionConfig reducedMotion="user">
    {/* Clipped, not hidden: a window can hang off the screen, and focusing
        something in it must not scroll the whole desktop to show it. */}
    <div
      className="relative w-full h-[100vh] font-sans overflow-clip"
      style={{ backgroundColor: 'var(--theme-background)', color: 'var(--theme-text)' }}
      data-desktop
    >
      <Taskbar windows={workspaceWindows} activeId={actId} clock={clock} />

      {/* The desktop proper. It has no box of its own: everything in it is
          positioned against the root. */}
      <main aria-label="Desktop" data-desktop-area>
      <h1 className="sr-only">Modern OS desktop</h1>
      {/* Behind the start screen the windows are covered, so out of reach. */}
      <div className="contents" inert={launcherOpen} data-window-layer>
      {/* Windows on the current workspace */}
      {onScreen.map((w) => {
        const app = APP_BY_ID.get(w.appId);
        return (
          <WindowWrapper
            key={w.id}
            win={w}
            active={w.id === (carriedId ?? actId)}
            setActive={setActive}
            act={act}
            AppComponent={app?.content || StubApp}
            app={app}
            stack={stacks.find((slot) => slot.stack.includes(w.id))}
          />
        );
      })}

      {/* Must follow the windows: DOM order lifts a gutter over its tiles. */}
      <TileGutters />
      <TileDragOverlay />
      <StackMotion />
      </div>

      <SnapOverlay drag={drag} />

      {/* Start screen, above the windows */}
      <Launcher
        apps={APPS}
        badges={badges}
        onOpen={openA}
        onQuick={runQuickAction}
        animatingBadge={animatingBadge}
      />

      <EmptyDesktopHint />
      </main>

      {/* Hold the modifier to see what is bound. */}
      <ShortcutHelper />
      <ResizeModeBar />

      <HiddenWindows />
      <SplitPreferenceHint />

      {/* Naming a saved layout, and undoing a change to one. */}
      <LayoutsHost />
      <SnapshotsHost />
      {/* The zoom into a snapshot and back. */}
      <LayerZoom />

      {/* A start screen tile being held and placed. */}
      <PlaceOverlay />

      {/* Summoned from the taskbar; floats over everything above. */}
      <AgentOverlay />

      <SystemEffects />
      <Announcer />
    </div>
    </MotionConfig>
  );
}
