import React from 'react';
import { createPortal } from 'react-dom';

const BAR = 4;

/** Where the insertion bar sits for a drop against one edge of a tile. */
function barStyle(rect, edge) {
  const upright = edge === 'left' || edge === 'right';
  return {
    left: edge === 'right' ? rect.right : edge === 'left' ? rect.left - BAR : rect.left,
    top: edge === 'bottom' ? rect.bottom : edge === 'top' ? rect.top - BAR : rect.top,
    width: upright ? BAR : rect.width,
    height: upright ? rect.height : BAR,
  };
}

/**
 * What a drag looks like: the lifted tile under the pointer, and on the tile
 * below an insertion bar. Portalled to the body so it is positioned against
 * the viewport, outside the launcher's transforms.
 */
export function DragOverlay({ drag, app }) {
  if (!drag || !app) return null;
  const width = Math.min(drag.source.width, 180);
  const height = Math.min(drag.source.height, 110);
  const Icon = app.icon;
  // Says what letting go would do: reorder, or nothing yet.
  const cursor = drag.zone ? 'move' : 'grabbing';

  return createPortal(
    <div aria-hidden="true" className="fixed inset-0 z-[9000] pointer-events-none font-sans">
      {/* The overlay takes no events, so the cursor is set on what is under it. */}
      <style data-drag-cursor={cursor}>{`* { cursor: ${cursor} !important; }`}</style>
      {drag.zone && (
        <div
          data-drop-indicator={drag.zone.side}
          className="absolute"
          style={{ ...barStyle(drag.rect, drag.zone.edge), backgroundColor: 'var(--theme-accent)' }}
        />
      )}
      <div
        data-drag-ghost={app.id}
        className={`absolute left-0 top-0 ${app.color} text-white p-2 flex flex-col justify-between overflow-hidden shadow-2xl opacity-85`}
        style={{ width, height, transform: `translate3d(${drag.x - width / 2}px, ${drag.y - height / 2}px, 0) rotate(2deg)` }}
      >
        {Icon && <Icon size={18} />}
        <span className="text-xs font-semibold truncate">{app.title}</span>
      </div>
    </div>,
    document.body,
  );
}

export default DragOverlay;
