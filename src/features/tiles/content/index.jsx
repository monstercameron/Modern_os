/**
 * Tile Content Registry
 *
 * One real component per tile face, looked up by app id. Previously this was a
 * single if-chain inside a useCallback in Tile.jsx, which meant a tile face
 * could not hold state of its own without breaking the rules of hooks — the
 * Photos face tried, and only survived because an earlier duplicate branch
 * shadowed it.
 *
 * Every component here receives the same props, so adding a face is adding a
 * file and a line in the map at the bottom.
 *
 * @typedef {object} TileFaceProps
 * @property {object} app          - the APPS entry
 * @property {number} badge        - unread count for this app
 * @property {boolean} hovered     - pointer is over the tile
 * @property {boolean} badgePulse  - badge just changed, play the pulse
 * @property {Function} onQuick    - quick action from the tile face
 * @property {boolean} focused    - the tile is the keyboard selection
 * @property {object} liveliness  - what the tile has room for (tileLiveliness.js)
 */

import React, { useContext, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Mail, MessageCircle, Calendar, FileText, Image, Cloud, Play, Pause,
  SkipBack, SkipForward, Check, RefreshCw, PenLine, Reply, MessagesSquare, Plus,
  Navigation, BookOpen, FileCode, Phone, MessageSquare, Newspaper, Globe, ExternalLink,
} from 'lucide-react';
import { useMotion } from '../../../hooks/useMotion.js';
import { dispatch, actions } from '../../../kernel/index.js';
import { Flip, Slide, Roll, Peek, Marquee } from '../motionKit.jsx';
import { useTileFeed } from '../useTileFeed.js';
import { TileTab } from '../tileTab.js';
import { clockTime, itemOf, positionOf, skip, toggle, usePlayback } from '../../apps/playback.js';
import { CycleArt, Mosaic, PeekPanels, Scene, Scrim, useChangeCount, useTileFlip } from '../liveFaces.jsx';

const NUDGE = {
  transition: { type: 'spring', stiffness: 400, damping: 30, mass: 0.8 },
};

/**
 * A control that lives on a tile face. It keeps its presses and clicks to
 * itself, so using it never long-presses, depresses or launches the tile.
 */
function TileControlButton({ children, onClick, className = '', ...rest }) {
  const full = useMotion().level === 'full';
  const tabbable = useContext(TileTab);
  return (
    <motion.button
      type="button"
      data-tile-control
      tabIndex={tabbable ? 0 : -1}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); onClick?.(); }}
      initial="rest"
      whileHover="hover"
      // The press is the shell's own (services/pressFeedback.js).
      variants={full ? { rest: { scale: 1 }, hover: { scale: 1.06 } } : undefined}
      className={`cursor-pointer bg-black/30 border border-white/30 hover:bg-black/45 flex items-center justify-center gap-1 ${className}`}
      {...rest}
    >
      {children}
    </motion.button>
  );
}

/** An icon that nudges (or spins) when its control is hovered. */
function ControlIcon({ spin = false, children }) {
  const full = useMotion().level === 'full';
  return (
    <motion.span
      aria-hidden="true"
      className="inline-flex"
      variants={full ? { rest: { rotate: 0, y: 0 }, hover: spin ? { rotate: 360 } : { y: -1 } } : undefined}
    >
      {children}
    </motion.span>
  );
}

const LAYOUTS = {
  'horizontal-strip': 'flex flex-row gap-1',
  'vertical-stack': 'flex flex-col gap-1',
  'icon-pill': 'flex flex-row gap-1 self-start',
  toolbar: 'flex flex-row flex-wrap gap-1 w-full',
};

/** What a face has room to show right now. */
function viewOf({ liveliness, hovered, focused }) {
  const { controls, feed, localHeight } = liveliness;
  const live = controls.visibility === 'always'
    || (controls.visibility === 'hover' && (hovered || focused));
  // On a short tile the controls take the second line's place.
  const short = localHeight < 120;
  const lines = feed.detail === 'metric' || (live && short) ? 1 : 2;
  return { live, short, lines, extras: feed.detail === 'full' };
}

/**
 * The controls of a face, laid out for the tile's shape and trimmed to what it
 * can hold.
 *
 * Each item: { id, label, icon, onClick, text?, rank?, spin?, confirm? }. A
 * lower `rank` survives trimming longer; `confirm` leaves a tick behind, which
 * is needed because "Mark read" removes itself by working.
 */
function TileControls({ items, ...props }) {
  const { liveliness } = props;
  const { level } = useMotion();
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return undefined;
    const t = setTimeout(() => setDone(false), 900);
    return () => clearTimeout(t);
  }, [done]);

  const { layout, maxControls, showLabels } = liveliness.controls;
  const kept = [...items].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0)).slice(0, maxControls);
  const shown = items.filter((item) => kept.includes(item));
  const stacked = layout === 'vertical-stack';
  const pill = layout === 'icon-pill';
  const move = level === 'full' ? { y: 6 } : {};
  const duration = level === 'none' ? 0 : 0.16;

  return (
    <AnimatePresence initial={false}>
      {viewOf(props).live && (shown.length > 0 || done) && (
        <motion.div
          data-tile-controls={layout}
          className={`shrink-0 ${LAYOUTS[layout]}`}
          initial={{ opacity: 0, ...move }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: { duration: 0 } }}
          transition={{ duration }}
        >
          {shown.map((item) => {
            const text = showLabels && item.text;
            return (
              <TileControlButton
                key={item.id}
                aria-label={item.label}
                title={item.label}
                className={`min-w-0 px-2 py-1 text-[10px] font-medium ${text && !stacked ? 'flex-1' : ''} ${pill ? 'rounded-full' : ''}`}
                onClick={() => { if (item.confirm) setDone(true); item.onClick?.(); }}
              >
                <ControlIcon spin={item.spin}>{item.icon}</ControlIcon>
                {text && <span className="truncate">{item.text}</span>}
              </TileControlButton>
            );
          })}
          {done && (
            <motion.span
              data-tile-glyph="confirm"
              role="status"
              aria-label="Marked read"
              className="shrink-0 self-start px-2 py-1 bg-white/30"
              initial={level === 'full' ? { scale: 0.3, opacity: 0 } : { opacity: level === 'none' ? 1 : 0 }}
              animate={{ scale: 1, opacity: 1 }}
            >
              <Check size={11} />
            </motion.span>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const markRead = (appId) => ({
  id: 'read',
  label: 'Mark read',
  icon: <Check size={11} />,
  confirm: true,
  onClick: () => dispatch(actions.clearBadge(appId)),
});

/** Previous, play/pause and next for the media tiles, with play kept longest. */
function mediaItems({ playing, setPlaying, onStep }) {
  return [
    { id: 'prev', rank: 2, label: 'Previous', icon: <SkipBack size={11} />, onClick: () => onStep(-1) },
    {
      id: 'play',
      rank: 0,
      label: playing ? 'Pause' : 'Play',
      text: playing ? 'Pause' : 'Play',
      icon: <PlayGlyph playing={playing} />,
      onClick: () => setPlaying((p) => !p),
    },
    { id: 'next', rank: 1, label: 'Next', icon: <SkipForward size={11} />, onClick: () => onStep(1) },
  ];
}

/** Play and pause morphing into each other. */
function PlayGlyph({ playing }) {
  const { level } = useMotion();
  const full = level === 'full';
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span
        key={playing ? 'pause' : 'play'}
        className="inline-flex"
        initial={full ? { scale: 0.3, rotate: -90, opacity: 0 } : { opacity: 0 }}
        animate={{ scale: 1, rotate: 0, opacity: 1 }}
        exit={full ? { scale: 0.3, rotate: 90, opacity: 0 } : { opacity: 0 }}
        transition={{ duration: level === 'none' ? 0 : 0.14 }}
      >
        {playing ? <Pause size={11} /> : <Play size={11} />}
      </motion.span>
    </AnimatePresence>
  );
}

/** A position in a short playlist that wraps at both ends. */
const Frame = ({ children }) => (
  <div className="h-full flex flex-col justify-between">{children}</div>
);

const Head = ({ children }) => (
  <div className="flex items-start justify-between">{children}</div>
);

/**
 * The two-line preview a live tile shows under its title.
 *
 * The animation is chosen by the feed, not by the face: a headline that
 * replaces the last one flips, another message in a thread slides, a number
 * rolls. Faces pass the feed straight through and get the right movement.
 */
function LiveLine({ feed, fallback = null, lines = 2 }) {
  const { data, revision, effect } = feed;
  if (!data) return fallback;

  const body = (
    <>
      <Marquee className="font-medium text-[10px]">{data.headline}</Marquee>
      {lines > 1 && data.sub && <div className="text-white/70 text-[10px] truncate">{data.sub}</div>}
    </>
  );

  if (effect === 'flip') return <Flip trigger={revision} className="mt-1">{body}</Flip>;
  if (effect === 'slide') return <Slide trigger={revision} className={`mt-1 ${lines > 1 ? 'h-[26px]' : 'h-[15px]'}`}>{body}</Slide>;
  return <Peek trigger={revision} className="mt-1">{body}</Peek>;
}

const Hint = ({ children, mono = false }) => (
  <div className={`text-[9px] text-white/80 bg-black/20 px-2 py-1 ${mono ? 'font-mono' : ''}`}>
    {children}
  </div>
);

// ---------------------------------------------------------------- email

function EmailTile(props) {
  const { app, badge, badgePulse, onQuick } = props;
  const feed = useTileFeed('email');
  const { lines } = viewOf(props);
  return (
    <Frame>
      <Head>
        <div className="flex-1 min-w-0">
          <div className="font-semibold flex items-center gap-2">
            {app.title}
            {badge > 0 && (
              <motion.span
                className="text-xs bg-white/30 px-1.5 py-0.5 rounded"
                animate={badgePulse ? { scale: [1, 1.3, 1], rotate: [0, 10, -10, 0] } : { scale: 1, rotate: 0 }}
                transition={{ duration: 0.5, ease: 'easeOut' }}
              >
                {badge}
              </motion.span>
            )}
          </div>
          {badge > 0 && (
            <div className="text-white/90">
              <LiveLine
                feed={feed}
                lines={lines}
                fallback={<div className="text-[10px] mt-1 text-white/70">Nothing new</div>}
              />
            </div>
          )}
        </div>
        <Mail className="opacity-90" size={24} />
      </Head>
      <TileControls
        {...props}
        items={[
          { id: 'compose', label: 'Compose New', text: 'Compose', icon: <PenLine size={11} />, onClick: () => onQuick?.({ action: 'compose' }) },
          ...(badge > 0 ? [markRead(app.id)] : []),
        ]}
      />
    </Frame>
  );
}

// ------------------------------------------------------------- messages

function MessagesTile(props) {
  const { app, badge, onQuick } = props;
  const feed = useTileFeed('messages');
  const { lines, extras } = viewOf(props);
  return (
    <Frame>
      <Head>
        <div className="flex-1 min-w-0">
          <div className="font-semibold flex items-center gap-2">
            {app.title}
            {badge > 0 && <span className="text-xs bg-white/30 px-1.5 py-0.5 rounded">{badge}</span>}
          </div>
          {badge > 0 && <div className="text-white/90"><LiveLine feed={feed} lines={lines} /></div>}
        </div>
        <MessageCircle className="opacity-90" size={24} />
      </Head>
      {extras && badge > 0 && <Hint>⏰ 2 min ago</Hint>}
      <TileControls
        {...props}
        items={badge > 0 ? [
          { id: 'reply', label: 'Reply to Sarah', text: 'Reply to Sarah', icon: <Reply size={11} />, onClick: () => onQuick?.({ action: 'reply', contact: 'Sarah Johnson' }) },
          markRead(app.id),
        ] : []}
      />
    </Frame>
  );
}

// ----------------------------------------------------------------- chat

function ChatTile(props) {
  const { app, badge, onQuick } = props;
  const { lines, extras } = viewOf(props);
  return (
    <Frame>
      <Head>
        <div className="flex-1 min-w-0">
          <div className="font-semibold">{app.title}</div>
          <div className="text-white/90 text-[10px] mt-1">
            <div className="font-medium">Team Standup</div>
            {lines > 1 && <div className="text-white/70 truncate">Alex: "Let's sync up at 3pm"</div>}
          </div>
        </div>
        <MessageCircle className="opacity-90" size={24} />
      </Head>
      {extras && <Hint>👥 12 members • 5 new</Hint>}
      <TileControls
        {...props}
        items={[
          { id: 'open', label: 'Open Chat', text: 'Open Chat', icon: <MessagesSquare size={11} />, onClick: () => onQuick?.({ action: 'openChat', chat: 'team-standup' }) },
          ...(badge > 0 ? [markRead(app.id)] : []),
        ]}
      />
    </Frame>
  );
}

// ------------------------------------------------------------- calendar

function CalendarTile(props) {
  const { app, onQuick, hovered, focused } = props;
  const feed = useTileFeed('calendar');
  const { extras } = viewOf(props);
  const ref = useRef(null);
  const beat = useChangeCount(feed.revision);
  // The whole tile turns over: what is next on the front, today on the back.
  const back = useTileFlip(ref, beat % 2 === 1, hovered || focused);
  const today = new Date();
  return (
    <div ref={ref} data-tile-side={back ? 'back' : 'front'} className="h-full min-h-0">
      <Frame>
        <Head>
          {back ? (
            <div className="min-w-0 flex items-baseline gap-2">
              <span className="text-4xl font-light leading-none">{today.getDate()}</span>
              <span className="text-[11px] text-white/80 truncate">{today.toLocaleDateString([], { weekday: 'long' })}</span>
            </div>
          ) : (
            <div className="min-w-0">
              <div className="font-semibold">{app.title}</div>
              <Slide trigger={feed.revision} className="text-white/70 text-[11px] mt-1 h-[15px] whitespace-nowrap">
                {feed.data ? `${feed.data.headline} ${feed.data.sub}` : 'Today: 3 events'}
              </Slide>
            </div>
          )}
          <Calendar className="opacity-90" size={24} />
        </Head>
        {extras && <Hint>9:00 Team Meeting</Hint>}
        <TileControls
          {...props}
          items={[{ id: 'add', label: 'Add Event', text: 'Add Event', icon: <Plus size={11} />, onClick: () => onQuick?.({ action: 'addEvent' }) }]}
        />
      </Frame>
    </div>
  );
}

// ---------------------------------------------------------------- tasks

function TasksTile(props) {
  const { app, onQuick, Icon } = props;
  const feed = useTileFeed('tasks');
  const { extras } = viewOf(props);
  return (
    <Frame>
      <Head>
        <div>
          <div className="font-semibold">{app.title}</div>
          <div className="text-white/70 text-[11px] mt-1 flex items-baseline gap-1">
            <span>Pending:</span><Roll value={feed.data?.value ?? 7} /><span>tasks</span>
          </div>
        </div>
        <Icon className="opacity-90" size={24} />
      </Head>
      {extras && <Hint>✓ Finish presentation</Hint>}
      <TileControls
        {...props}
        items={[{ id: 'add', label: 'Add Task', text: 'Add Task', icon: <Plus size={11} />, onClick: () => onQuick?.({ action: 'addTask' }) }]}
      />
    </Frame>
  );
}

// ---------------------------------------------------------------- notes

function NotesTile(props) {
  const { app, onQuick } = props;
  const { extras } = viewOf(props);
  return (
    <Frame>
      <Head>
        <div>
          <div className="font-semibold">{app.title}</div>
          <div className="text-white/70 text-[11px] mt-1">12 notes</div>
        </div>
        <FileText className="opacity-90" size={24} />
      </Head>
      {extras && <Hint>📝 Meeting notes...</Hint>}
      <TileControls
        {...props}
        items={[{ id: 'new', label: 'New Note', text: 'New Note', icon: <Plus size={11} />, onClick: () => onQuick?.({ action: 'newNote' }) }]}
      />
    </Frame>
  );
}

// ---------------------------------------------------------------- music

/** A media tile's face of the shared player: what the app itself is playing. */
function useChannel(channel) {
  const playback = usePlayback();
  const { id, playing } = playback[channel];
  return {
    item: itemOf(channel, id),
    at: positionOf(playback, channel, id),
    playing,
    setPlaying: () => toggle(channel),
    step: (by) => skip(channel, by),
  };
}

function MusicTile(props) {
  const { liveliness } = props;
  const { item: { title, artist }, playing, setPlaying, step } = useChannel('music');
  return (
    <Frame>
      <div className="flex gap-3 min-h-0">
        {liveliness.localWidth >= 200 && (
          <div className="w-10 h-10 bg-white/30 grid place-items-center text-white/80 text-[10px] font-semibold flex-shrink-0">🎵</div>
        )}
        <div className="flex-1 min-w-0">
          <div className="font-semibold truncate">{title}</div>
          <div className="text-white/70 text-[11px] truncate">{artist}{playing ? ' · Playing' : ''}</div>
        </div>
      </div>
      <TileControls {...props} items={mediaItems({ playing, setPlaying, onStep: step })} />
    </Frame>
  );
}

// ---------------------------------------------------------------- video

function VideoTile(props) {
  const { app, onQuick, Icon } = props;
  const { item: { title, duration }, at, playing, setPlaying, step } = useChannel('video');
  const time = `${clockTime(at)} / ${clockTime(duration)}`;
  const progress = `${Math.round((at / duration) * 100)}%`;
  const { lines, live, short } = viewOf(props);
  return (
    <Frame>
      <Head>
        <div className="flex-1 min-w-0">
          <div className="font-semibold">{app.title}</div>
          <div className="text-white/90 text-[10px] mt-1">
            <div className="font-medium truncate">{title}</div>
            {lines > 1 && <div className="text-white/70 truncate">⏱️ {time}{playing ? ' · Playing' : ''}</div>}
          </div>
        </div>
        <Icon className="opacity-90" size={24} />
      </Head>
      <div className="space-y-1">
        {!(live && short) && (
          <div className="h-1 bg-black/30 rounded-full overflow-hidden">
            <div className="h-full bg-white/80" style={{ width: progress }} />
          </div>
        )}
        <TileControls
          {...props}
          items={[
            ...mediaItems({ playing, setPlaying, onStep: step }),
            { id: 'open', rank: 3, label: 'Continue Watching', icon: <ExternalLink size={11} />, onClick: () => onQuick?.({ action: 'resume', video: 'nature-doc' }) },
          ]}
        />
      </div>
    </Frame>
  );
}

// -------------------------------------------------------------- podcast

function PodcastTile(props) {
  const { app, Icon } = props;
  const { item: { title: episode }, playing, setPlaying, step } = useChannel('podcast');
  return (
    <Frame>
      <Head>
        <div className="flex-1 min-w-0">
          <div className="font-semibold">{app.title}</div>
          <div className="text-white/70 text-[10px] truncate">{episode}{playing ? ' · Playing' : ''}</div>
        </div>
        <Icon className="opacity-90" size={24} />
      </Head>
      <TileControls {...props} items={mediaItems({ playing, setPlaying, onStep: step })} />
    </Frame>
  );
}

// --------------------------------------------------------------- photos

/** Cycle template: full-bleed pictures, the next one pushing up on each update. */
function PhotosTile(props) {
  const { app, liveliness } = props;
  const feed = useTileFeed('photos');
  const step = useChangeCount(feed.revision);
  const { lines } = viewOf(props);
  return (
    <div className="h-full relative flex flex-col justify-end">
      <CycleArt step={step} liveliness={liveliness} />
      <div className="relative flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold">{app.title}</div>
          {lines > 1 && <div className="text-white/80 text-[11px] truncate">{(feed.data?.value ?? 1234).toLocaleString('en-US')} photos</div>}
        </div>
        <Image className="opacity-90" size={18} />
      </div>
    </div>
  );
}

// ----------------------------------------------------------------- news

/** Peek template: a picture that scrolls up to its headline and back. */
function NewsTile(props) {
  const { app, liveliness } = props;
  const feed = useTileFeed('news');
  const beat = useChangeCount(feed.revision);
  const motionSettings = useMotion();
  const still = !motionSettings.allows('tileContent') || motionSettings.plain;
  const headline = feed.data?.headline;
  // One update scrolls up to read a story, the next back down to a picture.
  const up = Boolean(headline) && (still || beat % 2 === 1);
  const inner = { padding: liveliness.padding / liveliness.faceZoom };
  return (
    <div className="h-full relative">
      <PeekPanels
        up={up}
        liveliness={liveliness}
        front={(
          <>
            <Scene index={headline ? headline.length : 4} />
            <Scrim />
            <div className="absolute inset-0 flex items-end justify-between" style={inner}>
              <span className="font-semibold">{app.title}</span>
              <Newspaper className="opacity-90" size={18} />
            </div>
          </>
        )}
        back={(
          <div className="h-full flex flex-col justify-between gap-1" style={inner}>
            <div className="text-[13px] leading-tight font-light line-clamp-3">{headline}</div>
            <div className="text-[10px] text-white/75 truncate">{app.title} · {feed.data?.sub}</div>
          </div>
        )}
      />
    </div>
  );
}

// ----------------------------------------------------------------- maps

function MapsTile(props) {
  const { app, onQuick, Icon } = props;
  const { lines, extras } = viewOf(props);
  const hour = new Date().getHours();
  const destination = hour >= 17 ? 'Home' : hour >= 8 ? 'Work' : 'Coffee Shop';
  const eta = hour >= 17 ? '15 min' : hour >= 8 ? '12 min' : '5 min';

  return (
    <Frame>
      <Head>
        <div className="flex-1 min-w-0">
          <div className="font-semibold">{app.title}</div>
          <div className="text-white/90 text-[10px] mt-1">
            <div className="font-medium truncate">📍 {destination}</div>
            {lines > 1 && <div className="text-white/70 truncate">🚗 {eta} via Market St</div>}
          </div>
        </div>
        <Icon className="opacity-90" size={24} />
      </Head>
      {extras && <Hint>Traffic: Light</Hint>}
      <TileControls
        {...props}
        items={[{ id: 'go', label: 'Start Navigation', text: 'Start Navigation', icon: <Navigation size={11} />, onClick: () => onQuick?.({ action: 'navigate', destination }) }]}
      />
    </Frame>
  );
}

// --------------------------------------------------------------- weather

function WeatherTile(props) {
  const { app } = props;
  const feed = useTileFeed('weather');
  const { lines, extras } = viewOf(props);
  const temp = feed.data?.value ?? 72;
  const condition = feed.data?.headline ?? 'Partly cloudy';
  return (
    <Frame>
      <Head>
        <div>
          <div className="font-semibold">{app.title}</div>
          {lines > 1 && <div className="text-white/70 text-[11px] mt-1">{feed.data?.sub ?? 'San Francisco'}</div>}
        </div>
        <Cloud className="opacity-90" size={24} />
      </Head>
      <div>
        {/* The temperature rolls in the direction it moved. */}
        <div className="text-3xl font-bold leading-none flex items-baseline">
          <Roll value={temp} />
          <span>°</span>
        </div>
        {extras && <Flip trigger={condition} className="text-[11px] text-white/80">{condition}</Flip>}
      </div>
    </Frame>
  );
}

// ----------------------------------------------------------------- files

function FilesTile(props) {
  const { app, Icon } = props;
  const feed = useTileFeed('files');
  const { short } = viewOf(props);
  return (
    <Frame>
      <Head>
        <div>
          <div className="font-semibold">{app.title}</div>
          <Flip trigger={feed.revision} className="text-white/70 text-[11px] mt-1">
            {feed.data ? feed.data.sub : 'Quick access'}
          </Flip>
        </div>
        <Icon className="opacity-90" size={24} />
      </Head>
      {!short && props.liveliness.tier >= 2 && (
        <div className="space-y-1">
          <div className="text-[9px] text-white/80 bg-black/20 px-2 py-1 truncate">📄 Project.docx</div>
          <div className="text-[9px] text-white/80 bg-black/20 px-2 py-1 truncate">📊 Report.xlsx</div>
        </div>
      )}
    </Frame>
  );
}

// -------------------------------------------------------------- terminal

function TerminalTile(props) {
  const { app, onQuick, Icon } = props;
  const { extras } = viewOf(props);
  return (
    <Frame>
      <Head>
        <div className="flex-1 min-w-0">
          <div className="font-semibold">{app.title}</div>
          <div className="text-white/90 text-[9px] mt-1 font-mono bg-black/20 px-1 py-0.5 truncate">
            $ npm run dev
          </div>
        </div>
        <Icon className="opacity-90" size={24} />
      </Head>
      {extras && <Hint mono>✓ Exit code: 0</Hint>}
      <TileControls
        {...props}
        items={[{ id: 'rerun', label: 'Re-run Command', text: 'Re-run Command', spin: true, icon: <RefreshCw size={11} />, onClick: () => onQuick?.({ action: 'rerun', command: 'npm run dev' }) }]}
      />
    </Frame>
  );
}

// --------------------------------------------------------------- browser

function BrowserTile(props) {
  const { app, onQuick, Icon } = props;
  return (
    <Frame>
      <Head>
        <div>
          <div className="font-semibold">{app.title}</div>
          <div className="text-white/70 text-[11px] mt-1">Bookmarks</div>
        </div>
        <Icon className="opacity-90" size={24} />
      </Head>
      <TileControls
        {...props}
        items={[
          { id: 'msn', label: 'MSN', text: 'MSN', icon: <Globe size={11} />, onClick: () => onQuick?.({ url: 'https://www.msn.com' }) },
          { id: 'news', label: 'News', text: 'News', icon: <Newspaper size={11} />, onClick: () => onQuick?.({ url: 'https://news.google.com' }) },
        ]}
      />
    </Frame>
  );
}

// ------------------------------------------------------------------ code

function CodeTile(props) {
  const { app, onQuick, Icon } = props;
  const { lines } = viewOf(props);
  return (
    <Frame>
      <Head>
        <div className="flex-1 min-w-0">
          <div className="font-semibold">{app.title}</div>
          <div className="text-white/90 text-[9px] mt-1 space-y-0.5">
            <div className="font-mono bg-black/20 px-1 py-0.5 truncate">📄 App.jsx:142</div>
            {lines > 1 && <div className="font-mono bg-black/20 px-1 py-0.5 truncate text-white/70">📄 utils.js:56</div>}
          </div>
        </div>
        <Icon className="opacity-90" size={24} />
      </Head>
      <TileControls
        {...props}
        items={[{ id: 'recent', label: 'Open Recent', text: 'Open Recent', icon: <FileCode size={11} />, onClick: () => onQuick?.({ action: 'openRecent', file: 'App.jsx' }) }]}
      />
    </Frame>
  );
}

// ------------------------------------------------------------------- pdf

function PdfTile(props) {
  const { app, onQuick, Icon } = props;
  const { lines, extras } = viewOf(props);
  return (
    <Frame>
      <Head>
        <div className="flex-1 min-w-0">
          <div className="font-semibold">{app.title}</div>
          <div className="text-white/90 text-[10px] mt-1">
            <div className="font-medium truncate">Q3 Report.pdf</div>
            {lines > 1 && <div className="text-white/70 truncate">📄 Page 12 of 24</div>}
          </div>
        </div>
        <Icon className="opacity-90" size={24} />
      </Head>
      {extras && (
        <div className="h-1 bg-black/30 rounded-full overflow-hidden">
          <div className="h-full bg-white/80" style={{ width: '50%' }} />
        </div>
      )}
      <TileControls
        {...props}
        items={[{ id: 'continue', label: 'Continue Reading', text: 'Continue Reading', icon: <BookOpen size={11} />, onClick: () => onQuick?.({ action: 'continue', file: 'Q3-report.pdf', page: 12 }) }]}
      />
    </Frame>
  );
}

// -------------------------------------------------------------- contacts

function ContactsTile(props) {
  const { app, onQuick, Icon, liveliness } = props;
  const feed = useTileFeed('contacts');
  const step = useChangeCount(feed.revision);
  const { live } = viewOf(props);
  const edge = liveliness.padding / liveliness.faceZoom;
  return (
    <div className="h-full relative flex flex-col justify-end">
      <Mosaic step={step} liveliness={liveliness} />
      {/* A solid strip, so controls never sit on top of the initials. */}
      <div className={`relative flex flex-col gap-1 ${app.color}`} style={{ margin: `0 -${edge}px -${edge}px`, padding: `4px ${edge}px ${edge}px` }}>
        <div className="flex items-center justify-between gap-2">
          {/* While the controls are up, this says who they call. */}
          <div className="min-w-0 truncate font-semibold leading-tight">{live ? 'Sarah Johnson' : app.title}</div>
          <Icon className="opacity-90 shrink-0" size={16} />
        </div>
        <TileControls
          {...props}
          items={[
            { id: 'call', label: 'Call', text: 'Call', icon: <Phone size={11} />, onClick: () => onQuick?.({ action: 'call', contact: 'Sarah Johnson' }) },
            { id: 'text', label: 'Text', text: 'Text', icon: <MessageSquare size={11} />, onClick: () => onQuick?.({ action: 'message', contact: 'Sarah Johnson' }) },
          ]}
        />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ text

function TextTile({ app, hovered, Icon }) {
  return (
    <Frame>
      <Icon className="opacity-90" size={28} />
      <motion.div animate={hovered ? { x: 6, scale: 1.02 } : { x: 0, scale: 1 }} {...NUDGE}>
        <div className="font-semibold">{app.title}</div>
        <div className="mt-2 p-2 bg-black/15 text-white/80 text-[10px] font-mono leading-snug">
          project.md — "Metro OS design..."
        </div>
      </motion.div>
    </Frame>
  );
}

// --------------------------------------------------------------- default

/**
 * The fallback face.
 *
 * It is not a placeholder any more: any app with a feed gets its live value
 * here without needing a face of its own, which is what makes the whole board
 * move rather than the eight tiles someone hand-wrote.
 */
export function DefaultTile({ app, hovered, Icon, liveliness }) {
  const feed = useTileFeed(app.id);
  const value = feed.data?.value;
  const metric = liveliness.feed.detail === 'metric';

  return (
    <>
      <Icon className="opacity-90" size={28} />
      <motion.div animate={hovered ? { x: 6, scale: 1.02 } : { x: 0, scale: 1 }} {...NUDGE}>
        <div className="font-semibold">{app.title}</div>
        {value != null ? (
          <div className="flex items-baseline gap-1">
            <span className="text-xl font-bold leading-none"><Roll value={value} /></span>
            {feed.data.unit && <span className="text-[11px] text-white/70">{feed.data.unit}</span>}
            {!metric && <span className="text-[10px] text-white/60 ml-1 truncate">{feed.data.headline}</span>}
          </div>
        ) : (
          // Renders nothing for an app with no feed, or none yet.
          <LiveLine feed={feed} lines={metric ? 1 : 2} />
        )}
      </motion.div>
    </>
  );
}

/**
 * app id -> tile face. Anything not listed falls back to DefaultTile.
 */
export const TILE_CONTENT = {
  email: EmailTile,
  messages: MessagesTile,
  chat: ChatTile,
  calendar: CalendarTile,
  tasks: TasksTile,
  notes: NotesTile,
  music: MusicTile,
  video: VideoTile,
  podcast: PodcastTile,
  photos: PhotosTile,
  news: NewsTile,
  maps: MapsTile,
  weather: WeatherTile,
  files: FilesTile,
  terminal: TerminalTile,
  browser: BrowserTile,
  code: CodeTile,
  pdf: PdfTile,
  contacts: ContactsTile,
  text: TextTile,
};

export function getTileContent(appId) {
  return TILE_CONTENT[appId] || DefaultTile;
}

/** The zoomed-out face, iconic template: the icon, and the count beside it. */
function IconTile({ badge, Icon }) {
  return (
    <div className="h-full flex items-center justify-center gap-1.5">
      <Icon className="opacity-90" size={24} />
      {badge > 0 && <span className="text-2xl font-light leading-none tabular-nums">{badge}</span>}
    </div>
  );
}

/** Renders the face registered for this app. */
export function TileContent(props) {
  if (props.liveliness.level === 'icon') return <IconTile {...props} />;
  const Face = getTileContent(props.app.id);
  // Email and Messages set the count by their title; the rest get it in the
  // corner, where Windows 8 put it, or the top one if that corner is taken.
  const counted = Face === EmailTile || Face === MessagesTile;
  const corner = Face === MusicTile || Face === PhotosTile || Face === NewsTile ? 'top-0' : 'bottom-0';
  return (
    <>
      <Face {...props} />
      {props.badge > 0 && !counted && (
        <span data-tile-count className={`pointer-events-none absolute ${corner} right-0 text-xs bg-white/30 px-1.5 py-0.5 rounded tabular-nums`}>
          {props.badge}
        </span>
      )}
    </>
  );
}

export default TileContent;
