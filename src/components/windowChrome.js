import { createContext } from 'react';

/**
 * What a window tells the header of the app inside it, so the two can share one
 * row. null outside a window.
 *
 * @type {React.Context<null | {
 *   floating: boolean,
 *   claim: () => (() => void),
 *   onDoubleClick: (e: React.MouseEvent) => void,
 *   onContextMenu: (e: React.MouseEvent) => void,
 * }>}
 */
export const WindowChrome = createContext(null);
