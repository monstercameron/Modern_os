import { createContext } from 'react';

/**
 * Whether a tile's buttons are tab stops. Only the selected tile's are, or Tab
 * would walk through every control on the board on its way out.
 */
export const TileTab = createContext(true);
