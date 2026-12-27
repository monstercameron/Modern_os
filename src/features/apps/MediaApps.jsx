import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useWindowField, indexUnder } from '../session/appState.js';
import {
  Play, Pause, SkipForward, SkipBack, Shuffle, Repeat, Volume2, VolumeX,
  Mic, Square, Eraser, Undo2, ChevronLeft, ChevronRight, Heart, Gauge,
} from 'lucide-react';
import {
  AppFrame, Button, Card, Row, Muted, Meter, Tag, Empty, SectionTitle,
  Stat, Segmented, Toggle, Sparkline,
} from './AppFrame.jsx';
import { TRACKS, PHOTOS } from './demoData.js';
import { useExampleState } from './exampleData.js';
import { useIntent } from './intents.js';
import { useTileWidget } from '../wm/tileWidget.js';
import {
  LIBRARY, itemOf, pause, play, positionOf, seek, setOption, skip as skipIn, toggle, usePlayback,
} from './playback.js';
import { useSettings } from '../../hooks/useSettings.jsx';

const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const lenToSeconds = (len) => {
  const [m, s] = len.split(':').map(Number);
  return m * 60 + s;
};

/* ----------------------------------------------------------------- Music */

export function MusicApp() {
  const playback = usePlayback();
  const { settings, updateSetting } = useSettings();
  const volume = settings.system.volume;
  const { id, playing, shuffle, repeat, muted } = playback.music;
  const current = LIBRARY.music.findIndex((x) => x.id === id);
  const track = LIBRARY.music[current];
  const total = track.duration;
  const elapsed = positionOf(playback, 'music', id);
  const [liked, setLiked] = useExampleState('music.liked', [1]);

  const skip = (n) => skipIn('music', n);
  const setVolume = (v) => { updateSetting('system.volume', v); setOption('music', 'muted', false); };
  const toggleLike = (key) => setLiked((prev) => (prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]));

  useTileWidget(
    { title: track.title, artist: track.artist, playing, elapsed, duration: total },
    { toggle: () => toggle('music') },
  );

  return (
    <AppFrame
      appId="music"
      title="Music"
      subtitle={`${track.title} — ${track.artist}${playing ? ' · playing' : ''}`}
      toolbar={
        <>
          <Button active={shuffle} onClick={() => setOption('music', 'shuffle', !shuffle)} title="Shuffle"><Shuffle size={12} /></Button>
          <Button active={repeat} onClick={() => setOption('music', 'repeat', !repeat)} title="Repeat one"><Repeat size={12} /></Button>
        </>
      }
      console={{
        intro: 'Music console. Play, pause, skip, set the volume, or name a track.',
        suggestions: ['play', 'next', 'volume 30', "what's playing?"],
        handler: async (t) => {
          const q = t.toLowerCase();
          if (/pause|stop/.test(q)) { pause('music'); return 'Paused.'; }
          if (/play|resume/.test(q) && !/playing/.test(q)) {
            const named = TRACKS.findIndex((x) => q.includes(x.title.toLowerCase()));
            if (named >= 0) play('music', TRACKS[named].id, { restart: true });
            else play('music');
            return `Playing "${named >= 0 ? TRACKS[named].title : track.title}".`;
          }
          if (/next|skip/.test(q)) { skip(1); return 'Skipped forward.'; }
          if (/previous|back/.test(q)) { skip(-1); return 'Back one track.'; }
          if (/^volume|set volume/.test(q)) {
            const n = parseInt(q.replace(/\D+/g, ''), 10);
            if (!Number.isNaN(n)) { setVolume(Math.min(100, n)); return `Volume ${Math.min(100, n)}%.`; }
          }
          if (/shuffle/.test(q)) { setOption('music', 'shuffle', !shuffle); return `Shuffle ${shuffle ? 'off' : 'on'}.`; }
          if (/playing|what/.test(q)) return `${track.title} — ${track.artist} (${track.album}), ${mmss(elapsed)} of ${track.len}.`;
          if (/liked|favourite|favorite/.test(q)) {
            const l = TRACKS.filter((x) => liked.includes(x.id));
            return l.length ? l.map((x) => `- ${x.title}`).join('\n') : 'Nothing liked yet.';
          }
          return null;
        },
      }}
    >
      <div className="p-3 space-y-3">
        <Card className="p-3">
          <div className="flex items-center gap-3">
            <div className="w-14 h-14 grid place-items-center text-xl shrink-0"
              style={{ backgroundColor: 'var(--theme-accent-soft)', borderRadius: 'var(--theme-radius-sm)' }}>♪</div>
            <div className="min-w-0 flex-1">
              <div className="font-semibold truncate">{track.title}</div>
              <Muted className="text-[12px] truncate block">{track.artist} · {track.album}</Muted>
            </div>
            <button onClick={() => toggleLike(track.id)} aria-label="Like">
              <Heart size={15} fill={liked.includes(track.id) ? 'currentColor' : 'none'}
                style={{ color: liked.includes(track.id) ? 'var(--theme-danger)' : 'var(--theme-text-muted)' }} />
            </button>
          </div>

          <div className="mt-3">
            <input
              type="range" min={0} max={total} value={elapsed}
              onChange={(e) => seek('music', Number(e.target.value))}
              aria-label="Seek" className="w-full"
            />
            <div className="flex justify-between">
              <Muted className="text-[10px] font-mono">{mmss(elapsed)}</Muted>
              <Muted className="text-[10px] font-mono">{track.len}</Muted>
            </div>
          </div>

          <div className="flex items-center gap-2 mt-2">
            <div className="flex items-center gap-2 flex-1">
              <button onClick={() => setOption('music', 'muted', !muted)} aria-label={muted ? 'Unmute' : 'Mute'}>
                {muted || volume === 0 ? <VolumeX size={13} /> : <Volume2 size={13} />}
              </button>
              <input type="range" min={0} max={100} value={muted ? 0 : volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label="Volume" className="w-20" />
            </div>
            <div className="flex items-center gap-2">
              <Button variant="ghost" onClick={() => skip(-1)} aria-label="Previous"><SkipBack size={15} /></Button>
              <Button variant="accent" onClick={() => toggle('music')} aria-label={playing ? 'Pause' : 'Play'}>
                {playing ? <Pause size={15} /> : <Play size={15} />}
              </Button>
              <Button variant="ghost" onClick={() => skip(1)} aria-label="Next"><SkipForward size={15} /></Button>
            </div>
            <div className="flex-1" />
          </div>
        </Card>

        <div>
          <SectionTitle action={<Muted className="text-[10px]">{liked.length} liked</Muted>}>All tracks</SectionTitle>
          {TRACKS.map((t, i) => (
            <Row key={t.id} selected={i === current} onClick={() => play('music', t.id, { restart: true })}
              className="flex items-center gap-2">
              <span className="w-4 shrink-0 grid place-items-center">
                {i === current && playing
                  ? <span className="flex gap-[2px] items-end h-3">
                      {[0, 1, 2].map((b) => (
                        <span key={b} className="w-[2px]" style={{
                          height: `${5 + ((i + b * 3) % 3) * 3}px`,
                          backgroundColor: 'var(--theme-accent)',
                          animation: `pulse .8s ${b * 0.12}s infinite`,
                        }} />
                      ))}
                    </span>
                  : <Muted className="text-[10px] font-mono">{i + 1}</Muted>}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[12px] truncate">{t.title}</div>
                <Muted className="text-[10px] truncate block">{t.artist}</Muted>
              </div>
              {liked.includes(t.id) && <Heart size={10} fill="currentColor" style={{ color: 'var(--theme-danger)' }} />}
              <Muted className="text-[10px] font-mono shrink-0">{t.len}</Muted>
            </Row>
          ))}
        </div>
      </div>
    </AppFrame>
  );
}

/* ---------------------------------------------------------------- Photos */

export function PhotosApp() {
  const [album, setAlbum] = useWindowField('album', 'All', (v) => v === 'All' || PHOTOS.some((p) => p.album === v));
  const [index, setIndex] = useWindowField('photo', null, (v) => v === null || indexUnder(PHOTOS.filter((p) => album === 'All' || p.album === album).length)(v));
  const [favourites, setFavourites] = useExampleState('photos.favourites', []);
  const albums = ['All', ...new Set(PHOTOS.map((p) => p.album))];
  const shown = album === 'All' ? PHOTOS : PHOTOS.filter((p) => p.album === album);
  const photo = index === null ? null : shown[index];

  const step = (n) => setIndex((i) => (i === null ? 0 : (i + n + shown.length) % shown.length));

  // Arrow keys drive the lightbox once it is open.
  useEffect(() => {
    if (index === null) return undefined;
    const onKey = (e) => {
      if (e.key === 'ArrowRight') { e.stopPropagation(); step(1); }
      if (e.key === 'ArrowLeft') { e.stopPropagation(); step(-1); }
      if (e.key === 'Escape') { e.stopPropagation(); setIndex(null); }
    };
    const frame = document.querySelector('[data-app-frame="photos"]');
    frame?.addEventListener('keydown', onKey);
    return () => frame?.removeEventListener('keydown', onKey);
  }, [index, shown.length]);

  const toggleFav = (id) => setFavourites((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <AppFrame
      appId="photos"
      title="Photos"
      subtitle={`${shown.length} in ${album} · ${favourites.length} favourites`}
      console={{
        intro: 'Photos console. Filter by album, or open one.',
        suggestions: ['show trips', 'how many photos?', 'open rooftop'],
        handler: async (t) => {
          const q = t.toLowerCase();
          const hitAlbum = albums.find((a) => q.includes(a.toLowerCase()));
          if (hitAlbum) { setAlbum(hitAlbum); setIndex(null); return `Showing ${hitAlbum}.`; }
          const hitPhoto = shown.findIndex((p) => q.includes(p.title.toLowerCase().split(' ')[0]));
          if (hitPhoto >= 0) { setIndex(hitPhoto); return `Opened "${shown[hitPhoto].title}".`; }
          if (/how many|count/.test(q)) return `${PHOTOS.length} photos across ${albums.length - 1} albums.`;
          return null;
        },
      }}
      sidebar={
        <div className="py-2">
          {albums.map((a) => (
            <Row key={a} selected={album === a} onClick={() => { setAlbum(a); setIndex(null); }}
              className="flex items-center">
              <span className="text-[12px] flex-1">{a}</span>
              <Muted className="text-[10px]">{a === 'All' ? PHOTOS.length : PHOTOS.filter((p) => p.album === a).length}</Muted>
            </Row>
          ))}
        </div>
      }
    >
      {photo ? (
        <div className="h-full flex flex-col">
          <div className="flex-1 grid place-items-center p-4 relative">
            <button onClick={() => step(-1)} aria-label="Previous photo"
              className="absolute left-2 p-2" style={{ color: 'var(--theme-text-muted)' }}><ChevronLeft size={20} /></button>
            <div className="w-full max-w-md aspect-[4/3] grid place-items-center text-white text-sm"
              style={{ backgroundColor: photo.tone, borderRadius: 'var(--theme-radius)' }}>
              {photo.title}
            </div>
            <button onClick={() => step(1)} aria-label="Next photo"
              className="absolute right-2 p-2" style={{ color: 'var(--theme-text-muted)' }}><ChevronRight size={20} /></button>
          </div>
          <div className="p-3 border-t flex items-center gap-2" style={{ borderColor: 'var(--theme-border)' }}>
            <div className="min-w-0">
              <div className="text-[12px] font-medium truncate">{photo.title}</div>
              <Muted className="text-[10px]">{photo.album} · {photo.date} · {index + 1} of {shown.length}</Muted>
            </div>
            <Button className="ml-auto" onClick={() => toggleFav(photo.id)}>
              <Heart size={12} fill={favourites.includes(photo.id) ? 'currentColor' : 'none'} />
            </Button>
            <Button onClick={() => setIndex(null)}>Back</Button>
          </div>
        </div>
      ) : (
        <div className="p-3 grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(94px, 1fr))' }}>
          {shown.map((p, i) => (
            <button key={p.id} onClick={() => setIndex(i)}
              className="aspect-square relative overflow-hidden text-left transition-transform hover:scale-[1.03]"
              style={{ backgroundColor: p.tone, borderRadius: 'var(--theme-radius-sm)', transitionDuration: 'var(--motion-fast)' }}>
              <span className="absolute bottom-1 left-1.5 right-1.5 text-[10px] text-white truncate">{p.title}</span>
              {favourites.includes(p.id) && (
                <Heart size={11} fill="currentColor" className="absolute top-1.5 right-1.5" style={{ color: '#fff' }} />
              )}
            </button>
          ))}
        </div>
      )}
    </AppFrame>
  );
}

/* ----------------------------------------------------------------- Video */

export function VideoApp() {
  const playback = usePlayback();
  const { id, playing } = playback.video;
  const item = itemOf('video', id);
  const at = positionOf(playback, 'video', id);
  const pos = Math.round((at / item.duration) * 100);
  const setPos = (percent) => seek('video', (percent / 100) * item.duration);
  const setPlaying = (on) => (on ? play('video') : pause('video'));
  const upNext = LIBRARY.video.filter((v) => v.id !== id);
  const [quality, setQuality] = useWindowField('quality', '1080p');
  const [captions, setCaptions] = useWindowField('captions', false);
  useIntent('video', ({ action }) => { if (action === 'resume') play('video'); });

  return (
    <AppFrame
      appId="video"
      title="Video"
      subtitle={`${item.title} · ${quality}${captions ? ' · CC' : ''}`}
      toolbar={<Segmented options={['720p', '1080p', '4K']} value={quality} onChange={setQuality} />}
      console={{
        intro: 'Video console. Play, pause, seek, or change quality.',
        suggestions: ['play', 'seek 75', 'captions on'],
        handler: async (t) => {
          const q = t.toLowerCase();
          if (/pause/.test(q)) { setPlaying(false); return 'Paused.'; }
          if (/play/.test(q)) { setPlaying(true); return 'Playing.'; }
          if (/caption|subtitle/.test(q)) { const on = !/off/.test(q); setCaptions(on); return `Captions ${on ? 'on' : 'off'}.`; }
          if (/4k|1080|720/.test(q)) { const m = q.match(/4k|1080p?|720p?/)[0]; setQuality(m === '4k' ? '4K' : m.endsWith('p') ? m : `${m}p`); return `Quality ${m}.`; }
          if (/seek/.test(q)) { const n = parseInt(q.replace(/\D+/g, ''), 10); if (!Number.isNaN(n)) { setPos(Math.min(100, n)); return `Seeked to ${n}%.`; } }
          return null;
        },
      }}
    >
      <div className="p-3 space-y-3">
        <div className="aspect-video grid place-items-center relative overflow-hidden"
          style={{ backgroundColor: '#000', borderRadius: 'var(--theme-radius-sm)' }}>
          <button onClick={() => toggle('video')} aria-label={playing ? 'Pause' : 'Play'}
            className="w-12 h-12 grid place-items-center transition-transform hover:scale-110"
            style={{ backgroundColor: 'var(--theme-accent)', color: 'var(--theme-accent-text)', borderRadius: '50%', transitionDuration: 'var(--motion-fast)' }}>
            {playing ? <Pause size={18} /> : <Play size={18} />}
          </button>
          {captions && (
            <div className="absolute bottom-6 px-2 py-1 text-[11px] text-white" style={{ backgroundColor: 'rgba(0,0,0,.6)' }}>
              …the tide retreats, and the shoreline changes shape overnight.
            </div>
          )}
          <input type="range" min={0} max={100} value={pos} onChange={(e) => setPos(Number(e.target.value))}
            aria-label="Seek" className="absolute bottom-1 left-2 right-2 w-auto" />
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <Muted className="text-[11px] font-mono">{mmss(at)} / {mmss(item.duration)}</Muted>
          <Tag tone={playing ? 'accent' : 'default'}>{playing ? 'Playing' : 'Paused'}</Tag>
          <label className="flex items-center gap-1.5 text-[11px] ml-auto">
            <Toggle checked={captions} onChange={setCaptions} label="Captions" /> Captions
          </label>
        </div>
        <Card className="p-3">
          <SectionTitle>Up next</SectionTitle>
          {upNext.map((v, i) => (
            <Row key={v.id} onClick={() => play('video', v.id, { restart: true })} className="flex items-center gap-2 px-0">
              <Muted className="text-[10px] font-mono w-4">{i + 1}</Muted>
              <span className="text-[12px] flex-1">{v.title}</span>
              <Muted className="text-[10px]">{mmss(v.duration)}</Muted>
            </Row>
          ))}
        </Card>
      </div>
    </AppFrame>
  );
}

/* --------------------------------------------------- Voice / audio recorder */

const SAMPLE_CLIPS = [
  { id: 1, name: 'Standup notes', len: '1:04' },
  { id: 2, name: 'Layout idea', len: '0:38' },
];
const toSeconds = (len) => {
  const [m, s] = len.split(':').map(Number);
  return m * 60 + s;
};

function RecorderLike({ appId, title }) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [levels, setLevels] = useState(() => Array(28).fill(8));
  const [clips, setClips] = useExampleState(`${appId}.clips`, SAMPLE_CLIPS);
  /** The clip being played back, and how far in. */
  const [playback, setPlayback] = useState(null);
  const playingId = playback?.id;

  useEffect(() => {
    if (playingId === undefined) return undefined;
    const t = setInterval(() => setPlayback((p) => (
      p && (p.at + 1 >= p.length ? null : { ...p, at: p.at + 1 })
    )), 1000);
    return () => clearInterval(t);
  }, [playingId]);

  const playClip = (c) => setPlayback((p) => (
    p?.id === c.id ? null : { id: c.id, at: 0, length: toSeconds(c.len) }
  ));

  useEffect(() => {
    if (!recording) return undefined;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    const l = setInterval(() => setLevels((prev) => [...prev.slice(1), 10 + Math.round(Math.random() * 75)]), 110);
    return () => { clearInterval(t); clearInterval(l); };
  }, [recording]);

  const stop = () => {
    if (seconds > 0) {
      setClips((prev) => [{ id: Date.now(), name: `Clip ${prev.length + 1}`, len: mmss(seconds) }, ...prev]);
    }
    setRecording(false);
    setSeconds(0);
    setLevels(Array(28).fill(8));
  };

  useTileWidget({
    recording,
    // The recording's length, or how far into the clip being played.
    seconds: !recording && playback ? playback.at : seconds,
    levels: recording ? levels : null,
    playing: clips.find((c) => c.id === playingId)?.name ?? null,
    clips: clips.length,
    latest: clips[0] ? { name: clips[0].name, len: clips[0].len } : null,
  }, { record: () => setRecording(true), stop });

  return (
    <AppFrame
      appId={appId}
      title={title}
      subtitle={recording ? `Recording · ${mmss(seconds)}` : `${clips.length} clips`}
      console={{
        intro: `${title} console. Start and stop recording, or list clips.`,
        suggestions: ['start recording', 'stop', 'list clips'],
        handler: async (t) => {
          const q = t.toLowerCase();
          if (/start|record/.test(q)) { setRecording(true); return 'Recording started.'; }
          if (/stop/.test(q)) { stop(); return 'Stopped and saved.'; }
          if (/list|clip/.test(q)) return clips.map((c) => `- ${c.name} (${c.len})`).join('\n');
          if (/delete|clear/.test(q)) { setClips([]); return 'Cleared all clips.'; }
          return null;
        },
      }}
    >
      <div className="p-3 space-y-3">
        <Card className="p-4 grid place-items-center gap-3">
          <div className="flex items-end gap-[3px] h-14 w-full justify-center">
            {levels.map((v, i) => (
              <div key={i} className="w-1.5"
                style={{
                  height: `${v}%`,
                  backgroundColor: recording ? 'var(--theme-accent)' : 'var(--theme-border)',
                  transition: 'height var(--motion-fast) linear',
                  borderRadius: 1,
                }} />
            ))}
          </div>
          <div className="font-mono text-lg tabular-nums">{mmss(seconds)}</div>
          {recording
            ? <Button variant="danger" onClick={stop}><Square size={13} /> Stop</Button>
            : <Button variant="accent" onClick={() => setRecording(true)}><Mic size={13} /> Record</Button>}
        </Card>
        <div>
          <SectionTitle>Clips</SectionTitle>
          {clips.length === 0 && <Empty title="No clips" hint="Press Record to make one." />}
          {clips.map((c) => (
            <Card key={c.id} className="flex items-center gap-2 px-3 py-2 mb-1.5">
              <button onClick={() => playClip(c)} aria-label={`${playback?.id === c.id ? 'Stop' : 'Play'} ${c.name}`}>
                {playback?.id === c.id ? <Square size={12} /> : <Play size={12} />}
              </button>
              <span className="text-[12px] flex-1 truncate">{c.name}</span>
              <Muted className="text-[10px] font-mono">
                {playback?.id === c.id ? `${mmss(playback.at)} / ${c.len} · silent demo` : c.len}
              </Muted>
              <button onClick={() => setClips((p) => p.filter((x) => x.id !== c.id))}
                aria-label="Delete clip" style={{ color: 'var(--theme-danger)' }}>×</button>
            </Card>
          ))}
        </div>
      </div>
    </AppFrame>
  );
}

export const VoiceApp = () => <RecorderLike appId="voice" title="Voice" />;
export const AudioRecorderApp = () => <RecorderLike appId="recorder" title="Recorder" />;

/* ---------------------------------------------------------------- Camera */

const FILTERS = {
  none: 'none',
  mono: 'grayscale(1)',
  warm: 'sepia(.45) saturate(1.4)',
  cool: 'hue-rotate(180deg) saturate(1.2)',
};

export function CameraApp() {
  const [shots, setShots] = useExampleState('camera.shots', []);
  const [filter, setFilter] = useWindowField('filter', 'none', (v) => Object.hasOwn(FILTERS, v));
  const [countdown, setCountdown] = useState(0);

  const capture = () => setShots((prev) => [
    { id: Math.max(Date.now(), (prev[0]?.id ?? 0) + 1), tone: `hsl(${(prev.length * 57) % 360} 55% 45%)`, filter },
    ...prev,
  ].slice(0, 12));

  const timed = () => setCountdown(3);
  // One tick at a time, so closing the camera cancels the shot.
  useEffect(() => {
    if (!countdown) return undefined;
    const id = setTimeout(() => {
      if (countdown === 1) capture();
      setCountdown(countdown - 1);
    }, 700);
    return () => clearTimeout(id);
  }, [countdown]);

  return (
    <AppFrame
      appId="camera"
      title="Camera"
      subtitle={`${shots.length} shots · ${filter} filter`}
      toolbar={<Segmented options={Object.keys(FILTERS)} value={filter} onChange={setFilter} />}
      console={{
        intro: 'Camera console. Take a shot, use the timer, or change filter.',
        suggestions: ['take a photo', 'timer', 'filter mono'],
        handler: async (t) => {
          const q = t.toLowerCase();
          if (/timer|countdown/.test(q)) { timed(); return 'Three, two, one…'; }
          if (/take|shot|photo|capture/.test(q)) { capture(); return 'Captured.'; }
          if (/clear/.test(q)) { setShots([]); return 'Roll cleared.'; }
          const f = Object.keys(FILTERS).find((k) => q.includes(k));
          if (f) { setFilter(f); return `Filter set to ${f}.`; }
          return null;
        },
      }}
    >
      <div className="p-3 space-y-3">
        <div className="aspect-video grid place-items-center relative overflow-hidden"
          style={{
            background: 'linear-gradient(135deg, var(--theme-surface-alt), var(--theme-background))',
            borderRadius: 'var(--theme-radius-sm)',
            filter: FILTERS[filter],
          }}>
          {countdown > 0
            ? <div className="text-5xl font-semibold" style={{ color: 'var(--theme-accent)' }}>{countdown}</div>
            : <Muted className="text-[12px]">Viewfinder (simulated)</Muted>}
          <button onClick={capture} aria-label="Shutter"
            className="absolute bottom-3 w-11 h-11 border-4"
            style={{ borderColor: 'var(--theme-accent)', backgroundColor: 'var(--theme-surface)', borderRadius: '50%' }} />
          <Button className="absolute bottom-4 right-3" onClick={timed}>Timer</Button>
        </div>
        {shots.length === 0
          ? <Empty title="No shots yet" hint="Press the shutter, or say “take a photo” in the console." />
          : (
            <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(70px, 1fr))' }}>
              {shots.map((s) => (
                <div key={s.id} className="aspect-square"
                  style={{ backgroundColor: s.tone, filter: FILTERS[s.filter], borderRadius: 'var(--theme-radius-sm)' }} />
              ))}
            </div>
          )}
      </div>
    </AppFrame>
  );
}

/* --------------------------------------------------------------- Drawing */

export function DrawingApp() {
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const [savedStrokes, saveStrokes] = useExampleState('drawing', []);
  const strokes = useRef(savedStrokes);
  const [color, setColor] = useWindowField('color', '#60a5fa');
  const [size, setSize] = useWindowField('size', 4);
  const palette = ['#60a5fa', '#e3008c', '#7fba00', '#f7a600', '#ffffff', '#111111'];

  const paint = (e) => {
    if (!drawing.current) return;
    const c = canvasRef.current;
    const r = c.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * c.width;
    const y = ((e.clientY - r.top) / r.height) * c.height;
    const ctx = c.getContext('2d');
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    strokes.current.at(-1)?.push({ x, y, color, size });
  };

  const redraw = () => {
    const c = canvasRef.current;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    for (const stroke of strokes.current) {
      for (const p of stroke) {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  const commit = (next) => { strokes.current = next; saveStrokes(next); };
  const undo = () => commit(strokes.current.slice(0, -1));
  const clear = () => commit([]);
  const endStroke = () => {
    if (!drawing.current) return;
    drawing.current = false;
    commit([...strokes.current]);
  };

  // Also repaints what was there when the window comes back.
  useEffect(() => {
    strokes.current = savedStrokes;
    if (savedStrokes.length || canvasRef.current?.dataset.painted) {
      redraw();
      canvasRef.current.dataset.painted = 'true';
    }
  }, [savedStrokes]);

  return (
    <AppFrame
      appId="drawing"
      title="Drawing"
      subtitle={`${size}px brush · click and drag`}
      toolbar={
        <>
          <div className="flex items-center gap-1">
            {palette.map((c) => (
              <button key={c} onClick={() => setColor(c)} aria-label={`Colour ${c}`}
                aria-pressed={color === c}
                className="w-6 h-6 border transition-transform hover:scale-125"
                style={{ backgroundColor: c, borderColor: color === c ? 'var(--theme-text)' : 'transparent' }} />
            ))}
          </div>
          <input type="range" min={1} max={20} value={size} onChange={(e) => setSize(Number(e.target.value))}
            aria-label="Brush size" className="w-16" />
          <div className="flex items-center gap-1">
            <Button variant="ghost" onClick={undo} disabled={!savedStrokes.length} title="Undo" aria-label="Undo"><Undo2 size={13} /></Button>
            <Button variant="ghost" onClick={clear} disabled={!savedStrokes.length} title="Clear" aria-label="Clear"><Eraser size={13} /></Button>
          </div>
        </>
      }
      console={{
        intro: 'Drawing console. Change colour or size, undo, or clear.',
        suggestions: ['color pink', 'size 12', 'undo', 'clear'],
        handler: async (t) => {
          const q = t.toLowerCase();
          if (/clear/.test(q)) { clear(); return 'Canvas cleared.'; }
          if (/undo/.test(q)) { undo(); return 'Undid the last stroke.'; }
          if (/size|brush/.test(q)) { const n = parseInt(q.replace(/\D+/g, ''), 10); if (n) { setSize(Math.min(20, n)); return `Brush is ${Math.min(20, n)}px.`; } }
          const map = { blue: '#60a5fa', pink: '#e3008c', green: '#7fba00', orange: '#f7a600', white: '#ffffff', black: '#111111' };
          const found = Object.keys(map).find((k) => q.includes(k));
          if (found) { setColor(map[found]); return `Brush is now ${found}.`; }
          return null;
        },
      }}
    >
      <canvas
        ref={canvasRef}
        width={900}
        height={560}
        className="w-full h-full cursor-crosshair"
        style={{ backgroundColor: 'var(--theme-surface-alt)' }}
        onPointerDown={(e) => { drawing.current = true; strokes.current = [...strokes.current, []]; paint(e); }}
        onPointerMove={paint}
        onPointerUp={endStroke}
        onPointerLeave={endStroke}
      />
    </AppFrame>
  );
}

/* --------------------------------------------------------------- Podcast */

export function PodcastApp() {
  const playback = usePlayback();
  const { id: currentId, playing, rate } = playback.podcast;
  const shows = LIBRARY.podcast.map((x) => ({
    id: x.id,
    title: x.show,
    ep: x.title,
    len: Math.round(x.duration / 60),
    progress: (positionOf(playback, 'podcast', x.id) / x.duration) * 100,
  }));
  const current = shows.find((s) => s.id === currentId);
  const listened = mmss(positionOf(playback, 'podcast', currentId));
  const setRate = (r) => setOption('podcast', 'rate', r);
  const listen = (key) => play('podcast', key);

  useTileWidget({
    show: current.title,
    title: current.ep,
    playing,
    elapsed: positionOf(playback, 'podcast', currentId),
    duration: itemOf('podcast', currentId).duration,
  }, { toggle: () => toggle('podcast') });

  return (
    <AppFrame
      appId="podcast"
      title="Podcasts"
      subtitle={`${shows.length} subscriptions · ${rate}× speed`}
      toolbar={<Segmented options={[{ value: 1, label: '1×' }, { value: 1.5, label: '1.5×' }, { value: 2, label: '2×' }]} value={rate} onChange={setRate} />}
      console={{
        intro: 'Podcast console. Play a show, change speed, or see what is unplayed.',
        suggestions: ['what is unplayed?', 'play design notes', 'speed 2'],
        handler: async (t) => {
          const q = t.toLowerCase();
          if (/unplayed|new/.test(q)) {
            const u = shows.filter((s) => s.progress === 0);
            return u.length ? u.map((s) => `- ${s.title}: ${s.ep}`).join('\n') : 'Everything is started.';
          }
          if (/speed|rate/.test(q)) { const n = parseFloat(q.replace(/[^\d.]/g, '')); if (n) { setRate(n); return `Speed ${n}×.`; } }
          if (/pause/.test(q)) { pause('podcast'); return 'Paused.'; }
          const hit = shows.find((s) => q.includes(s.title.toLowerCase().split(' ')[0]));
          if (hit) { listen(hit.id); return `Playing "${hit.ep}".`; }
          return null;
        },
      }}
    >
      <div className="p-3 space-y-3">
        <Card className="p-3">
          <Muted className="text-[10px] uppercase tracking-wider">Now playing</Muted>
          <div className="font-semibold">{current.ep}</div>
          <Muted className="text-[12px] block mb-2">{current.title} · {current.len} min</Muted>
          <Meter value={current.progress} />
          <div className="flex items-center gap-2 mt-2">
            <Muted className="text-[10px] font-mono">
              {listened} / {current.len} min
            </Muted>
            <Button variant="accent" className="ml-auto" onClick={() => toggle('podcast')}>
              {playing ? <Pause size={13} /> : <Play size={13} />} {playing ? 'Pause' : 'Play'}
            </Button>
          </div>
        </Card>
        <div>
          <SectionTitle>Library</SectionTitle>
          {shows.map((s) => (
            <Row key={s.id} selected={s.id === currentId} onClick={() => listen(s.id)}>
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-[12px] truncate">{s.ep}</div>
                  <Muted className="text-[10px] truncate block">{s.title} · {s.len} min</Muted>
                </div>
                <Tag tone={s.progress >= 100 ? 'success' : s.progress > 0 ? 'accent' : 'default'}>
                  {s.progress >= 100 ? 'Played' : s.progress > 0 ? `${Math.round(s.progress)}%` : 'New'}
                </Tag>
              </div>
            </Row>
          ))}
        </div>
      </div>
    </AppFrame>
  );
}
