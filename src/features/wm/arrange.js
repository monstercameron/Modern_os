/**
 * The taskbar's "Tile Windows Horizontally" and "Cascade Windows": both lift
 * this workspace's windows out of the layout and place them by hand.
 */
import { store, dispatch, actions } from '../../kernel/index.js';
import { SN, TB } from '../../utils/constants.js';

const STEP = 32;

export function arrangeWindows(mode) {
  const before = store.getState();
  const ids = before.windows
    .filter((w) => w.ws === before.workspaces.current && !w.m && !w.parentId)
    .sort((a, b) => a.z - b.z)
    .map((w) => w.id);
  const find = (id) => store.getState().windows.find((w) => w.id === id);
  const { w: vw, h: vh } = before.env.viewport;
  const top = TB;
  const height = vh - TB;

  ids.forEach((id, i) => {
    if (find(id).sn === SN.FULL) dispatch(actions.unmaximizeWindow(id));
    if (!find(id).floating) dispatch(actions.toggleFloating(id));
    const width = Math.floor(vw / ids.length);
    const size = { w: Math.round(vw * 0.55), h: Math.round(height * 0.65) };
    const bounds = mode === 'columns'
      ? { x: i * width, y: top, w: width, h: height }
      : {
        x: 24 + (i * STEP) % Math.max(STEP, vw - size.w - 24),
        y: top + 16 + (i * STEP) % Math.max(STEP, height - size.h - 16),
        ...size,
      };
    dispatch(actions.setWindowBounds(id, bounds));
  });
  // Any that had dropped behind the tiles come forward with the rest.
  if (ids.length) {
    dispatch([actions.closeLauncher(), actions.raiseFloating(), actions.focusWindow(ids.at(-1))]);
  }
}
