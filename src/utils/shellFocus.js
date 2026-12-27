/**
 * Where the keyboard goes when the shell, not the user, has to decide.
 *
 * Three jobs: land in a window or on the start screen, step between the
 * desktop's regions (F6), and never leave focus on <body> after the thing that
 * had it was closed, hidden or sent away.
 */

import { store } from '../kernel/index.js';
import { focusablesIn } from './focus.js';

const launcher = () => document.querySelector('[data-launcher="open"]:not([inert])');

const windowElement = (id) => [...document.querySelectorAll('[data-window-id]')]
  .find((el) => el.dataset.windowId === id);

/** The control each window was last on, so coming back returns there. */
const remembered = new WeakMap();

/** Note where the keyboard is inside a window. Chrome is not worth returning to. */
export function rememberFocus(windowEl, target) {
  if (target !== windowEl && target.closest?.('[data-window-body]')) remembered.set(windowEl, target);
}

/**
 * Give a window the keyboard: back to where it was, else the window itself,
 * which a screen reader announces by name and Tab enters from the top.
 *
 * `data-autofocus` marks the field an app takes the keyboard with as it opens.
 * One opened behind the start screen could not, so it gets it here instead.
 */
export function focusWindowElement(windowEl) {
  if (!windowEl) return false;
  if (windowEl.contains(document.activeElement)) return true;
  const last = remembered.get(windowEl) ?? windowEl.querySelector('[data-autofocus]');
  if (last?.isConnected && !last.disabled && windowEl.contains(last)) {
    last.focus({ preventScroll: true });
    if (document.activeElement === last) return true;
  }
  windowEl.focus({ preventScroll: true });
  return windowEl.contains(document.activeElement);
}

/** The start screen's board, or whichever of its screens is up. */
export function focusLauncher() {
  const root = launcher();
  if (!root) return false;
  if (root.contains(document.activeElement)) return true;
  // The screen being left is still in the document, inert, while it animates.
  const target = [...root.querySelectorAll('[data-app-row], [data-launcher-grid]')]
    .find((el) => !el.closest('[inert]'));
  target?.focus({ preventScroll: true });
  return root.contains(document.activeElement);
}

const startButton = () => document.querySelector('[data-taskbar] [data-start-button]');

/** The desktop itself: the start screen if up, else the focused window. */
export function focusDesktop() {
  if (focusLauncher()) return true;
  const { activeId } = store.getState();
  if (activeId && focusWindowElement(windowElement(activeId))) return true;
  const start = startButton();
  start?.focus({ preventScroll: true });
  return !!start;
}

/** True when nothing on screen holds the keyboard. */
export function focusIsLost() {
  const el = document.activeElement;
  return !el || el === document.body || !el.isConnected || !!el.closest('[inert]');
}

function focusTaskbar() {
  const bar = document.querySelector('[data-taskbar]');
  if (!bar) return false;
  const target = bar.querySelector('[data-taskbar-window][aria-current="true"]')
    ?? bar.querySelector('[data-workspace][aria-current="true"]')
    ?? focusablesIn(bar)[0];
  target?.focus({ preventScroll: true });
  return !!target;
}

function focusHiddenChip() {
  const chip = document.querySelector('[data-hidden-chip]');
  chip?.focus({ preventScroll: true });
  return !!chip;
}

/** F6 and Shift+F6: taskbar, desktop, hidden-window chip, and round again. */
export function cycleRegion(step = 1) {
  const regions = [
    {
      // In the focus view the chip sits in the taskbar, and is still its own region.
      has: () => !!document.activeElement?.closest('[data-taskbar]')
        && !document.activeElement.closest('[data-hidden-chip]'),
      go: focusTaskbar,
    },
    { has: () => !!document.activeElement?.closest('[data-desktop-area]'), go: focusDesktop },
    { has: () => !!document.activeElement?.closest('[data-hidden-chip]'), go: focusHiddenChip },
  ];
  const at = regions.findIndex((r) => r.has());
  for (let i = 1; i <= regions.length; i += 1) {
    // From nowhere, F6 starts at the taskbar and Shift+F6 at the far end.
    const from = at < 0 ? (step > 0 ? -1 : 0) : at;
    const next = ((from + step * i) % regions.length + regions.length) % regions.length;
    if (regions[next].go()) return;
  }
}

/** True for the moment a Tab press is moving focus. */
let tabbing = false;
export const isTabbing = () => tabbing;

/**
 * Watch for lost focus and Tab. Returns a cleanup.
 *
 * Only kernel changes trigger a rescue: a click on empty desktop also leaves
 * focus on <body>, and that one the user meant.
 */
export function watchShellFocus() {
  const onKeyDown = (e) => {
    if (e.key !== 'Tab') return;
    tabbing = true;
    setTimeout(() => { tabbing = false; }, 0);
  };
  window.addEventListener('keydown', onKeyDown, true);

  let timer = 0;
  let before = store.getState();
  const off = store.subscribe(() => {
    const state = store.getState();
    const moved = state.windows !== before.windows
      || state.launcherOpen !== before.launcherOpen
      || state.workspaces !== before.workspaces;
    before = state;
    if (!moved) return;
    clearTimeout(timer);
    // After React has committed and the new window has had its turn.
    timer = setTimeout(() => {
      // Focus still inside a start screen that has shut is as good as lost.
      const stale = !store.getState().launcherOpen && !!document.activeElement?.closest('[data-launcher]');
      if (stale || focusIsLost()) focusDesktop();
    }, 60);
  });

  return () => {
    off();
    clearTimeout(timer);
    window.removeEventListener('keydown', onKeyDown, true);
  };
}
