/**
 * The start screen's turnstile.
 *
 * Tiles swing in on a hinge at the board's left edge, each a beat after the one
 * before, and swing out the same way when the screen leaves — the tile that was
 * launched going last, so the eye stays on it.
 *
 * Angles, durations and curves are turnstileForwardIn / ForwardOut from
 * Microsoft's open-source Windows 8 animation library:
 * https://github.com/winjs/winjs/blob/master/src/js/WinJS/Animations.js
 * The stagger is capped much lower than theirs: a desktop board has dozens of
 * tiles, and the window a launch opens must not wait behind them.
 *
 * Driven by the Web Animations API rather than through each tile, so a tile's
 * own hover and press transforms are only overridden while it is swinging.
 */

export const TURNSTILE = {
  in: {
    angle: 80, duration: 300, stagger: 50, cap: 400,
    easing: 'cubic-bezier(0.01, 0.975, 0.4775, 0.9775)',
    fade: 'cubic-bezier(0, 1, 0, 1)',
  },
  out: {
    angle: -50, duration: 128, stagger: 20, cap: 120,
    easing: 'cubic-bezier(0.4925, 0.01, 0.7675, -0.01)',
    fade: 'cubic-bezier(1, 0, 1, 0)',
  },
};

/** The tiles in view, each with its place in the wave: left to right, top down. */
function ranked(root) {
  const bounds = root.getBoundingClientRect();
  const tiles = [...root.querySelectorAll('[data-tile]')]
    .filter((el) => typeof el.animate === 'function')
    .map((el) => ({ el, rect: el.getBoundingClientRect() }))
    .filter(({ rect }) => rect.left < bounds.right && rect.right > bounds.left);
  const places = (key) => [...new Set(tiles.map((t) => Math.round(t.rect[key])))].sort((a, b) => a - b);
  const columns = places('left');
  const rows = places('top');
  return {
    bounds,
    tiles: tiles.map((t) => ({
      ...t,
      rank: columns.indexOf(Math.round(t.rect.left)) + rows.indexOf(Math.round(t.rect.top)),
    })),
  };
}

function swing(root, direction, { speed = 1, last } = {}) {
  if (!root) return [];
  const spec = TURNSTILE[direction];
  const entering = direction === 'in';
  const { bounds, tiles } = ranked(root);
  // A board far wider than a phone needs the camera further back, or tiles
  // swinging forward would pass through it.
  const camera = Math.max(600, Math.round((bounds.width || 0) * 2));
  const flat = `perspective(${camera}px) rotateY(0deg)`;
  const turned = `perspective(${camera}px) rotateY(${spec.angle}deg)`;

  return tiles.flatMap(({ el, rect, rank }) => {
    const held = !entering && el.dataset.tile === last;
    const delay = (held ? spec.cap + spec.stagger * 3 : Math.min(spec.cap, rank * spec.stagger)) * speed;
    const origin = `${Math.round(bounds.left - rect.left)}px 50%`;
    const timing = { delay, duration: spec.duration * speed, fill: entering ? 'backwards' : 'forwards' };
    return [
      el.animate(
        [
          { transform: entering ? turned : flat, transformOrigin: origin },
          { transform: entering ? flat : turned, transformOrigin: origin },
        ],
        { ...timing, easing: spec.easing },
      ),
      el.animate(
        [{ opacity: entering ? 0 : 1 }, { opacity: entering ? 1 : 0 }],
        { ...timing, easing: spec.fade },
      ),
    ];
  });
}

/** Swing the board's tiles in. Returns the animations, for cancelling. */
export const turnstileIn = (root, options) => swing(root, 'in', options);

/** Swing them out; `last` is the id of the tile being launched. */
export const turnstileOut = (root, options) => swing(root, 'out', options);
