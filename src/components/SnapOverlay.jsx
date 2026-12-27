import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { getSnapZones, SNAP_ZONES } from '../utils/snapZones.js';
import { TB } from '../utils/constants.js';

/** The part of a zone's area that a drag can use: nothing snaps over the taskbar. */
function belowTaskbar(area) {
  const y = Math.max(area.y, TB);
  const height = area.y + area.height - y;
  return height > 0 ? { ...area, y, height } : null;
}

/**
 * Drag snap overlay - shows snap zones and preview during window drag
 * Displays snap zone boundaries and animated preview rectangle
 */
export function SnapOverlay({ drag }) {
  if (!drag.activeId) {
    return null;
  }

  // Get screen dimensions
  const screenWidth = window.innerWidth;
  const screenHeight = window.innerHeight - TB;

  // Cheap to compute, and a hook here would follow the early return above.
  const zones = getSnapZones(screenWidth, screenHeight);

  return (
    <div className="pointer-events-none fixed inset-0 z-[9999]">
      {/* Show where the pointer has to go, after 100ms */}
      <AnimatePresence>
        {drag.showOverlay && (
          <>
            {Object.entries(zones).flatMap(([zoneName, zone]) => zone.areas.map(belowTaskbar).map((area, i) => area && (
              <motion.div
                key={`${zoneName}-${i}`}
                data-snap-area={zoneName}
                className="absolute border-2 border-dashed"
                style={{
                  left: area.x,
                  top: area.y,
                  width: area.width,
                  height: area.height,
                  borderColor: drag.over === zoneName ? 'var(--theme-accent)' : 'var(--theme-text)',
                  backgroundColor: drag.over === zoneName ? 'var(--theme-accent)' : 'transparent',
                  opacity: drag.over === zoneName ? 0.15 : 0.08,
                }}
                initial={{ opacity: 0 }}
                animate={{ opacity: drag.over === zoneName ? 0.15 : 0.08 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              />
            )))}
          </>
        )}
      </AnimatePresence>

      {/* Animated preview rectangle - shows where window will snap */}
      <AnimatePresence>
        {drag.preview && (
          <motion.div
            data-snap-preview={drag.over}
            className="absolute border-4 rounded-sm"
            style={{
              borderColor: "var(--theme-accent)",
              backgroundColor: "var(--theme-accent)",
              boxShadow: "0 0 30px 6px var(--theme-accent)"
            }}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ 
              left: drag.preview.x, 
              top: drag.preview.y, 
              width: drag.preview.w, 
              height: drag.preview.h,
              opacity: 0.3,
              scale: 1
            }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 500, damping: 35, mass: 0.5 }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
