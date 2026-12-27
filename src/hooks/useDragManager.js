import { useState, useRef, useEffect, useCallback } from 'react';
import { SN } from '../utils/constants.js';
import { detectSnapZone, getSnapBounds, SNAP_ZONES } from '../utils/snapZones.js';
import { TB } from '../utils/constants.js';
import { overTaskbar } from '../features/wm/carry.js';

/** Pixels the pointer must travel before a drag can snap. */
const MIN_SNAP_TRAVEL = 8;

/**
 * Evaluate snap zone based on pointer position
 * The preview rectangle is the rectangle a drop there would give
 */
function evaluateSnapZone(point, screenWidth, screenHeight) {
  // Detect which zone the pointer is in
  const zone = detectSnapZone(point.x, point.y, screenWidth, screenHeight);
  
  if (zone === SNAP_ZONES.NONE) {
    return { zone: null, rect: null, snapType: null };
  }
  
  // Get snap bounds for the detected zone
  const bounds = getSnapBounds(zone, screenWidth, screenHeight);
  
  if (!bounds) {
    return { zone: null, rect: null, snapType: null };
  }
  
  // Return snap result with bounds directly from snapZones
  // All zones now use 'snapToBounds' action type
  return {
    zone,
    rect: bounds,
    snapType: 'snapToBounds',
    snapPayload: bounds,
    type: 'snapToBounds',
    payload: bounds,
    id: zone,
  };
}

/**
 * Custom hook for managing window drag operations
 * Handles drag state, snap targets, and preview animations
 */
export function useDragManager() {
  const [drag, setDrag] = useState({ 
    activeId: null, 
    targets: [], 
    over: null, 
    candidate: null, 
    preview: null,
    showOverlay: false
  });

  // Refs for drag performance optimization
  const dragRAF = useRef(0);
  const dragPtRef = useRef(null);
  const dragOverRef = useRef(null);
  const dragPreviewRef = useRef(null);
  const overlayTimer = useRef(0);
  /** Where this drag was grabbed. */
  const grabRef = useRef(null);

  useEffect(() => () => {
    clearTimeout(overlayTimer.current);
    cancelAnimationFrame(dragRAF.current);
    dragRAF.current = 0;
  }, []);

  /*
   * The preview and the drop both ask here, so they cannot disagree. A jittery
   * click beside an edge is not a snap gesture.
   */
  const snapAt = (point) => {
    const from = grabRef.current;
    const jitter = from && Math.hypot(point.x - from.x, point.y - from.y) < MIN_SNAP_TRAVEL;
    // Over the taskbar a drag is on its way to a workspace button, not an edge.
    if (jitter || overTaskbar(point)) return { zone: null, rect: null, snapType: null };
    // Screen dimensions, less the taskbar.
    return evaluateSnapZone(point, window.innerWidth, window.innerHeight - TB);
  };

  /**
   * Initialize drag operation
   * @param {Object} win - The window being dragged
   * @param {{x: number, y: number}|null} [from] - Pointer position at the grab
   */
  const primeDrag = (win, from = null) => {
    grabRef.current = from;
    dragPreviewRef.current = null;
    dragOverRef.current = null;
    setDrag({ 
      activeId: win.id, 
      targets: [], 
      over: null, 
      candidate: null, 
      preview: null,
      showOverlay: false
    });
    
    // Show snap overlay after 100ms
    clearTimeout(overlayTimer.current);
    overlayTimer.current = setTimeout(() => {
      setDrag(d => d.activeId === win.id ? { ...d, showOverlay: true } : d);
    }, 100);
  };

  /**
   * Handle drag movement with pointer position
   * Keeps the preview in step with the zone under the pointer
   */
  const handleDrag = (windowId, point) => {
    dragPtRef.current = point;
    
    if (!dragRAF.current) {
      dragRAF.current = requestAnimationFrame(() => {
        const cur = dragPtRef.current;
        if (!cur) { 
          dragRAF.current = 0; 
          return; 
        }
        
        // Detect snap zone based on pointer position
        const snapResult = snapAt(cur);
        const over = snapResult.zone;
        const snapRect = snapResult.rect;
        const prevRect = dragPreviewRef.current;
        
        const rectChanged = (!prevRect && !!snapRect)
          || (!!prevRect && !snapRect)
          || (prevRect && snapRect && (
            prevRect.x !== snapRect.x ||
            prevRect.y !== snapRect.y ||
            prevRect.w !== snapRect.w ||
            prevRect.h !== snapRect.h
          ));
        
        if (over !== dragOverRef.current || rectChanged) {
          dragOverRef.current = over;
          dragPreviewRef.current = snapRect;
          setDrag(d => (d.activeId === windowId ? { 
            ...d, 
            over, 
            candidate: over, 
            preview: snapRect,
            snapTarget: snapResult
          } : d));
        }
        
        dragRAF.current = 0;
      });
    }
  };

  /**
   * Complete drag operation and return snap target
   */
  const endDrag = (point) => {
    clearTimeout(overlayTimer.current);
    if (dragRAF.current) { 
      cancelAnimationFrame(dragRAF.current); 
      dragRAF.current = 0; 
    }
    
    // Evaluate final snap zone at drop point
    const snapResult = snapAt(point);
    
    dragPreviewRef.current = null;
    dragOverRef.current = null;
    setDrag({ 
      activeId: null, 
      targets: [], 
      over: null, 
      candidate: null, 
      preview: null,
      showOverlay: false
    });
    
    // Return snap target if in a zone
    return snapResult.zone ? snapResult : null;
  };

  /**
   * Clear drag state
   */
  const clearDrag = useCallback(() => {
    clearTimeout(overlayTimer.current);
    if (dragRAF.current) { 
      cancelAnimationFrame(dragRAF.current); 
      dragRAF.current = 0; 
    }
    dragPreviewRef.current = null;
    dragOverRef.current = null;
    setDrag({ 
      activeId: null, 
      targets: [], 
      over: null, 
      candidate: null, 
      preview: null,
      showOverlay: false
    });
  }, []);

  return {
    drag,
    primeDrag,
    handleDrag,
    endDrag,
    clearDrag
  };
}
