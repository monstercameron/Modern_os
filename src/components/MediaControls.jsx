import React from 'react';
import { motion } from 'framer-motion';
import { Play, Pause, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { useSettings } from '../hooks/useSettings.jsx';
import {
  clockTime as formatTime, itemOf, pause, play, positionOf, seek, setOption, skip, usePlayback,
} from '../features/apps/playback.js';

/**
 * MediaControls - the player widget in the notification centre.
 *
 * It shows whatever Music, Video or Podcasts last started (see
 * features/apps/playback.js) and drives the same state those apps do. Volume is
 * the system volume.
 */
const MediaControls = () => {
  const playback = usePlayback();
  const { settings, updateSetting } = useSettings();
  const channel = playback.last;

  const current = channel ? itemOf(channel, playback[channel].id) : null;
  const track = current && {
    title: current.title,
    artist: current.artist ?? current.show ?? 'Video',
    album: current.album,
    duration: current.duration,
  };
  const isPlaying = channel ? playback[channel].playing : false;
  const isMuted = channel ? playback[channel].muted : false;
  const currentTime = channel ? positionOf(playback, channel, playback[channel].id) : 0;
  const volume = settings.system.volume / 100;

  const handlePlayPause = () => (isPlaying ? pause(channel) : play(channel));
  const handlePrevious = () => skip(channel, -1);
  const handleNext = () => skip(channel, 1);

  const fraction = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  };
  const handleProgressChange = (e) => seek(channel, fraction(e) * track.duration);
  const handleVolumeChange = (e) => {
    updateSetting('system.volume', Math.round(fraction(e) * 100));
    setOption(channel, 'muted', false);
  };
  const handleMuteToggle = () => setOption(channel, 'muted', !isMuted);

  const setLevel = (level) => {
    updateSetting('system.volume', Math.round(level * 100));
    setOption(channel, 'muted', false);
  };

  /** Arrows step a slider, Home and End jump to its ends. */
  const onSliderKey = (value, max, step, set) => (e) => {
    const next = {
      ArrowLeft: value - step,
      ArrowDown: value - step,
      ArrowRight: value + step,
      ArrowUp: value + step,
      Home: 0,
      End: max,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    set(Math.max(0, Math.min(max, next)));
  };

  /*
   * Nothing playing means nothing to show. This used to render a bordered box
   * with 'No media playing' and eight units of padding, which cost the
   * notification panel roughly 150px of height for the news that there is no
   * news. The section collapses instead.
   */
  if (!track) return null;

  const progress = track.duration > 0 ? (currentTime / track.duration) * 100 : 0;
  const displayVolume = isMuted ? 0 : volume;

  return (
    <motion.div
      className="p-4 border-b"
      style={{ borderColor: 'var(--theme-border)' }}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 400, damping: 30, mass: 0.8 }}
    >
      {/* Album Art and Info */}
      <div className="flex gap-3 mb-3">
        {/* Album Art */}
        <div className="w-14 h-14 overflow-hidden flex-shrink-0 bg-[var(--theme-surface-alt)]">
          <div className="w-full h-full flex items-center justify-center text-[var(--theme-text-muted)] text-xl">
            🎵
          </div>
        </div>

        {/* Track Info */}
        <div className="flex-1 min-w-0">
          <div className="font-medium truncate text-[12px] text-[var(--theme-text)]">
            {track.title}
          </div>
          <div className="text-[11px] truncate text-[var(--theme-text-muted)]">
            {track.artist}
          </div>
          <div className="text-[11px] truncate text-[var(--theme-text-muted)]">
            {track.album}
          </div>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="mb-3">
        <div
          className="h-1 bg-[var(--theme-border)] cursor-ew-resize relative group"
          role="slider"
          tabIndex={0}
          aria-label="Seek"
          aria-valuemin={0}
          aria-valuemax={Math.round(track.duration)}
          aria-valuenow={Math.round(currentTime)}
          aria-valuetext={`${formatTime(currentTime)} of ${formatTime(track.duration)}`}
          onKeyDown={onSliderKey(currentTime, track.duration, 5, (seconds) => seek(channel, seconds))}
          onClick={handleProgressChange}
        >
          <motion.div
            className="h-full relative bg-[var(--theme-accent)]"
            style={{ width: `${progress}%` }}
            initial={false}
            transition={{ type: 'spring', stiffness: 400, damping: 30, mass: 0.8 }}
          >
            {/* Progress thumb */}
            <div className="absolute right-0 top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-[var(--theme-accent)] opacity-0 group-hover:opacity-100 transition-opacity" />
          </motion.div>
        </div>
        <div className="flex justify-between text-[10px] tabular-nums mt-1 text-[var(--theme-text-muted)]">
          <span>{formatTime(currentTime)}</span>
          <span>{formatTime(track.duration)}</span>
        </div>
      </div>

      {/* Controls */}
      <div className="flex items-center justify-between mb-3">
        {/* Playback Controls */}
        <div className="flex items-center gap-2">
          <button
            className="p-1.5 transition-colors text-[var(--theme-text-muted)] hover:text-[var(--theme-text)]"
            onClick={handlePrevious}
            aria-label="Previous track"
          >
            <SkipBack className="w-5 h-5" />
          </button>

          <button
            className="p-2 rounded-full transition-colors bg-[var(--theme-accent)] text-[var(--theme-accent-text)]"
            onClick={handlePlayPause}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            data-accent-fill
          >
            {isPlaying ? (
              <Pause className="w-5 h-5" fill="currentColor" />
            ) : (
              <Play className="w-5 h-5" fill="currentColor" />
            )}
          </button>

          <button
            className="p-1.5 transition-colors text-[var(--theme-text-muted)] hover:text-[var(--theme-text)]"
            onClick={handleNext}
            aria-label="Next track"
          >
            <SkipForward className="w-5 h-5" />
          </button>
        </div>

        {/* Volume Control */}
        <div className="flex items-center gap-2">
          <button
            className="p-1.5 transition-colors text-[var(--theme-text-muted)] hover:text-[var(--theme-text)]"
            onClick={handleMuteToggle}
            aria-label={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted || volume === 0 ? (
              <VolumeX className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>

          <div
            className="w-20 h-1 bg-[var(--theme-border)] cursor-ew-resize relative group"
            role="slider"
            tabIndex={0}
            aria-label="Media volume"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(displayVolume * 100)}
            onKeyDown={onSliderKey(displayVolume, 1, 0.05, setLevel)}
          >
            <div
              className="h-full"
              onClick={handleVolumeChange}
            >
              <motion.div
                className="h-full relative bg-[var(--theme-accent)]"
                style={{ width: `${displayVolume * 100}%` }}
                initial={false}
                transition={{ type: 'spring', stiffness: 400, damping: 30, mass: 0.8 }}
              >
                <div className="absolute right-0 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-[var(--theme-accent)] opacity-0 group-hover:opacity-100 transition-opacity" />
              </motion.div>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
};

export default MediaControls;
