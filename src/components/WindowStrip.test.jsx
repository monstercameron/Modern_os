// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';

import App from '../App.jsx';
import { ThemeProvider } from '../ThemeContext.jsx';
import { SettingsProvider } from '../hooks/useSettings.jsx';
import { store, dispatch, actions } from '../kernel/index.js';
import { reducer, initialState } from '../kernel/reducer.js';
import { APPS } from '../config/apps.js';
import { pickUp, carryOver, letGo } from '../features/wm/carry.js';
import { FOLD_QUERY } from '../features/workspaces/WorkspaceSwitcher.jsx';

/*
 * jsdom lays nothing out, so the strip is given a size: a named button is 100px,
 * an icon 30px, 4px between them, and each arrow takes 20px of the room.
 */
let room = 1000;
let scrolled = 0;

const isView = (el) => el.classList?.contains('taskbar-strip-view');
const step = (view) => (view.parentElement.dataset.fit === 'icons' ? 34 : 104);
const viewWidth = (view) => (view.parentElement.dataset.overflow === 'true' ? room - 40 : room);
const fullWidth = (view) => Math.max(viewWidth(view), view.children.length * step(view) - 4);
const box = (left, width) => ({
  left, right: left + width, width, top: 0, bottom: 30, height: 30, x: left, y: 0,
});

const patched = [];
function patch(proto, name, descriptor) {
  patched.push([proto, name, Object.getOwnPropertyDescriptor(proto, name)]);
  Object.defineProperty(proto, name, { configurable: true, ...descriptor });
}

beforeEach(() => {
  room = 1000;
  scrolled = 0;
  patch(Element.prototype, 'clientWidth', { get() { return isView(this) ? viewWidth(this) : 0; } });
  patch(Element.prototype, 'scrollWidth', { get() { return isView(this) ? fullWidth(this) : 0; } });
  patch(Element.prototype, 'scrollLeft', {
    get() { return isView(this) ? scrolled : 0; },
    set(to) {
      if (isView(this)) scrolled = Math.max(0, Math.min(to, fullWidth(this) - viewWidth(this)));
    },
  });
  const plain = Element.prototype.getBoundingClientRect;
  patch(Element.prototype, 'getBoundingClientRect', {
    writable: true,
    value() {
      if (isView(this)) return box(0, viewWidth(this));
      const view = this.parentElement;
      if (view && isView(view)) {
        const at = [...view.children].indexOf(this);
        return box(at * step(view) - scrolled, step(view) - 4);
      }
      return plain.call(this);
    },
  });
});

let container;

const mount = () => {
  store.replaceState(reducer(initialState, actions.setEnv({
    viewport: { w: 1400, h: 900 }, gap: 8,
  })));
  ({ container } = render(
    <SettingsProvider>
      <ThemeProvider>
        <App />
      </ThemeProvider>
    </SettingsProvider>,
  ));
};

afterEach(() => {
  cleanup();
  for (const [proto, name, was] of patched.splice(0).reverse()) {
    if (was) Object.defineProperty(proto, name, was);
    else delete proto[name];
  }
  vi.restoreAllMocks();
  localStorage.clear();
});

const $ = (selector) => container.querySelector(selector);
const $$ = (selector) => [...container.querySelectorAll(selector)];
const run = (action) => act(() => { dispatch(action); });
const strip = () => $('[data-window-strip]');
const view = () => $('.taskbar-strip-view');
const pills = () => $$('[data-taskbar-window]');
const arrow = (way) => $(`[data-strip-scroll="${way}"]`);

/** Open windows until there are this many, one app each. */
const open = (count) => {
  run(actions.closeLauncher());
  for (const app of APPS.slice(store.getState().windows.length, count)) {
    run(actions.openWindow(app, {}));
  }
};

describe('the window list takes what the two ends leave', () => {
  beforeEach(mount);

  it('sits between the ends, so it cannot push either of them', () => {
    open(3);
    const bar = $('[data-taskbar]');
    expect([...bar.children]).toEqual([$('[data-taskbar-start]'), strip(), $('[data-taskbar-end]')]);
    expect(pills()).toHaveLength(3);
    expect(pills().every((pill) => view().contains(pill))).toBe(true);
    expect($('[data-taskbar-start] [data-start-button]')).not.toBeNull();
    expect($('[data-taskbar-start] [data-workspace="5"]')).not.toBeNull();
    expect($('[data-taskbar-start] [data-save-layout]')).not.toBeNull();
    expect($('[data-taskbar-end] [data-agent-toggle]')).not.toBeNull();
    expect($('[data-taskbar-end] button[title="Quick Settings"]')).not.toBeNull();
  });

  it('shows names while they fit, then icons, then icons that scroll', () => {
    open(3);
    expect(strip().dataset.fit).toBe('labels');
    expect(strip().dataset.overflow).toBe('false');

    open(15);
    expect(pills()).toHaveLength(15);
    expect(strip().dataset.fit).toBe('icons');
    expect(strip().dataset.overflow).toBe('false');

    open(35);
    expect(pills()).toHaveLength(35);
    expect(strip().dataset.fit).toBe('icons');
    expect(strip().dataset.overflow).toBe('true');
  });

  it('goes back to names once there is room again', () => {
    open(15);
    expect(strip().dataset.fit).toBe('icons');
    for (const w of store.getState().windows.slice(3)) run(actions.closeWindow(w.id));
    expect(strip().dataset.fit).toBe('labels');
  });

  it('keeps each button named and its state readable as an icon', () => {
    open(15);
    const [first] = store.getState().windows;
    run(actions.minimizeWindow(first.id));

    const hidden = pills()[0];
    expect(hidden.dataset.state).toBe('minimized');
    expect(hidden.getAttribute('aria-label')).toBe(`${first.t}, hidden`);
    expect(hidden.title).toContain(first.t);

    const shown = pills()[1];
    expect(shown.querySelector('.taskbar-window-name').textContent).toBe(store.getState().windows[1].t);
    expect(shown.querySelector('svg')).not.toBeNull();
    expect(shown.title.startsWith(store.getState().windows[1].t)).toBe(true);
    expect($$('[data-taskbar-window][aria-current="true"]')).toHaveLength(1);
  });

  it('uses icons however much room there is when labels are turned off', () => {
    cleanup();
    localStorage.setItem('metro_os_settings', JSON.stringify({ layout: { showLabels: false } }));
    mount();
    open(2);
    expect(strip().dataset.fit).toBe('icons');
  });
});

describe('scrolling the window list', () => {
  beforeEach(() => {
    room = 300;
    mount();
    open(20);
  });

  it('turns an up-and-down wheel into a sideways scroll', () => {
    scrolled = 100;
    const more = fireEvent.wheel(view(), { deltaY: 60 });
    expect(scrolled).toBe(160);
    expect(more, 'the page was left to scroll as well').toBe(false);
    fireEvent.wheel(view(), { deltaY: -3, deltaMode: 1 });
    expect(scrolled).toBe(112);
  });

  it('has an arrow each way, which says when there is no further to go', () => {
    scrolled = 0;
    fireEvent.scroll(view());
    expect(arrow('back').getAttribute('aria-disabled')).toBe('true');
    expect(arrow('on').getAttribute('aria-disabled')).toBe('false');

    const by = vi.fn();
    view().scrollBy = by;
    fireEvent.click(arrow('back'));
    expect(by).not.toHaveBeenCalled();
    fireEvent.click(arrow('on'));
    expect(by.mock.calls[0][0].left).toBeGreaterThan(0);

    scrolled = view().scrollWidth - view().clientWidth;
    fireEvent.scroll(view());
    expect(arrow('on').getAttribute('aria-disabled')).toBe('true');
    expect(arrow('back').getAttribute('aria-disabled')).toBe('false');
  });

  it('brings the focused window into view', () => {
    const { windows } = store.getState();
    run(actions.focusWindow(windows[0].id));
    expect(scrolled).toBeLessThanOrEqual(2);
    run(actions.focusWindow(windows.at(-1).id));
    const last = pills().at(-1).getBoundingClientRect();
    expect(last.left).toBeGreaterThanOrEqual(0);
    expect(last.right).toBeLessThanOrEqual(view().clientWidth);
  });

  it('keeps a button under the pointer when pressing it hides its window', () => {
    const { activeId } = store.getState();
    const at = scrolled;
    expect(at).toBeGreaterThan(0);
    act(() => { fireEvent.click($(`[data-taskbar-window="${activeId}"]`)); });
    expect(store.getState().windows.find((w) => w.id === activeId).m).toBe(true);
    expect(scrolled).toBe(at);
  });

  it('steps from button to button with the arrow keys, past the scroll arrows', () => {
    patch(Element.prototype, 'getClientRects', { writable: true, value: () => [box(0, 10)] });
    patch(HTMLElement.prototype, 'offsetParent', { get() { return this.parentElement; } });
    const rect = Element.prototype.getBoundingClientRect;
    patch(Element.prototype, 'getBoundingClientRect', {
      writable: true,
      value() {
        const r = rect.call(this);
        return r.width ? r : box(0, 24);
      },
    });
    act(() => { $('[data-save-layout]').focus(); });
    fireEvent.keyDown(document.activeElement, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(pills()[0]);
    fireEvent.keyDown(document.activeElement, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe($('[data-save-layout]'));
  });
});

describe('the workspaces on a phone', () => {
  const cells = () => $$('[data-workspace]').map((el) => Number(el.dataset.workspace));
  const cell = (n) => $(`[data-workspace="${n}"]`);

  beforeEach(() => {
    const real = window.matchMedia;
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => (
      query === FOLD_QUERY ? { ...real(query), matches: true } : real(query)
    ));
    mount();
    open(2);
  });

  afterEach(() => act(() => { letGo(); }));

  it('folds to the current one, which unfolds the rest', () => {
    expect(cells()).toEqual([1]);
    expect(cell(1).getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(cell(1));
    expect(cells()).toEqual([1, 2, 3, 4, 5]);
    expect(store.getState().launcherOpen, 'unfolding is not switching').toBe(false);

    act(() => { fireEvent.click(cell(3)); });
    expect(store.getState().workspaces.current).toBe(3);
    expect(cells()).toEqual([3]);
  });

  it('folds again on Escape or a press elsewhere', () => {
    fireEvent.click(cell(1));
    act(() => { fireEvent.keyDown(window, { key: 'Escape' }); });
    expect(cells()).toEqual([1]);

    fireEvent.click(cell(1));
    act(() => { fireEvent.pointerDown(view()); });
    expect(cells()).toEqual([1]);
  });

  it('unfolds while a dragged window is over the bar', () => {
    const [first] = store.getState().windows;
    act(() => { pickUp(first.id); carryOver({ x: 200, y: 300 }); });
    expect(cells()).toEqual([1]);
    act(() => { carryOver({ x: 200, y: 10 }); });
    expect(cells()).toEqual([1, 2, 3, 4, 5]);
    act(() => { carryOver({ x: 200, y: 300 }); });
    expect(cells()).toEqual([1]);
  });
});
