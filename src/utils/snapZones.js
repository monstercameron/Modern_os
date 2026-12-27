/**
 * Window Snapping System
 * 
 * Defines 8 snap zones:
 * - 4 halves: left, right, top, bottom
 * - 4 quarters: top-left, top-right, bottom-left, bottom-right
 * 
 * It is the pointer that is tested, never the window's own position, and it has
 * to reach the edge of the screen: a window can be parked against any side.
 */

import { TB } from './constants.js';

// Snap zone identifiers
export const SNAP_ZONES = {
  NONE: 'none',
  LEFT: 'left',
  RIGHT: 'right',
  TOP: 'top',
  BOTTOM: 'bottom',
  TOP_LEFT: 'top-left',
  TOP_RIGHT: 'top-right',
  BOTTOM_LEFT: 'bottom-left',
  BOTTOM_RIGHT: 'bottom-right',
};

/** How close to a side of the screen the pointer must come. Past it counts. */
export const SNAP_EDGE = 12;

/** How far from a corner, along either side, an edge hit means the quarter. */
export const SNAP_CORNER = 64;

/**
 * Get snap zone definitions based on screen dimensions
 * 
 * Layout:
 * - Edges: strips SNAP_EDGE deep along the screen's sides, for the halves
 * - Corners: the last SNAP_CORNER of those strips, an L, for the quarters
 * - Everything else: no snap
 * 
 * Quadrants are equal in size based on desktop area (screenHeight)
 * 
 * @param {number} screenWidth - Screen width in pixels
 * @param {number} screenHeight - Screen height in pixels (minus taskbar)
 *
 * Areas are in page coordinates, the same space as the pointer. The top strip
 * is at the top of the screen, over the taskbar: a window pushed up against the
 * taskbar is parked there, not snapped. A drag never gets to use the parts of
 * an area that lie over the taskbar (see useDragManager), so it cannot snap to
 * the top half.
 *
 * @returns {Object} Map of zone names to { areas, snapBounds }
 */
export function getSnapZones(screenWidth, screenHeight) {
  const halfWidth = Math.floor(screenWidth / 2);
  const halfHeight = Math.floor(screenHeight / 2);
  // Small screens: corners must not overlap or leave a negative edge strip.
  const corner = Math.max(0, Math.min(SNAP_CORNER, halfWidth, halfHeight));
  const edge = Math.min(SNAP_EDGE, corner);
  const bottom = TB + screenHeight;

  const rect = (x, y, width, height) => ({ x, y, width, height });
  const sideY = TB + corner;
  const sideH = screenHeight - (corner * 2);
  const endX = screenWidth - corner;
  const armW = corner - edge;

  return {
    [SNAP_ZONES.LEFT]: {
      areas: [rect(0, sideY, edge, sideH)],
      snapBounds: {
        x: 0,
        y: TB,
        w: halfWidth,
        h: screenHeight,
      },
    },

    [SNAP_ZONES.RIGHT]: {
      areas: [rect(screenWidth - edge, sideY, edge, sideH)],
      snapBounds: {
        x: halfWidth,
        y: TB,
        w: screenWidth - halfWidth,
        h: screenHeight,
      },
    },

    [SNAP_ZONES.TOP]: {
      areas: [rect(corner, 0, screenWidth - (corner * 2), edge)],
      snapBounds: {
        x: 0,
        y: TB,
        w: screenWidth,
        h: halfHeight,
      },
    },

    [SNAP_ZONES.BOTTOM]: {
      areas: [rect(corner, bottom - edge, screenWidth - (corner * 2), edge)],
      snapBounds: {
        x: 0,
        y: TB + halfHeight,
        w: screenWidth,
        h: screenHeight - halfHeight,
      },
    },

    // Top-left quadrant - equal size
    [SNAP_ZONES.TOP_LEFT]: {
      areas: [rect(0, 0, edge, sideY), rect(edge, 0, armW, edge)],
      snapBounds: {
        x: 0,
        y: TB,
        w: halfWidth,
        h: halfHeight,
      },
    },

    // Top-right quadrant - equal size
    [SNAP_ZONES.TOP_RIGHT]: {
      areas: [rect(screenWidth - edge, 0, edge, sideY), rect(endX, 0, armW, edge)],
      snapBounds: {
        x: halfWidth,
        y: TB,
        w: screenWidth - halfWidth,
        h: halfHeight,
      },
    },

    // Bottom-left quadrant - equal size
    [SNAP_ZONES.BOTTOM_LEFT]: {
      areas: [rect(0, bottom - corner, edge, corner), rect(edge, bottom - edge, armW, edge)],
      snapBounds: {
        x: 0,
        y: TB + halfHeight,
        w: halfWidth,
        h: screenHeight - halfHeight,
      },
    },

    // Bottom-right quadrant - equal size
    [SNAP_ZONES.BOTTOM_RIGHT]: {
      areas: [rect(screenWidth - edge, bottom - corner, edge, corner), rect(endX, bottom - edge, armW, edge)],
      snapBounds: {
        x: halfWidth,
        y: TB + halfHeight,
        w: screenWidth - halfWidth,
        h: screenHeight - halfHeight,
      },
    },
  };
}

/**
 * Check if a point is inside a rectangle
 * @param {number} x - Point x coordinate
 * @param {number} y - Point y coordinate
 * @param {Object} rect - Rectangle with x, y, width, height
 * @returns {boolean} True if point is inside rectangle
 */
function isPointInRect(x, y, rect) {
  return (
    x >= rect.x &&
    x <= rect.x + rect.width &&
    y >= rect.y &&
    y <= rect.y + rect.height
  );
}

/**
 * Detect which snap zone (if any) the pointer is in
 * @param {number} pointerX - Page coordinates
 * @param {number} pointerY - Page coordinates
 * @param {number} screenWidth - Screen width
 * @param {number} screenHeight - Screen height
 * @returns {string} Snap zone identifier or SNAP_ZONES.NONE
 */
export function detectSnapZone(pointerX, pointerY, screenWidth, screenHeight) {
  const zones = getSnapZones(screenWidth, screenHeight);

  // A pointer past a side of the screen counts as being on it.
  const x = Math.max(0, Math.min(pointerX, screenWidth));
  const y = Math.max(0, Math.min(pointerY, TB + screenHeight));
  
  // Check corner zones first (they have priority)
  const cornerZones = [
    SNAP_ZONES.TOP_LEFT,
    SNAP_ZONES.TOP_RIGHT,
    SNAP_ZONES.BOTTOM_LEFT,
    SNAP_ZONES.BOTTOM_RIGHT,
  ];
  
  const hit = (zoneName) => zones[zoneName].areas.some((area) => isPointInRect(x, y, area));
  const cornerHit = cornerZones.find(hit);
  if (cornerHit) return cornerHit;
  
  // Check edge zones
  const edgeZones = [
    SNAP_ZONES.LEFT,
    SNAP_ZONES.RIGHT,
    SNAP_ZONES.TOP,
    SNAP_ZONES.BOTTOM,
  ];
  
  return edgeZones.find(hit) ?? SNAP_ZONES.NONE;
}

/**
 * Get the snap bounds for a specific zone
 * @param {string} zoneName - Snap zone identifier
 * @param {number} screenWidth - Screen width
 * @param {number} screenHeight - Screen height
 * @returns {Object|null} Snap bounds {x, y, w, h} or null if invalid zone
 */
export function getSnapBounds(zoneName, screenWidth, screenHeight) {
  if (zoneName === SNAP_ZONES.NONE) {
    return null;
  }
  
  const zones = getSnapZones(screenWidth, screenHeight);
  const zone = zones[zoneName];
  
  return zone ? zone.snapBounds : null;
}
