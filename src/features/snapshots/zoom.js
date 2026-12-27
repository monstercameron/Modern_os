/**
 * Going into a snapshot and coming back out, as one zoom.
 *
 * Going in, the desktop inside grows from the picture on its tile while the one
 * around it rushes past; coming out, it shrinks back into its place. The desktop
 * being left is a still copy, since React has moved on by the time anything can
 * move. Both happen on the store's notification, ahead of the render, so this
 * module has to be imported before the shell mounts.
 *
 * Under reduced motion there is no zoom: the layer just changes.
 */

import { store } from '../../kernel/index.js';
import { pathTo } from '../../kernel/rooms.js';
import { TB } from '../../utils/constants.js';

const MS = 340;
const EASE = 'cubic-bezier(0.2, 0.75, 0.2, 1)';
/** Windows mounted this soon after a crossing were there all along. */
const ARRIVAL_MS = 500;

let motion = { on: true, speed: 1 };
let crossedAt = -Infinity;
let settle = null;

/** The theme's say on moving things, handed in by LayerZoom.jsx. */
export function setZoomMotion(next) {
  motion = next;
}

/** True as the windows of a layer just crossed into mount: no opening flourish. */
export const layerArriving = () => performance.now() - crossedAt < ARRIVAL_MS;

/** How `next` got from where `prev` was: into a tile, out of one, or neither. */
export function crossing(prev, next) {
  const from = prev.workspaces.current;
  const to = next.workspaces.current;
  if (from === to) return null;
  const into = pathTo(next.windows, to).find((tile) => tile.ws === from);
  if (into) return { deeper: true, tile: into.id };
  const outOf = pathTo(prev.windows, from).find((tile) => tile.ws === to);
  if (outOf && next.windows.some((w) => w.id === outOf.id)) return { deeper: false, tile: outOf.id };
  return null;
}

const screenOf = (id) => document.querySelector(`[data-snapshot-screen="${id}"]`)?.getBoundingClientRect();

const usable = (r) => !!r && r.width > 1 && r.height > 1;

/** The transform taking the desktop onto `rect`, and the one undoing it. */
function transforms(rect, { w, h }) {
  const sx = rect.width / w;
  const sy = rect.height / Math.max(1, h - TB);
  const onto = `translate(${rect.left}px, ${rect.top - TB * sy}px) scale(${sx}, ${sy})`;
  const past = `translate(${-rect.left / sx}px, ${TB - rect.top / sy}px) scale(${1 / sx}, ${1 / sy})`;
  return { onto, past };
}

const NONE = 'translate(0px, 0px) scale(1, 1)';

/** A still of the window layer that nothing can find, focus or play. */
function stillOf(layer) {
  const copy = layer.cloneNode(true);
  for (const media of copy.querySelectorAll('iframe, video, audio, object, embed')) {
    const blank = document.createElement('div');
    blank.setAttribute('class', media.getAttribute('class') ?? '');
    media.replaceWith(blank);
  }
  for (const el of [copy, ...copy.querySelectorAll('*')]) {
    for (const { name } of [...el.attributes]) {
      if (/^(id|name|autofocus|data-window|data-focus|data-snapshot|data-mini|data-drag)/.test(name)) {
        el.removeAttribute(name);
      }
    }
  }
  copy.setAttribute('inert', '');
  copy.setAttribute('aria-hidden', 'true');
  copy.setAttribute('data-layer-ghost', '');
  return copy;
}

/** Give the layer (which has no box) something a transform can act on. */
function box(el, z) {
  const before = el.getAttribute('style');
  Object.assign(el.style, {
    display: 'block',
    position: 'absolute',
    left: '0px',
    top: '0px',
    width: '0px',
    height: '0px',
    transformOrigin: '0 0',
    zIndex: String(z),
    pointerEvents: 'none',
  });
  return () => {
    if (before === null) el.removeAttribute('style');
    else el.setAttribute('style', before);
  };
}

function zoom({ deeper, tile }, viewport) {
  const layer = document.querySelector('[data-window-layer]');
  if (!layer || typeof layer.animate !== 'function') return;
  const still = stillOf(layer);
  const host = layer.parentElement;
  // Where the tile is now, for going in; coming out it is read once drawn.
  const before = deeper ? screenOf(tile) : null;

  requestAnimationFrame(() => {
    const rect = deeper ? before : screenOf(tile);
    if (!usable(rect)) return;
    const { onto, past } = transforms(rect, viewport);
    const restore = box(layer, 2);
    host.appendChild(still);
    // Behind the desktop growing out of it, or in front as it shrinks away.
    const drop = box(still, deeper ? 1 : 3);
    const options = { duration: MS * motion.speed, easing: EASE, fill: 'both' };
    const live = layer.animate(
      [
        { transform: deeper ? onto : past, opacity: deeper ? 0.35 : 0.2 },
        { transform: NONE, opacity: 1 },
      ],
      options,
    );
    const left = still.animate(
      [
        { transform: NONE, opacity: 1 },
        { transform: deeper ? past : onto, opacity: 0 },
      ],
      options,
    );
    const done = () => {
      if (settle !== done) return;
      settle = null;
      live.cancel();
      left.cancel();
      drop();
      restore();
      still.remove();
    };
    settle = done;
    live.onfinish = done;
    // A tab in the background may never report the end.
    setTimeout(done, MS * motion.speed + 250);
  });
}

let last = store.getState();
store.subscribe(() => {
  const prev = last;
  const next = store.getState();
  last = next;
  if (typeof document === 'undefined') return;
  const crossed = crossing(prev, next);
  if (!crossed) return;
  crossedAt = performance.now();
  settle?.();
  if (motion.on && motion.speed > 0) zoom(crossed, next.env.viewport);
});
