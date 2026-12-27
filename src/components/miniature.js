import { createContext } from 'react';

/**
 * True for an app drawn inside a snapshot tile's picture. It is there to be
 * looked at: it takes no keys, no focus, no dialog and no requests meant for
 * the app on screen.
 */
export const Miniature = createContext(false);
