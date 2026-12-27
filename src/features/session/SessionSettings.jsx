import React, { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { clearSavedSession } from './session.js';

const restart = () => window.location.reload();

/** Settings' way to throw the saved session away and start on an empty desktop. */
export function SessionSettings({ reload = restart }) {
  const [asking, setAsking] = useState(false);

  return (
    <div className="pt-4 border-t border-slate-200">
      <h3 className="text-lg font-medium mb-1">Saved session</h3>
      <p className="text-sm text-slate-600 mb-3">
        Open windows, their layout and what they were showing come back after a reload.
      </p>
      {asking ? (
        <div className="flex flex-wrap items-center gap-2">
          <span role="status" className="text-sm">Every window will close and the page will reload.</span>
          <button
            type="button"
            data-variant="danger"
            className="wc-toggle px-4 py-2"
            onClick={() => { clearSavedSession(); reload(); }}
          >
            Forget windows and reload
          </button>
          <button type="button" className="wc-toggle px-4 py-2" onClick={() => setAsking(false)}>
            Keep them
          </button>
        </div>
      ) : (
        <button type="button" className="wc-toggle flex items-center gap-2 px-4 py-2" onClick={() => setAsking(true)}>
          <RotateCcw size={18} />
          Clear Saved Session
        </button>
      )}
    </div>
  );
}
