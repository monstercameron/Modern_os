import { describe, it, expect, afterEach } from 'vitest';
import { renderHook, cleanup, act } from '@testing-library/react';
import { useWindowManager } from './useWindowManager.js';
import { store, dispatch, actions } from '../kernel/index.js';
import { APPS } from '../config/apps.js';
import { TB } from '../utils/constants.js';

afterEach(cleanup);

const floating = () => {
  dispatch(actions.openWindow(APPS.find((a) => a.id === 'settings'), {}));
  const id = store.getState().activeId;
  const get = () => store.getState().windows.find((w) => w.id === id);
  if (!get().floating) dispatch(actions.toggleFloating(id));
  return { id, get };
};

const down = (x, y) => {
  const event = new Event('pointerdown');
  Object.defineProperties(event, { pageX: { value: x }, pageY: { value: y } });
  window.dispatchEvent(event);
};

/** One animation frame, which is when the preview is worked out. */
const frame = () => act(() => new Promise((done) => { requestAnimationFrame(() => done()); }));

/** Grab at `from` and move to `to`, returning the preview shown before release. */
async function dragBy(hook, id, from, to) {
  act(() => { down(from.x, from.y); hook.result.current.act(id, 'dragStart'); });
  act(() => { hook.result.current.act(id, 'drag', to); });
  await frame();
  const { preview } = hook.result.current.drag;
  act(() => { hook.result.current.act(id, 'dragEnd', to); });
  return preview;
}

describe('window drag', () => {
  it('keeps the grab offset, and neither previews nor snaps on jitter', async () => {
    const hook = renderHook(() => useWindowManager());
    const { id, get } = floating();
    const { b } = get();

    // Already inside the left zone when grabbed, and barely moved.
    const preview = await dragBy(hook, id, { x: 5, y: 300 }, { x: 9, y: 302 });
    expect(preview).toBeNull();
    expect(get().b).toEqual({ ...b, x: b.x + 4, y: b.y + 2 });
  });

  it('parks a window beside a side without snapping it', async () => {
    const hook = renderHook(() => useWindowManager());
    const { id, get } = floating();
    const { b } = get();

    // The pointer stops 40px short of the side, the window flush against it.
    const preview = await dragBy(hook, id, { x: b.x + 40, y: 300 }, { x: 40, y: 300 });
    expect(preview).toBeNull();
    expect(get().b).toEqual({ ...b, x: 0 });
  });

  it('snaps a drop at the edge to the rectangle it previewed', async () => {
    const hook = renderHook(() => useWindowManager());
    const { id, get } = floating();

    const preview = await dragBy(hook, id, { x: 500, y: 300 }, { x: 4, y: 400 });
    expect(preview).toEqual({ x: 0, y: TB, w: window.innerWidth / 2, h: window.innerHeight - TB });
    expect(get().b).toEqual(preview);
  });

  it('drops the session when the window closes mid-drag', () => {
    const hook = renderHook(() => useWindowManager());
    const { id } = floating();
    act(() => { hook.result.current.act(id, 'dragStart'); });
    expect(hook.result.current.drag.activeId).toBe(id);
    act(() => { dispatch(actions.closeWindow(id)); });
    expect(hook.result.current.drag.activeId).toBeNull();
  });
});
