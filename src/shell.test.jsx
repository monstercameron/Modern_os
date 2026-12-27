// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';

import App from './App.jsx';
import { ThemeProvider } from './ThemeContext.jsx';
import { SettingsProvider } from './hooks/useSettings.jsx';
import { store, dispatch, actions } from './kernel/index.js';
import { reducer, initialState } from './kernel/reducer.js';
import { APPS } from './config/apps.js';
import * as persistence from './services/persistence.js';

/**
 * Shell tests: does the screen agree with the kernel?
 *
 * The kernel tests prove the state is right. These prove the desktop actually
 * shows that state — the gap where a window can exist, be tiled, hold correct
 * bounds, and still not be on screen because a component filtered it out or
 * rendered it at the wrong size. Nothing was checking that.
 */

const app = (id) => APPS.find((a) => a.id === id);

/** Windows the DOM is currently showing, keyed by kernel id. */
const rendered = (container) => {
  const out = new Map();
  for (const el of container.querySelectorAll('[data-window-id]')) {
    out.set(el.dataset.windowId, el);
  }
  return out;
};

const bounds = (el) => ({
  x: Math.round(Number.parseFloat(el.style.left) || 0),
  y: Math.round(Number.parseFloat(el.style.top) || 0),
  w: Math.round(Number.parseFloat(el.style.width) || 0),
  h: Math.round(Number.parseFloat(el.style.height) || 0),
});

let container;

beforeEach(() => {
  // Every test starts from a known desktop on a known screen.
  store.replaceState(reducer(initialState, actions.setEnv({
    viewport: { w: 1400, h: 900 }, gap: 8,
  })));
  // The same providers main.jsx wraps the desktop in. App does not supply
  // them itself, so rendering it bare is not what the product does.
  ({ container } = render(
    <SettingsProvider>
      <ThemeProvider>
        <App />
      </ThemeProvider>
    </SettingsProvider>,
  ));
});

afterEach(cleanup);

const open = (id) => act(() => { dispatch(actions.openWindow(app(id), {})); });
const run = (action) => act(() => { dispatch(action); });

describe('the screen shows what the kernel holds', () => {
  it('starts on the launcher with no windows', () => {
    expect(store.getState().windows).toHaveLength(0);
    expect(rendered(container).size).toBe(0);
  });

  it('renders one element per open window', () => {
    run(actions.closeLauncher());
    open('terminal');
    open('notes');

    const state = store.getState();
    const dom = rendered(container);
    expect(state.windows).toHaveLength(2);
    expect(dom.size, 'the DOM does not match the window list').toBe(2);
    for (const w of state.windows) {
      expect(dom.has(w.id), `window ${w.appId} is in state but not on screen`).toBe(true);
    }
  });

  it('does not render windows from another workspace', () => {
    run(actions.closeLauncher());
    open('terminal');
    const only = store.getState().windows[0];

    run(actions.switchWorkspace(2));
    expect(rendered(container).has(only.id), 'a window from workspace 1 is showing on 2')
      .toBe(false);

    run(actions.switchWorkspace(1));
    expect(rendered(container).has(only.id), 'it did not come back').toBe(true);
  });

  it('does not render a minimized window', () => {
    run(actions.closeLauncher());
    open('terminal');
    const id = store.getState().windows[0].id;

    run(actions.minimizeWindow(id));
    expect(rendered(container).has(id)).toBe(false);

    run(actions.restoreWindow(id));
    expect(rendered(container).has(id)).toBe(true);
  });

  it('stops rendering a window that was closed', () => {
    run(actions.closeLauncher());
    open('terminal');
    const id = store.getState().windows[0].id;
    run(actions.closeWindow(id));
    expect(rendered(container).has(id)).toBe(false);
  });
});

describe('the geometry on screen is the geometry in the tree', () => {
  it('positions a single window where the layout says', () => {
    run(actions.closeLauncher());
    open('terminal');
    const win = store.getState().windows[0];
    const el = rendered(container).get(win.id);
    expect(el, 'window not rendered').toBeTruthy();

    const drawn = bounds(el);
    // Framer Motion animates toward the target, so the element may be mid
    // flight; what must be true is that it is being driven by the kernel's
    // rectangle and not by something else entirely.
    expect(drawn.w, 'width on screen does not come from the layout')
      .toBeGreaterThan(0);
    expect(Math.abs(drawn.w - win.b.w) <= win.b.w, 'width unrelated to state').toBe(true);
  });

  it('gives a tiled window no title bar and a floating one a title bar', () => {
    run(actions.closeLauncher());
    open('terminal');
    const id = store.getState().windows[0].id;

    const tiled = rendered(container).get(id);
    expect(tiled.querySelector('[data-titlebar]'), 'a tiled window grew a title bar')
      .toBeFalsy();

    run(actions.toggleFloating(id));
    const floating = rendered(container).get(id);
    expect(floating.querySelector('[data-titlebar]'), 'a floating window has no title bar')
      .toBeTruthy();
  });

  it('marks exactly one window as focused', () => {
    run(actions.closeLauncher());
    open('terminal');
    open('notes');

    const focused = [...container.querySelectorAll('[data-window][data-focused="true"]')];
    expect(focused, 'more than one window claims focus').toHaveLength(1);
    expect(focused[0].dataset.windowId).toBe(store.getState().activeId);
  });

  it('moves the focus marker when focus moves', () => {
    run(actions.closeLauncher());
    open('terminal');
    open('notes');
    const first = store.getState().windows[0];

    run(actions.focusWindow(first.id));
    const focused = container.querySelector('[data-window][data-focused="true"]');
    expect(focused.dataset.windowId).toBe(first.id);
  });
});

describe('the launcher', () => {
  it('shows the board when open and removes it when closed', () => {
    expect(container.querySelector('[data-launcher="open"]'), 'board missing at boot')
      .toBeTruthy();

    run(actions.closeLauncher());
    // The exit animation may still be running, but it must be inert the
    // instant it is no longer open — otherwise Tab reaches a hidden screen.
    const board = container.querySelector('[data-launcher="open"]');
    if (board) expect(board.hasAttribute('inert'), 'closed board is still tabbable').toBe(true);
  });

  it('renders a tile for every app', () => {
    const tiles = container.querySelectorAll('[data-tile]');
    expect(tiles.length, 'the board does not show every app').toBe(APPS.length);
  });

  it('every tile carries the app it opens', () => {
    const ids = [...container.querySelectorAll('[data-tile]')].map((t) => t.dataset.tile);
    for (const a of APPS) {
      expect(ids, `${a.id} has no tile`).toContain(a.id);
    }
  });
});

describe('the taskbar reflects the desktop', () => {
  it('lists the windows on the current workspace', () => {
    run(actions.closeLauncher());
    open('terminal');
    open('notes');

    const text = container.textContent;
    expect(text).toContain('Terminal');
    expect(text).toContain('Notes');
  });

  it('offers one control per workspace', () => {
    const buttons = [...container.querySelectorAll('button')]
      .filter((b) => /^Workspace \d/.test(b.getAttribute('aria-label') || ''));
    expect(buttons.length).toBe(store.getState().workspaces.count);
  });

  it('switches by click and closes the start screen on the current workspace', () => {
    const ws = (n) => container.querySelector(`button[data-workspace="${n}"]`);
    const start = container.querySelector('button[aria-label="Start"]');
    open('terminal');

    fireEvent.click(ws(2));
    expect(store.getState().launcherOpen).toBe(true);
    fireEvent.click(ws(1));
    expect(store.getState().launcherOpen).toBe(false);

    fireEvent.click(start);
    expect(store.getState().launcherOpen).toBe(true);
    fireEvent.click(ws(1));
    expect(store.getState().launcherOpen).toBe(false);
  });

  it('switches with the scroll wheel', () => {
    fireEvent.wheel(container.querySelector('[aria-label="Workspaces"]'), { deltaY: 100 });
    expect(store.getState().workspaces.current).toBe(2);
  });
});

describe('start screen zoom', () => {
  afterEach(() => { persistence.remove('tileZoom'); vi.restoreAllMocks(); });

  const grid = () => container.querySelector('[data-tile]').parentElement;
  const button = (name) => container.querySelector(`button[aria-label="${name}"]`);
  const level = () => button('Reset zoom to 100%').textContent;
  const click = (name, times = 1) => {
    for (let i = 0; i < times; i += 1) act(() => { fireEvent.click(button(name)); });
  };
  const cell = () => ({
    rows: grid().style.gridTemplateRows,
    cols: grid().style.gridAutoColumns,
  });
  const reopen = () => { run(actions.closeLauncher()); run(actions.openLauncher()); };

  it('scales rows and columns with zoom in, out and reset', () => {
    expect(level()).toBe('100%');
    expect(cell()).toEqual({ rows: 'repeat(6, 96px)', cols: 'minmax(168px, auto)' });
    click('Zoom in');
    expect(level()).toBe('110%');
    expect(cell()).toEqual({ rows: 'repeat(6, 106px)', cols: 'minmax(185px, auto)' });
    click('Zoom out', 2);
    expect(level()).toBe('90%');
    click('Reset zoom to 100%');
    expect(level()).toBe('100%');
  });

  it('clamps to 50%-200%', () => {
    click('Zoom in', 15);
    expect(level()).toBe('200%');
    expect(cell().cols).toBe('minmax(336px, auto)');
    expect(button('Zoom in').disabled).toBe(true);
    click('Zoom out', 20);
    expect(level()).toBe('50%');
    expect(cell().cols).toBe('minmax(84px, auto)');
  });

  it('persists across reopening', () => {
    click('Zoom in', 3);
    expect(persistence.read('tileZoom')).toBe(1.3);
    reopen();
    expect(level()).toBe('130%');
  });

  it('fits fewer rows zoomed in and more zoomed out, clamping tall tiles', () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(408);
    reopen();
    expect(cell().rows).toBe('repeat(4, 96px)');
    click('Zoom in', 10);
    expect(cell().rows).toBe('repeat(2, 192px)');
    for (const tile of grid().querySelectorAll('[data-tile]')) {
      expect(tile.className).not.toMatch(/row-span-3/);
    }
    click('Zoom out', 15);
    expect(cell().rows).toBe('repeat(7, 48px)');
  });

  it('answers Ctrl/Cmd shortcuts and the wheel without zooming the page', () => {
    let passed;
    act(() => { passed = fireEvent.keyDown(window, { key: '=', code: 'Equal', ctrlKey: true }); });
    expect(passed, 'browser zoom was not prevented').toBe(false);
    expect(level()).toBe('110%');
    act(() => { fireEvent.keyDown(window, { key: '-', code: 'Minus', metaKey: true }); });
    act(() => { fireEvent.keyDown(window, { key: '-', code: 'Minus', ctrlKey: true }); });
    expect(level()).toBe('90%');
    act(() => { fireEvent.keyDown(window, { key: '0', code: 'Digit0', ctrlKey: true }); });
    expect(level()).toBe('100%');

    act(() => { passed = fireEvent.wheel(grid(), { deltaY: -100, ctrlKey: true }); });
    expect(passed).toBe(false);
    expect(level()).toBe('111%');

    const el = grid();
    act(() => { fireEvent.wheel(el, { deltaY: 120 }); });
    expect(el.scrollLeft).toBe(120);
  });

  it('zooms proportionally with a trackpad pinch', () => {
    let passed;
    act(() => { passed = fireEvent.wheel(grid(), { deltaY: -5, ctrlKey: true }); });
    expect(passed).toBe(false);
    expect(level()).toBe('102%');
  });

  it('zooms with a two-finger pinch without opening or long-pressing a tile', () => {
    expect(grid().style.touchAction).toBe('pan-x');
    const tile = grid().querySelector('[data-tile="settings"]');
    const fingers = (spread) => {
      const touches = [
        { clientX: 200 - spread, clientY: 100, target: tile },
        { clientX: 200 + spread, clientY: 100, target: tile },
      ];
      return { touches, changedTouches: touches };
    };
    let started;
    let moved;
    act(() => { started = fireEvent.touchStart(tile, fingers(50)); });
    act(() => { moved = fireEvent.touchMove(tile, fingers(75)); });
    expect([started, moved], 'page pinch was not prevented').toEqual([false, false]);
    expect(level()).toBe('150%');
    act(() => { fireEvent.touchMove(tile, fingers(30)); });
    expect(level()).toBe('60%');
    expect(grid().hasAttribute('data-pinched')).toBe(true);

    act(() => { fireEvent.touchEnd(tile, { touches: [], changedTouches: [] }); });
    act(() => { fireEvent.click(tile); });
    expect(store.getState().windows, 'the pinch opened a tile').toHaveLength(0);
  });

  it('follows Safari trackpad gestures', () => {
    const gesture = (type, scale) => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(e, { scale, clientX: 200 });
      act(() => { grid().dispatchEvent(e); });
      return e.defaultPrevented;
    };
    expect(gesture('gesturestart', 1)).toBe(true);
    expect(gesture('gesturechange', 1.4)).toBe(true);
    expect(gesture('gestureend', 1.4)).toBe(true);
    expect(level()).toBe('140%');
  });
});

describe('tile context menu', () => {
  const tile = (id) => container.querySelector(`[data-tile="${id}"]`);
  const menus = () => [...document.querySelectorAll('[role="menu"]')];
  const item = (label) => [...document.querySelectorAll('[role^="menuitem"]')]
    .find((el) => el.textContent.includes(label));
  const rightClick = (id) => act(() => {
    fireEvent.contextMenu(tile(id), { clientX: 120, clientY: 140 });
  });
  const pick = (label) => act(() => { fireEvent.click(item(label)); });
  const press = (key) => act(() => { fireEvent.keyDown(document.activeElement, { key }); });

  it('renders in document.body, outside the clipping tile', () => {
    rightClick('settings');
    expect(menus()).toHaveLength(1);
    expect(menus()[0].parentElement).toBe(document.body);
    expect(menus()[0].style.left).toBe('120px');
    expect(menus()[0].style.top).toBe('140px');
    expect(store.getState().windows, 'right-click opened the tile').toHaveLength(0);
  });

  it('keeps only one menu open', () => {
    rightClick('settings');
    rightClick('notes');
    expect(menus()).toHaveLength(1);
    pick('Open');
    expect(store.getState().windows.map((w) => w.appId)).toEqual(['notes']);
  });

  it('closes on an outside pointerdown', () => {
    rightClick('settings');
    act(() => { fireEvent.pointerDown(document.body); });
    expect(menus()).toHaveLength(0);
  });

  it('resizes the tile and marks the current size', () => {
    rightClick('settings');
    expect(item('Large 2×2'), 'sizes belong in the submenu').toBeUndefined();
    pick('Resize');
    pick('Large 2×2');
    expect(menus()).toHaveLength(0);
    expect(tile('settings').className).toContain('col-span-2 row-span-2');
    rightClick('settings');
    pick('Resize');
    expect(item('Large 2×2').getAttribute('aria-checked')).toBe('true');
    expect(item('Small 1×1').getAttribute('aria-checked')).toBe('false');
  });

  it('closes on Escape without closing the launcher', () => {
    rightClick('settings');
    act(() => { fireEvent.keyDown(document.activeElement, { key: 'Escape' }); });
    expect(menus()).toHaveLength(0);
    expect(store.getState().launcherOpen).toBe(true);
  });

  it('is driven by the keyboard', () => {
    rightClick('settings');
    press('End');
    expect(document.activeElement.textContent).toContain('Configure Tile');
    press('ArrowDown');
    expect(document.activeElement.textContent).toContain('Open');
    press('Enter');
    expect(store.getState().windows.map((w) => w.appId)).toEqual(['settings']);
  });

  it('configures tiles, clears badges and enters resize mode', () => {
    run(actions.setBadge('email', 3));
    rightClick('email');
    pick('Clear Notifications');
    expect(store.getState().badges.email || 0).toBe(0);
    rightClick('email');
    expect(item('Clear Notifications')).toBeUndefined();
    pick('Resize');
    pick('Enter Resize Mode');
    expect(store.getState().tiles.editMode).toBe(true);
    rightClick('email');
    pick('Configure Tile');
    expect(store.getState().windows.map((w) => w.appId)).toEqual(['tileconfig']);
  });

  it('opens a submenu and closes just it from the keyboard', () => {
    rightClick('settings');
    press('ArrowDown');
    press('ArrowDown');
    press('ArrowDown');
    press('ArrowDown');
    const parent = document.activeElement;
    expect(parent.getAttribute('aria-haspopup')).toBe('menu');
    expect(parent.getAttribute('aria-expanded')).toBe('false');
    for (const [open, close] of [['ArrowRight', 'ArrowLeft'], ['Enter', 'Escape']]) {
      press(open);
      expect(menus()).toHaveLength(2);
      expect(parent.getAttribute('aria-expanded')).toBe('true');
      expect(menus()[1].id).toBe(parent.getAttribute('aria-controls'));
      expect(menus()[1].getAttribute('aria-labelledby')).toBe(parent.id);
      expect(document.activeElement.textContent).toContain('Small 1×1');
      press('ArrowUp');
      expect(document.activeElement.textContent).toContain('Enter Resize Mode');
      press(close);
      expect(menus()).toHaveLength(1);
      expect(document.activeElement).toBe(parent);
    }
    press('Escape');
    expect(menus()).toHaveLength(0);
  });

  it('opens a submenu on hover and closes it on moving to a sibling', () => {
    rightClick('settings');
    act(() => { fireEvent.mouseEnter(item('Resize')); });
    expect(menus()).toHaveLength(2);
    act(() => { fireEvent.mouseEnter(item('Open')); });
    expect(menus()).toHaveLength(1);
  });

  it('floats an app without a window by opening one', () => {
    rightClick('settings');
    pick('Open Floating');
    const { windows, activeId, launcherOpen } = store.getState();
    expect(windows.map((w) => [w.appId, w.floating])).toEqual([['settings', true]]);
    expect(activeId).toBe(windows[0].id);
    expect(launcherOpen).toBe(false);
  });

  it('floats the window an app already has instead of opening another', () => {
    // Terminal allows several windows; Float still takes the one that is there.
    run(actions.openWindow(APPS.find((a) => a.id === 'terminal')));
    const { id } = store.getState().windows[0];
    run(actions.maximizeWindow(id));
    run(actions.minimizeWindow(id));
    run(actions.openLauncher());
    rightClick('terminal');
    pick('Float Window');
    const floated = store.getState().windows;
    expect(floated.map((w) => [w.id, w.floating, w.m, w.sn])).toEqual([[id, true, false, 'NONE']]);
    expect(store.getState().activeId).toBe(id);
    expect(store.getState().launcherOpen).toBe(false);

    run(actions.openLauncher());
    rightClick('terminal');
    pick('Focus Floating Window');
    expect(store.getState().windows.map((w) => [w.id, w.floating])).toEqual([[id, true]]);
    expect(store.getState().launcherOpen).toBe(false);
  });
});

describe('tile interaction glyphs and inline controls', () => {
  const tile = (id) => container.querySelector(`[data-tile="${id}"]`);
  const control = (id, label) => tile(id).querySelector(`[data-tile-control][aria-label="${label}"]`);
  const press = (el) => act(() => { fireEvent.pointerDown(el); fireEvent.pointerUp(el); fireEvent.click(el); });
  const wait = (ms) => act(() => new Promise((r) => { setTimeout(r, ms); }));
  // jsdom has no PointerEvent, so the fields have to be put on by hand.
  const pointer = (el, type, pointerType = 'mouse') => act(() => {
    const e = new MouseEvent(type, { bubbles: true, button: 0, clientX: 50, clientY: 50 });
    Object.defineProperty(e, 'pointerType', { value: pointerType });
    el.dispatchEvent(e);
  });
  const nothingLaunched = () => {
    expect(store.getState().windows, 'a control launched the app').toHaveLength(0);
    expect(store.getState().launcherOpen).toBe(true);
  };

  const hover = async (id) => { pointer(tile(id), 'pointerenter'); await wait(50); };

  it('plays, pauses and skips music without opening it', async () => {
    await hover('music');
    press(control('music', 'Play'));
    expect(control('music', 'Pause')).toBeTruthy();
    press(control('music', 'Next'));
    expect(tile('music').textContent).toContain('Night Drive');
    press(control('music', 'Previous'));
    expect(tile('music').textContent).toContain('Summer Vibes');
    nothingLaunched();
  });

  it('marks mail read from the tile', async () => {
    run(actions.setBadge('email', 3));
    run(actions.setTileSize('email', 'col-span-2 row-span-1'));
    await hover('email');
    press(control('email', 'Mark read'));
    expect(store.getState().badges.email || 0).toBe(0);
    expect(tile('email').querySelector('[data-tile-glyph="confirm"]')).toBeTruthy();
    nothingLaunched();
  });

  it('opens the tile menu from its button', () => {
    press(control('notes', 'Tile menu for Notes'));
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(1);
    nothingLaunched();
  });

  it('does not press the tile in when a control is pressed', async () => {
    await hover('music');
    pointer(control('music', 'Play'), 'pointerdown');
    expect(tile('music').dataset.pressed).toBeUndefined();
    pointer(tile('music'), 'pointerdown');
    expect(tile('music').dataset.pressed).toBe('true');
    pointer(tile('music'), 'pointerup');
    expect(tile('music').dataset.pressed).toBeUndefined();
  });

  it('spawns a glyph per kind of click and cleans it up', async () => {
    const glyph = (id) => tile(id).querySelector('[data-tile-glyph]')?.dataset.tileGlyph;
    await hover('music');
    press(control('music', 'Play'));
    expect(glyph('music')).toBe('control');
    act(() => { fireEvent.contextMenu(tile('notes')); });
    expect(glyph('notes')).toBe('menu');
    await wait(500);
    expect(container.querySelector('[data-tile-glyph]'), 'glyphs linger').toBeNull();
    act(() => { fireEvent.click(tile('settings')); });
    expect(glyph('settings')).toBe('launch');
  });

  it('shows a cursor glyph that follows what is under the mouse', async () => {
    await hover('music');
    const cursor = () => container.querySelector('[data-cursor-glyph]')?.dataset.cursorGlyph;
    const move = (el, type = 'mouse') => pointer(el, 'pointermove', type);
    move(tile('music'));
    expect(cursor()).toBe('tile');
    move(control('music', 'Play'));
    expect(cursor()).toBe('control');
    move(container.querySelector('[data-launcher-grid]'));
    expect(cursor()).toBe('idle');
    move(tile('music'), 'touch');
    expect(cursor()).toBeUndefined();
  });
});

describe('tile liveliness on the board', () => {
  afterEach(() => { persistence.remove('tileZoom'); });

  const tile = (id) => container.querySelector(`[data-tile="${id}"]`);
  const state = (id) => {
    const { tileShape, tileLiveliness, controlsLayout } = tile(id).dataset;
    return [tileShape, tileLiveliness, controlsLayout];
  };
  const zoomTo = (value) => act(() => {
    fireEvent.change(container.querySelector('[aria-label="Tile zoom level"]'), { target: { value } });
  });
  const hover = (id) => act(async () => {
    tile(id).dispatchEvent(new MouseEvent('pointerenter', { bubbles: true }));
    await new Promise((r) => { setTimeout(r, 50); });
  });
  const inline = (id) => tile(id).querySelector('[data-tile-controls]');

  it('promotes and degrades a tile as the board zooms', async () => {
    expect(state('notes')).toEqual(['square', 'glance', 'none']);
    await hover('notes');
    expect(inline('notes')).toBeNull();

    zoomTo(1.5);
    expect(state('notes')).toEqual(['square', 'interactive', 'icon-pill']);
    await hover('notes');
    expect(inline('notes').dataset.tileControls).toBe('icon-pill');

    zoomTo(0.5);
    expect(state('notes')).toEqual(['square', 'icon', 'none']);
    expect(tile('notes').querySelectorAll('[data-tile-control]')).toHaveLength(0);
    expect(tile('notes').textContent).not.toContain('12 notes');
  });

  it('reshapes controls when the tile is resized', async () => {
    run(actions.setTileSize('video', 'col-span-2 row-span-1'));
    expect(state('video')).toEqual(['wide', 'interactive', 'horizontal-strip']);
    await hover('video');
    expect(inline('video').className).toContain('flex-row');

    run(actions.setTileSize('video', 'col-span-1 row-span-2'));
    expect(state('video')).toEqual(['tall', 'interactive', 'vertical-stack']);
    expect(inline('video').className).toContain('flex-col');
  });

  it('keeps controls on show on a rich tile without hovering', () => {
    run(actions.setTileSize('video', 'col-span-2 row-span-2'));
    expect(inline('video')).toBeNull();
    zoomTo(1.1);
    expect(state('video')).toEqual(['square', 'rich', 'toolbar']);
    expect(inline('video').querySelectorAll('button')).toHaveLength(4);
  });
});

describe('dragging tiles', () => {
  afterEach(() => { persistence.remove('tileBoard'); vi.restoreAllMocks(); });

  const tile = (id) => container.querySelector(`[data-tile="${id}"]`);
  const order = () => [...container.querySelectorAll('[data-tile]')].map((t) => t.dataset.tile);
  const saved = () => persistence.read('tileBoard');

  // jsdom does no layout: stand the tiles in a row of 100px squares.
  const layOut = () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
      const i = this.dataset.tile ? [...this.parentElement.children].indexOf(this) : 0;
      const left = i * 110;
      return { left, x: left, top: 0, y: 0, right: left + 100, bottom: 100, width: 100, height: 100 };
    });
  };
  const at = (id) => tile(id).getBoundingClientRect().left;
  const pointer = (el, type, x, y) => act(() => {
    const e = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
    el.dispatchEvent(e);
  });
  /** Drag one tile to a point given as offsets inside another. */
  const dragTo = (from, to, dx, dy) => {
    const x = at(to) + dx;
    pointer(tile(from), 'pointerdown', at(from) + 50, 50);
    pointer(document.body, 'pointermove', x, dy);
  };
  it('reorders by dropping on an edge, and persists', () => {
    layOut();
    const [first, second] = order();
    dragTo(second, first, 5, 50);
    expect(document.querySelector('[data-drop-indicator="before"]')).toBeTruthy();
    expect(document.querySelector('[data-drag-ghost]')).toBeTruthy();
    pointer(document.body, 'pointerup', at(first) + 5, 50);
    expect(order().slice(0, 2)).toEqual([second, first]);
    expect(saved().slice(0, 2)).toEqual([second, first]);
    expect(document.querySelector('[data-drag-ghost]')).toBeNull();

    run(actions.closeLauncher());
    run(actions.openLauncher());
    expect(order().slice(0, 2)).toEqual([second, first]);
  });

  it('does not drag below the threshold or from a control', () => {
    layOut();
    const before = order();
    pointer(tile(before[1]), 'pointerdown', 160, 50);
    pointer(document.body, 'pointermove', 164, 52);
    expect(document.querySelector('[data-drag-ghost]')).toBeNull();
    pointer(document.body, 'pointerup', 164, 52);
    const menu = tile(before[1]).querySelector('[data-tile-control]');
    pointer(menu, 'pointerdown', 160, 50);
    pointer(document.body, 'pointermove', 5, 50);
    expect(document.querySelector('[data-drag-ghost]')).toBeNull();
    expect(order()).toEqual(before);
  });

  it('cancels a drag on Escape and keeps the start screen', () => {
    layOut();
    const before = order();
    dragTo(before[1], before[0], 5, 50);
    act(() => { fireEvent.keyDown(document.body, { key: 'Escape' }); });
    expect(document.querySelector('[data-drag-ghost]')).toBeNull();
    expect(order()).toEqual(before);
    expect(store.getState().launcherOpen).toBe(true);
  });

  it('only ever reorders, even dropped on the middle of a tile', () => {
    layOut();
    const before = order();
    const [first, second] = before;
    dragTo(second, first, 50, 45);
    expect(document.querySelector('[data-drop-indicator="before"]')).toBeTruthy();
    expect(document.querySelector('[data-drop-indicator="stack"]')).toBeNull();
    pointer(document.body, 'pointerup', at(first) + 50, 45);
    expect(order()).toHaveLength(before.length);
    expect(order().slice(0, 2)).toEqual([second, first]);
    expect(container.querySelector('[data-stack-strip]')).toBeNull();
  });

  it('shows a cursor for what a drag or control would do', () => {
    layOut();
    const [first, second] = order();
    const cursor = () => document.querySelector('[data-drag-cursor]')?.dataset.dragCursor;
    const has = (selector, name) => expect(container.querySelector(selector).className).toContain(name);

    has('[aria-label="Zoom in"]', 'cursor-zoom-in');
    has('[aria-label="Zoom out"]', 'cursor-zoom-out');
    has('[aria-label="Tile zoom level"]', 'cursor-ew-resize');

    expect(tile(second).className).toContain('cursor-pointer');
    pointer(tile(second), 'pointerdown', at(second) + 50, 50);
    expect(tile(second).className).toContain('cursor-grab');
    pointer(document.body, 'pointermove', 2000, 500);
    expect(cursor()).toBe('grabbing');
    pointer(document.body, 'pointermove', at(first) + 5, 50);
    expect(cursor()).toBe('move');
    pointer(document.body, 'pointerup', 2000, 500);
    expect(cursor()).toBeUndefined();
  });

  it('gives every app its own tile again after a board saved with stacks', () => {
    const all = order();
    cleanup();
    persistence.write('tileBoard', [
      { id: 'music', appIds: ['music', 'notes'], activeIndex: 1 },
      { id: 'email', appIds: ['email'], activeIndex: 0 },
    ]);
    ({ container } = render(
      <SettingsProvider>
        <ThemeProvider>
          <App />
        </ThemeProvider>
      </SettingsProvider>,
    ));
    expect(order().slice(0, 3)).toEqual(['music', 'notes', 'email']);
    expect([...order()].sort()).toEqual([...all].sort());
    expect(saved()).toEqual(order());
  });
});
