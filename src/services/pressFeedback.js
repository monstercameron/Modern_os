/**
 * Press feedback for everything that can be tapped or clicked, after Windows 8.
 *
 * One set of window listeners serves the whole shell, so a new control gets it
 * without asking: a button, a role="button", a tab, an option, a menu item, a
 * checkbox or anything marked cursor-pointer or data-press. data-press="none"
 * opts out. Start screen tiles are left to their own tilt (pressTilt.js).
 *
 * The press is WinJS's pointerDown and pointerUp:
 * https://github.com/winjs/winjs/blob/master/src/js/WinJS/Animations.js
 *
 * It animates `scale`, added on top of whatever the element already has, so it
 * composes with framer-motion's `transform` and with hover scales, and leaves
 * nothing behind that could become a containing block for a fixed menu. The
 * matching highlight, and the other looks, are in press.css.
 */

export const PRESS = {
  duration: 167,
  easing: 'cubic-bezier(0.1, 0.9, 0.2, 1)',
  scale: 0.975,
};

/** A tap can be over in a few ms; the press is still held long enough to see. */
const MIN_HOLD_MS = 90;

/** How far a drag handle's pointer travels before it is a drag, not a click. */
const DRAG_SLOP = 4;

const CHOICE = 'input[type="checkbox"], input[type="radio"]';

const PRESSABLE = [
  'button', '[role="button"]', '[role^="menuitem"]', '[role="tab"]', '[role="option"]',
  '[role="switch"]', 'summary', 'a[href]', 'select', CHOICE,
  'input[type="button"]', 'input[type="submit"]', 'input[type="reset"]',
  'input[type="color"]', 'input[type="file"]', '.cursor-pointer', '[data-press]',
].join(', ');

/** Text fields, sliders and gutters are held while used, and must not shrink. */
const IN_USE = [
  'textarea',
  'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"])'
    + ':not([type="reset"]):not([type="color"]):not([type="file"])',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="separator"]',
  '[role="slider"]',
].join(', ');

const OPT_OUT = '[data-tile], [data-press="none"]';

/** Things that can be clicked but also dragged: the press lets go once they move. */
const DRAGGABLE = '.cursor-move, .cursor-grab, [draggable="true"], [data-cursor="move"], [data-cursor="grab"]';

const isChoiceLabel = (el) => el.tagName === 'LABEL' && el.querySelector(CHOICE) !== null;

/** The element that should react to a press on `node`, or null. */
export function pressTarget(node) {
  let el = node?.nodeType === 1 ? node : node?.parentElement;
  for (; el; el = el.parentElement) {
    if (el.matches(OPT_OUT) || el.matches(IN_USE)) return null;
    // A checkbox and its caption are one thing to touch.
    if (el.matches(CHOICE)) return el.closest('label') ?? el;
    if (el.matches(PRESSABLE) || isChoiceLabel(el)) return el;
  }
  return null;
}

const isDisabled = (el) => el.matches(':disabled')
  || el.getAttribute('aria-disabled') === 'true'
  || (el.tagName === 'LABEL' && el.querySelector('input:disabled') !== null);

/**
 * WinJS shrinks by 2.5%. Per side that is a fraction of a pixel on a small
 * button and many pixels on a wide row, so the travel is held between 1 and 3px.
 *
 * With a pointer position the element never shrinks out from under it, which
 * would move the release off the element and lose the click.
 */
export function pressScale({ left, top, width, height }, point) {
  if (!width || !height) return 1;
  const size = Math.max(width, height);
  const travel = Math.min(3, Math.max(1, size * ((1 - PRESS.scale) / 2)));
  const scale = Math.max(0.92, 1 - (2 * travel) / size);
  if (!point) return scale;
  const reach = Math.max(
    (Math.abs(point.x - (left + width / 2)) + 0.5) / (width / 2),
    (Math.abs(point.y - (top + height / 2)) + 0.5) / (height / 2),
  );
  return Math.max(scale, Math.min(1, reach));
}

/** The motion settings as they stand, without going through React. */
function currentMotion() {
  const root = document.documentElement;
  let level = root.dataset.motion || 'full';
  // The theme stamps the level when it changes; the OS can change in between.
  if (level === 'full' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    level = 'reduced';
  }
  const speed = parseFloat(root.style.getPropertyValue('--motion-speed')) || 1;
  return { level, speed };
}

export function installPressFeedback() {
  /** Presses being held, by pointer id, or 'key' for the keyboard. */
  const held = new Map();
  /** Per element, the release still playing or waiting to. */
  const releasing = new WeakMap();

  const settle = (el) => {
    const pending = releasing.get(el);
    if (!pending) return;
    clearTimeout(pending.timer);
    pending.animation?.cancel();
    releasing.delete(el);
  };

  const animate = (el, from, to, speed, fill) => el.animate?.(
    [{ scale: String(from) }, { scale: String(to) }],
    { duration: PRESS.duration * speed, easing: PRESS.easing, composite: 'add', fill },
  );

  const show = (press) => {
    settle(press.el);
    press.el.setAttribute('data-press-active', '');
    // Reduced motion keeps the highlight and drops the movement.
    if (press.level !== 'full' || press.scale >= 1) return;
    press.animation = animate(press.el, 1, press.scale, press.speed, 'forwards');
  };

  const hide = (press) => {
    const { el, animation } = press;
    el.removeAttribute('data-press-active');
    if (!animation) return;
    const progress = animation.effect?.getComputedTiming().progress ?? 1;
    animation.cancel();
    press.animation = null;
    const from = 1 + (press.scale - 1) * progress;
    releasing.set(el, { animation: animate(el, from, 1, press.speed, 'none') });
  };

  const release = (key) => {
    const press = held.get(key);
    if (!press) return;
    held.delete(key);
    if (press.away) return;
    const wait = MIN_HOLD_MS * press.speed - (performance.now() - press.since);
    if (wait > 0 && press.level !== 'none') {
      releasing.set(press.el, { timer: setTimeout(() => hide(press), wait) });
    } else hide(press);
  };

  const releaseAll = () => [...held.keys()].forEach(release);

  const hold = (key, el, point) => {
    release(key);
    const rect = el.getBoundingClientRect();
    const press = {
      el,
      rect,
      point,
      ...currentMotion(),
      scale: pressScale(rect, point),
      since: performance.now(),
      draggable: el.matches(DRAGGABLE),
    };
    held.set(key, press);
    show(press);
  };

  const onPointerDown = (e) => {
    if (e.button > 0) return;
    // Anything still held by the mouse missed its release.
    if (e.pointerType === 'mouse') releaseAll();
    const el = pressTarget(e.target);
    if (el && !isDisabled(el)) hold(e.pointerId, el, { x: e.clientX, y: e.clientY });
  };

  /* As on Windows: sliding off lets go, sliding back presses again. */
  const onPointerMove = (e) => {
    const press = held.get(e.pointerId);
    if (!press) return;
    if (press.draggable
      && Math.hypot(e.clientX - press.point.x, e.clientY - press.point.y) > DRAG_SLOP) {
      release(e.pointerId);
      return;
    }
    const { left, top, width, height } = press.rect;
    if (!width) return;
    const away = e.clientX < left || e.clientX > left + width
      || e.clientY < top || e.clientY > top + height;
    if (away === Boolean(press.away)) return;
    press.away = away;
    if (away) hide(press);
    else show(press);
  };

  const onPointerEnd = (e) => release(e.pointerId);

  const onKeyDown = (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key !== 'Enter' && e.key !== ' ') return;
    let el;
    if (document.querySelector('[role="menu"]')) {
      // An open menu takes the key, while focus stays wherever it was.
      el = document.querySelector('[data-menu-active]');
    } else {
      const focused = e.target;
      el = pressTarget(focused);
      if (!el) return;
      const choice = focused.matches?.(CHOICE);
      // Only the focused control itself is activated, not what surrounds it.
      if (el !== focused && !choice) return;
      // Enter does not tick a box, and Space does not follow a link.
      if (e.key === 'Enter' ? choice : focused.matches('a[href]')) return;
    }
    if (el && !isDisabled(el)) hold('key', el);
  };

  const onKeyUp = (e) => {
    if (e.key === 'Enter' || e.key === ' ') release('key');
  };

  // Capture phase, installed before the app mounts: controls that stop these
  // events from travelling still get their feedback.
  const listeners = [
    ['pointerdown', onPointerDown],
    ['pointermove', onPointerMove],
    ['pointerup', onPointerEnd],
    ['pointercancel', onPointerEnd],
    ['dragstart', releaseAll],
    ['contextmenu', releaseAll],
    ['keydown', onKeyDown],
    ['keyup', onKeyUp],
  ];
  listeners.forEach(([type, fn]) => window.addEventListener(type, fn, true));
  window.addEventListener('blur', releaseAll);

  return () => {
    listeners.forEach(([type, fn]) => window.removeEventListener(type, fn, true));
    window.removeEventListener('blur', releaseAll);
    releaseAll();
  };
}
