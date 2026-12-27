/**
 * The "Workload B" sample: a saved layout to try snapshots with.
 *
 * Added once. A layout of that name already there is the user's and is left
 * alone, and one they have deleted does not come back.
 */

import { read, write } from '../../services/persistence.js';
import { addLayout, getLayouts } from '../layouts/savedLayouts.js';

export const SAMPLE_ID = 'sample-workload-b';
export const SAMPLE_NAME = 'Workload B';
/** Set once the sample has been offered, whatever became of it. */
export const SEEDED = 'snapshots.sample';

const tile = (id, appId, title, b) => ({
  id, appId, t: title, b, sn: 'NONE', z: 1000, m: false, floating: false,
});

/** Mail on the left, Chat over Calendar on the right. */
export const sampleDesktop = () => ({
  v: 1,
  viewport: { w: 1440, h: 900 },
  activeId: 'sample-mail',
  windows: [
    tile('sample-mail', 'email', 'Email', { x: 8, y: 48, w: 708, h: 844 }),
    tile('sample-chat', 'chat', 'Chat', { x: 724, y: 48, w: 708, h: 418 }),
    tile('sample-calendar', 'calendar', 'Calendar', { x: 724, y: 474, w: 708, h: 418 }),
  ],
  layout: {
    type: 'split',
    dir: 'v',
    ratio: 0.5,
    a: { type: 'leaf', id: 'sample-mail' },
    b: {
      type: 'split', dir: 'h', ratio: 0.5,
      a: { type: 'leaf', id: 'sample-chat' },
      b: { type: 'leaf', id: 'sample-calendar' },
    },
  },
  focusView: null,
  focusMemory: null,
  hidden: [],
});

/** @returns {boolean} true when the sample was added just now */
export function seedSample() {
  if (read(SEEDED, false)) return false;
  const taken = getLayouts().some(
    (e) => e.id === SAMPLE_ID || e.name.toLowerCase() === SAMPLE_NAME.toLowerCase(),
  );
  if (!taken) addLayout(SAMPLE_NAME, sampleDesktop(), { id: SAMPLE_ID });
  write(SEEDED, true);
  return !taken;
}
