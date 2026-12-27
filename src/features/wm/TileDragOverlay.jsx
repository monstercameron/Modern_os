import React from 'react';
import { Layers } from 'lucide-react';
import { useKernel, select } from '../../kernel/index.js';
import { useMotion } from '../../hooks/useMotion.js';
import { useTileDragView } from './tileDrag.js';

/** Above every window, below the start screen (1400). */
const DROP_Z = 1390;
/** Above the taskbar (1500), which the pointer may wander onto. */
const CHIP_Z = 1600;
/** Room the chip needs to the right of the pointer before it flips sides. */
const CHIP_ROOM = 220;

const box = (r) => ({ left: r.x, top: r.y, width: r.w, height: r.h });

/**
 * What a tile drag adds to the screen: where the window would land, or what it
 * would stack on, and a chip that follows the pointer.
 */
export function TileDragOverlay() {
  const drag = useTileDragView();
  const windows = useKernel(select.allWindows);
  const motion = useMotion();

  if (drag?.phase !== 'drag') return null;
  // Something being placed from the start screen may have no window yet.
  const win = drag.win ?? windows.find((w) => w.id === drag.id);
  if (!win) return null;

  const Icon = typeof win.icon === 'string' ? null : win.icon;
  const ms = motion.allows('windowTransitions') ? motion.duration.fast : 0;
  const flip = drag.x + CHIP_ROOM > window.innerWidth;

  const zone = {
    zIndex: DROP_Z,
    transition: ['left', 'top', 'width', 'height'].map((p) => `${p} ${ms}ms ease-out`).join(', '),
    border: '2px dashed var(--theme-accent)',
    borderRadius: 'var(--theme-radius)',
    backgroundColor: 'var(--theme-accent-soft)',
    color: 'var(--theme-text)',
  };
  const zoneClass = 'absolute grid place-items-center overflow-hidden pointer-events-none select-none';

  return (
    <div data-tile-drag>
      {/* A drag across app text must not select it. */}
      <style>{'* { user-select: none !important; }'}</style>

      {drag.slot && (
        <div className={zoneClass} style={{ ...zone, ...box(drag.slot) }} data-drop-slot>
          <span className="flex flex-col items-center gap-2 text-[12px] font-medium">
            {Icon && <Icon size={28} />}
            {win.t}
          </span>
        </div>
      )}

      {drag.strip && (
        <div
          className={zoneClass}
          style={{ ...zone, ...box(drag.strip), opacity: drag.stripOn ? 1 : 0.6 }}
          data-drop-ring
        >
          <span className="text-[12px] font-medium text-center px-2">Send to ring</span>
        </div>
      )}

      {drag.onto && (
        <div className={zoneClass} style={{ ...zone, ...box(drag.onto) }} data-drop-stack>
          <span
            className="flex items-center gap-2 px-3 py-2 border text-[13px] font-semibold"
            style={{
              backgroundColor: 'var(--theme-surface-elevated)',
              borderColor: 'var(--theme-accent)',
              borderRadius: 'var(--theme-radius-sm)',
              boxShadow: 'var(--theme-shadow)',
            }}
          >
            <Layers size={16} />
            {drag.label ?? 'Stack here'}
          </span>
        </div>
      )}

      {/* A tile being placed is its own chip (PlaceOverlay.jsx). */}
      {!drag.ghost && <div
        className="fixed flex items-center gap-2 px-2.5 py-1.5 border text-[12px] font-medium whitespace-nowrap pointer-events-none select-none"
        data-drag-chip
        style={{
          left: drag.x + (flip ? -14 : 14),
          top: drag.y + 14,
          transform: flip ? 'translateX(-100%)' : undefined,
          zIndex: CHIP_Z,
          backgroundColor: 'var(--theme-surface-elevated)',
          borderColor: 'var(--theme-chrome-border)',
          borderRadius: 'var(--theme-radius-sm)',
          boxShadow: 'var(--theme-shadow)',
          color: 'var(--theme-text)',
        }}
      >
        {Icon && <Icon size={14} />}
        {win.t}
        {drag.note && <span style={{ color: 'var(--theme-text-muted)' }}>{drag.note}</span>}
      </div>}
    </div>
  );
}

export default TileDragOverlay;
