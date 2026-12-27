/**
 * Where you are when inside a snapshot, and the way back: the up button, then
 * each layer from the workspace down. Nothing on a workspace itself.
 */

import React, { Fragment, useSyncExternalStore } from 'react';
import { ArrowUp, ChevronRight } from 'lucide-react';
import { useKernel, select } from '../../kernel/index.js';
import keymap, { MOD_CHOICES } from '../../services/keymap.js';
import { goUp } from './snapshotCommands.js';
import './snapshot.css';

export function LayerTrail() {
  const path = useKernel(select.layerPath);
  const mod = useSyncExternalStore(keymap.onModChange, keymap.getMod);
  if (!path.length) return null;

  // Each place above this one: the workspace, then the snapshots between.
  const above = [
    { to: path[0].ws, name: `Workspace ${path[0].ws}` },
    ...path.slice(0, -1).map((tile) => ({ to: tile.room, name: tile.t })),
  ];
  const up = above[above.length - 1];
  const chord = `${MOD_CHOICES[mod]?.label || mod}+Backspace`;

  return (
    <div className="snapshot-trail" data-layer-trail>
      <button
        type="button"
        className="snapshot-up"
        data-layer-up
        aria-label={`Up a layer, to ${up.name}`}
        title={`Up to ${up.name} (${chord})`}
        onClick={() => goUp()}
      >
        <ArrowUp size={14} />
        Up
      </button>
      <ol aria-label="Layers">
        {above.map((place) => (
          <Fragment key={place.to}>
            <li>
              <button type="button" className="snapshot-crumb" data-layer={place.to} onClick={() => goUp(place.to)}>
                {place.name}
              </button>
            </li>
            <li aria-hidden="true"><ChevronRight size={12} /></li>
          </Fragment>
        ))}
        <li aria-current="location" className="snapshot-here">{path[path.length - 1].t}</li>
      </ol>
    </div>
  );
}

export default LayerTrail;
