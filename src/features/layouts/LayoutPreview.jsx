import React, { useMemo } from 'react';
import { APPS } from '../../config/apps.js';
import { SNAPSHOT_APP } from '../../config/snapshotApp.js';
import { previewShapes } from './layoutSnapshot.js';

const APP_BY_ID = new Map([...APPS, SNAPSHOT_APP].map((a) => [a.id, a]));
const pct = (n) => `${Math.round(n * 1000) / 10}%`;

/**
 * A small picture of a saved layout: the screen it was saved on, each window a
 * block in its app's colour. Decoration only; the tile's name and description
 * say the same in words.
 */
export function LayoutPreview({ desktop }) {
  const { aspect, shapes } = useMemo(() => previewShapes(desktop), [desktop]);

  return (
    <div aria-hidden="true" className="w-full h-full grid place-items-center" style={{ containerType: 'size' }}>
      <div
        data-layout-preview
        className="relative bg-black/35"
        style={{ width: `min(100cqw, ${100 * aspect}cqh)`, height: `min(100cqh, ${100 / aspect}cqw)` }}
      >
        {shapes.map((s, i) => {
          const app = APP_BY_ID.get(s.appId);
          const Icon = app?.icon;
          return (
            <span
              key={i}
              data-shape={s.appId}
              data-floating={s.floating || undefined}
              data-stack={s.count > 1 ? s.count : undefined}
              className={`absolute grid place-items-center overflow-hidden border ${app?.color ?? 'bg-slate-600'} ${s.floating ? 'border-white shadow-md' : 'border-white/45'}`}
              style={{
                left: pct(s.x),
                top: pct(s.y),
                width: pct(s.w),
                height: pct(s.h),
                // A second edge behind it says there is more than one here.
                ...(s.count > 1 ? { boxShadow: 'inset 2px 2px 0 rgba(255,255,255,.45)' } : null),
              }}
            >
              {Icon && <Icon size={10} />}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export default LayoutPreview;
