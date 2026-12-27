import React, { useCallback, useState } from 'react';
import { store, useKernel } from '../../kernel/index.js';
import { floatState } from '../wm/floatApp.js';
import {
  appWindows, runWindowAction, targetWindow, tileWindowMenu, windowSignature,
} from '../wm/tileWindows.js';
import { TileWindowControls } from './TileWindowControls.jsx';

/**
 * Everything Tile.jsx needs for its app's windows.
 *
 * `node` is the mark and the bar; `menuMetadata`, `run` and `float` serve the
 * tile's menu, which acts on the same window the bar is aimed at.
 */
export function useTileWindows({ app, liveliness, hovered, menuOpen, hidden, onOpen }) {
  useKernel(useCallback((state) => windowSignature(state, app.id), [app.id]));
  const [picked, setPicked] = useState(null);
  const state = store.getState();
  const windows = appWindows(state, app.id);
  const target = targetWindow(state, app.id, picked);
  const count = windows.length;
  const number = target ? windows.indexOf(target) + 1 : 0;

  const float = () => onOpen(app, target ? { float: true, windowId: target.id } : { float: true });

  return {
    summary: count ? `${count} open ${count === 1 ? 'window' : 'windows'}` : undefined,
    menuMetadata: {
      windowMenu: menuOpen ? tileWindowMenu(state, app, picked) : undefined,
      floatState: floatState(state, app.id, target?.id),
      floatTarget: count > 1 ? number : undefined,
    },
    float,
    run: (spec) => runWindowAction(app, spec),
    node: (
      <TileWindowControls
        app={app}
        liveliness={liveliness}
        windows={windows}
        target={target}
        hovered={hovered}
        menuOpen={menuOpen}
        hidden={hidden}
        onPick={setPicked}
        onOpen={onOpen}
        onFloat={float}
      />
    ),
  };
}
