const EDGE = 8;
const GAP = 4;

/**
 * Where a popup goes, in viewport coordinates: centred on its anchor, slid
 * sideways to stay on screen, and above it only if there is room there and none
 * below.
 */
export function placePopup(anchor, size, view) {
  const centred = anchor.left + anchor.width / 2 - size.width / 2;
  const left = Math.max(EDGE, Math.min(centred, view.width - EDGE - size.width));
  const below = anchor.bottom + GAP + size.height <= view.height - EDGE;
  const above = !below && anchor.top - GAP - size.height >= EDGE;
  return { left: Math.round(left), above };
}
