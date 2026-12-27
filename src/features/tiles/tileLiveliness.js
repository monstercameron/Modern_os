/**
 * How alive a tile can be, from its span and the size of a grid cell.
 *
 * Two independent questions: the *shape* (which way controls are laid out)
 * comes from the span, and the *tier* (how much is shown at all) comes from
 * the pixels the tile actually gets, so zooming in wakes tiles up and zooming
 * out quietens them.
 *
 * Shape uses the span ratio, not the pixel ratio: a cell is 168×96, so by
 * pixels a 1×1 would count as wide and a 1×2 as square. `aspectRatio` still
 * reports the real pixels.
 */

export const LEVELS = ['icon', 'glance', 'interactive', 'rich'];
const DETAIL = ['none', 'metric', 'summary', 'full'];

/** Faces are never drawn smaller than this, or their text stops being text. */
const MIN_FACE_ZOOM = 0.7;

export function parseSpan(size = '') {
  return {
    cols: Number(/col-span-(\d+)/.exec(size)?.[1] || 1),
    rows: Number(/row-span-(\d+)/.exec(size)?.[1] || 1),
  };
}

export function shapeOf(ratio) {
  if (ratio > 1.35) return 'wide';
  if (ratio < 0.75) return 'tall';
  return 'square';
}

function tierOf(width, height) {
  const area = width * height;
  const short = Math.min(width, height);
  if (area >= 75000 && short >= 210) return 3;
  if (area >= 30000 && short >= 90) return 2;
  if (area >= 9000 && short >= 70) return 1;
  return 0;
}

function layoutFor(shape, tier) {
  if (tier < 2) return 'none';
  if (shape === 'wide') return 'horizontal-strip';
  if (shape === 'tall') return 'vertical-stack';
  return tier === 3 ? 'toolbar' : 'icon-pill';
}

export function resolveTileLiveliness({
  size, colWidth = 168, rowHeight = 96, gap = 8, zoom = 1,
}) {
  const { cols, rows } = parseSpan(size);
  const pixelWidth = cols * colWidth + (cols - 1) * gap;
  const pixelHeight = rows * rowHeight + (rows - 1) * gap;
  const shape = shapeOf(cols / rows);
  const tier = tierOf(pixelWidth, pixelHeight);
  const layout = layoutFor(shape, tier);

  // Room inside the face, in the face's own (zoomed) units.
  const faceZoom = Math.max(zoom, MIN_FACE_ZOOM);
  const padding = Math.round(12 * zoom);
  const localWidth = (pixelWidth - 2 * padding) / faceZoom;
  const localHeight = (pixelHeight - 2 * padding) / faceZoom;

  let maxControls = 0;
  if (tier === 3) maxControls = 4;
  else if (tier === 2) maxControls = shape === 'square' || localWidth < 200 && shape === 'wide' ? 2 : 4;

  const showCornerMenu = tier > 0 && pixelWidth >= 120;

  // The window bar is one row, so only width limits it: 22px a button inside a
  // 4px frame, out of five, with 24px left for the corner ⋯ or launch chevron.
  const barRoom = showCornerMenu ? pixelWidth - 24 : 0;
  const barFits = (taken) => Math.max(0, Math.min(5, Math.floor((barRoom - taken - 4) / 22)));

  return {
    cols,
    rows,
    pixelWidth,
    pixelHeight,
    aspectRatio: pixelWidth / pixelHeight,
    shape,
    tier,
    level: LEVELS[tier],
    faceZoom,
    padding,
    localWidth,
    localHeight,
    controls: {
      visibility: tier === 3 ? 'always' : tier === 2 ? 'hover' : 'none',
      layout,
      maxControls,
      showLabels: (layout === 'horizontal-strip' || layout === 'toolbar') && localWidth >= 260,
      showCornerMenu,
    },
    // What the window controls have room for (TileWindowControls.jsx).
    windows: {
      buttons: barFits(0),
      // With several windows a 30px picker sits in the same bar.
      buttonsBesidePicker: barFits(30),
      // Which window is aimed at, in words: only where that covers no title.
      caption: tier >= 2 && (pixelHeight >= 180 || pixelWidth >= 330),
      // A wide bar sits beside the title. A narrow tile would lose its title
      // under it, so it goes along the bottom, or, where the face has controls
      // down there, in between.
      place: pixelWidth >= 260 ? 'top' : tier >= 2 ? 'middle' : 'bottom',
    },
    feed: { detail: DETAIL[tier] },
  };
}
