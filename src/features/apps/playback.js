/**
 * Pretend playback for Music, Video and Podcasts.
 *
 * One clock, outside any component, so a track keeps going when its window is
 * minimised, and so the app, its tile and the notification centre's controls
 * are all looking at the same thing. Nothing is decoded and no sound is made.
 */
import { useSyncExternalStore } from 'react';
import { TRACKS } from './demoData.js';
import { getExample, onReset, setExample } from './exampleData.js';

const toSeconds = (len) => {
  const [m, s] = len.split(':').map(Number);
  return m * 60 + s;
};

export const LIBRARY = {
  music: TRACKS.map((t) => ({ ...t, duration: toSeconds(t.len) })),
  video: [
    { id: 'nature', title: 'Nature Documentary', duration: 45 * 60 },
    { id: 'coastlines', title: 'Coastlines', duration: 38 * 60 },
    { id: 'forest', title: 'Deep Forest', duration: 42 * 60 },
    { id: 'night', title: 'Night Skies', duration: 46 * 60 },
  ],
  podcast: [
    { id: 1, show: 'Interface Weekly', title: 'Tiling in the browser', duration: 42 * 60 },
    { id: 2, show: 'Design Notes', title: 'Against hamburger menus', duration: 28 * 60 },
    { id: 3, show: 'Platform Status', title: 'Container queries everywhere', duration: 35 * 60 },
  ],
};
const CHANNELS = Object.keys(LIBRARY);

const SEED_POSITIONS = { 'video:nature': 23 * 60 + 45, 'podcast:1': 25 * 60, 'podcast:3': 35 * 60 };

const idle = (channel) => ({
  id: LIBRARY[channel][0].id, playing: false, muted: false, shuffle: false, repeat: false, rate: 1,
});

const fresh = () => ({
  /** The channel last started: what the notification centre controls. */
  last: null,
  positions: getExample('playback.positions', SEED_POSITIONS),
  ...Object.fromEntries(CHANNELS.map((c) => [c, idle(c)])),
});

let state = null;
let timer = null;
const listeners = new Set();

export const getPlayback = () => (state ??= fresh());

export const itemOf = (channel, id) => LIBRARY[channel].find((x) => x.id === id) ?? LIBRARY[channel][0];
export const positionOf = (s, channel, id) => s.positions[`${channel}:${id}`] ?? 0;

function commit(next, { save = false } = {}) {
  state = next;
  if (save) setExample('playback.positions', SEED_POSITIONS, next.positions);
  const playing = CHANNELS.some((c) => next[c].playing);
  if (playing && !timer) timer = setInterval(tick, 1000);
  if (!playing && timer) {
    clearInterval(timer);
    timer = null;
  }
  listeners.forEach((fn) => fn());
}

const withChannel = (s, channel, changes) => ({ ...s, [channel]: { ...s[channel], ...changes } });
const withPosition = (s, channel, id, at) => ({ ...s, positions: { ...s.positions, [`${channel}:${id}`]: at } });

const neighbour = (s, channel, step) => {
  const list = LIBRARY[channel];
  const at = list.findIndex((x) => x.id === s[channel].id);
  if (s[channel].shuffle && list.length > 1) {
    // Anything but the one that is playing.
    const jump = 1 + Math.floor(Math.random() * (list.length - 1));
    return list[(at + jump) % list.length].id;
  }
  return list[(at + step + list.length) % list.length].id;
};

function tick() {
  let next = getPlayback();
  let ended = false;
  for (const channel of CHANNELS) {
    const { id, playing, rate, repeat } = next[channel];
    if (!playing) continue;
    const { duration } = itemOf(channel, id);
    const at = positionOf(next, channel, id) + rate;
    if (at < duration) {
      next = withPosition(next, channel, id, at);
      continue;
    }
    ended = true;
    if (repeat) next = withPosition(next, channel, id, 0);
    else if (channel === 'podcast') next = withChannel(withPosition(next, channel, id, duration), channel, { playing: false });
    else {
      const following = neighbour(next, channel, 1);
      next = withPosition(withChannel(withPosition(next, channel, id, 0), channel, { id: following }), channel, following, 0);
    }
  }
  commit(next, { save: ended });
}

/** Start `channel`, optionally on another item. `restart` begins it again. */
export function play(channel, id, { restart = false } = {}) {
  const s = getPlayback();
  const target = id ?? s[channel].id;
  const { duration } = itemOf(channel, target);
  let next = withChannel(s, channel, { id: target, playing: true });
  if (restart || positionOf(s, channel, target) >= duration) next = withPosition(next, channel, target, 0);
  commit({ ...next, last: channel }, { save: true });
}

export function pause(channel) {
  commit(withChannel(getPlayback(), channel, { playing: false }), { save: true });
}

export const toggle = (channel) => (getPlayback()[channel].playing ? pause(channel) : play(channel));

/** Previous (-1) or next (1), keeping the transport as it was. */
export function skip(channel, step) {
  const s = getPlayback();
  const id = neighbour(s, channel, step);
  commit(withPosition(withChannel(s, channel, { id }), channel, id, 0), { save: true });
}

export function seek(channel, seconds) {
  const s = getPlayback();
  const { id } = s[channel];
  const { duration } = itemOf(channel, id);
  commit(withPosition(s, channel, id, Math.max(0, Math.min(duration, seconds))), { save: true });
}

/** muted, shuffle, repeat, rate. */
export const setOption = (channel, key, value) => commit(withChannel(getPlayback(), channel, { [key]: value }));

export function resetPlayback() {
  if (timer) clearInterval(timer);
  timer = null;
  state = null;
  listeners.forEach((fn) => fn());
}
onReset(resetPlayback);

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const onPlayback = subscribe;

export const isPlaying = () => CHANNELS.some((c) => getPlayback()[c].playing);

/** What the session keeps: each channel's item and transport, and how far in. */
export function packPlayback() {
  const s = getPlayback();
  return {
    last: s.last,
    ...Object.fromEntries(CHANNELS.map((c) => [c, { ...s[c], at: positionOf(s, c, s[c].id) }])),
  };
}

export function unpackPlayback(saved) {
  let next = getPlayback();
  for (const channel of CHANNELS) {
    const was = saved?.[channel];
    const item = was && LIBRARY[channel].find((x) => x.id === was.id);
    if (!item) continue;
    next = withChannel(next, channel, {
      id: item.id,
      playing: was.playing === true,
      muted: was.muted === true,
      shuffle: was.shuffle === true,
      repeat: was.repeat === true,
      rate: was.rate > 0 && was.rate <= 4 ? was.rate : 1,
    });
    if (Number.isFinite(was.at)) {
      next = withPosition(next, channel, item.id, Math.max(0, Math.min(item.duration, was.at)));
    }
  }
  if (CHANNELS.includes(saved?.last)) next = { ...next, last: saved.last };
  commit(next);
}

export const usePlayback = () => useSyncExternalStore(subscribe, getPlayback);

export const clockTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
