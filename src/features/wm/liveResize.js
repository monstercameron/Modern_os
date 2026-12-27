import { useSyncExternalStore } from 'react';

/*
 * Whether a divider is under the pointer right now. Windows follow it directly
 * rather than springing after it. Transient UI state, so not in the kernel.
 */

let held = 0;
const listeners = new Set();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const snapshot = () => held > 0;

/** Mark a resize gesture as under way. Returns the function that ends it. */
export function beginLiveResize() {
  held += 1;
  emit();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    held -= 1;
    emit();
  };
}

export const useLiveResize = () => useSyncExternalStore(subscribe, snapshot, snapshot);
