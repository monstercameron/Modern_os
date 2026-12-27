/**
 * One widget face per app that reads better as a summary than as a shrunken
 * window. Video, Camera, Photos, PDF, Drawing and Maps are absent on purpose:
 * there the picture is the point, so they keep their scaled view.
 *
 * A face is a plain function of what its app published (tileWidget.js) and the
 * room on the tile, returning { body, actions?, screen? }. All sizes are real
 * on-screen pixels.
 */

import React from 'react';
import { ChevronRight, Mic, MicOff, Pause, Phone, PhoneOff, Play, Podcast, Square } from 'lucide-react';
import { clockTime } from '../apps/playback.js';

/* ---------------------------------------------------------------- pieces */

const Big = ({ children, className = '', style }) => <div className={`fw-big ${className}`} style={style}>{children}</div>;
const Title = ({ children, lines = 2 }) => <div className="fw-title" style={{ WebkitLineClamp: lines }}>{children}</div>;
const Sub = ({ children }) => <div className="fw-sub">{children}</div>;
const Text = ({ children, lines = 2 }) => <div className="fw-text" style={{ WebkitLineClamp: lines }}>{children}</div>;
/** Wrapped writing that keeps its end in view once it outgrows the room under `head`. */
const Tail = ({ children, room, head }) => {
  const line = room.mini ? 15 : 18;
  return <div className="fw-tail" style={{ maxHeight: room.fit(head, line) * line }}><div>{children}</div></div>;
};
const Bar = ({ value }) => (
  <div className="fw-bar" aria-hidden="true">
    <span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
  </div>
);

/** Single lines, each cut off at the edge. */
const Lines = ({ items, mono = false }) => (
  <div className={`fw-lines ${mono ? 'fw-mono' : ''}`}>
    {items.map((item, i) => <div key={i}>{item}</div>)}
  </div>
);

const Person = ({ initials, color }) => (
  <span aria-hidden="true" className="fw-person" style={{ backgroundColor: color }}>{initials}</span>
);

const Spark = ({ values }) => {
  if (!values || values.length < 2) return null;
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 100},${30 - (Math.min(100, v) / 100) * 28}`);
  return (
    <svg className="fw-spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points.join(' ')} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
};

/**
 * A number that must be read whole: set smaller as it grows, and past that
 * cut at the start, since the end is what was last typed.
 */
function Figure({ value, room }) {
  const width = room.w - (room.mini ? 16 : 24);
  // A digit is a little over half as wide as the type is tall.
  const digit = 0.58;
  const usual = room.mini ? 22 : room.large ? 46 : 34;
  const size = Math.max(14, Math.min(usual, Math.floor(width / (value.length * digit))));
  const most = Math.floor(width / (size * digit));
  return <Big style={{ fontSize: size }}>{value.length > most ? `…${value.slice(1 - most)}` : value}</Big>;
}

/** Art beside the words on a wide tile, above them otherwise. */
function Track({ glyph, title, sub, playing, elapsed, duration, room }) {
  const words = (
    <div className="fw-grow">
      <Title>{title}</Title>
      <Sub>{sub}</Sub>
    </div>
  );
  return (
    <>
      {room.mini ? words : (
        <div className={room.wide ? 'fw-row' : 'fw-stack'}>
          <span aria-hidden="true" className="fw-art">{glyph}</span>
          {words}
        </div>
      )}
      <div className="fw-push">
        {!room.mini && <Bar value={(elapsed / duration) * 100} />}
        <Sub>{`${playing ? 'Playing' : 'Paused'} · ${clockTime(elapsed)}${room.mini ? '' : ` / ${clockTime(duration)}`}`}</Sub>
      </div>
    </>
  );
}

const playAction = (d, what, run) => ({
  id: 'play',
  label: `${d.playing ? 'Pause' : 'Play'} ${what}`,
  icon: d.playing ? Pause : Play,
  run,
});

/* ----------------------------------------------------------------- faces */

function recorder(d, room, act) {
  return {
    body: (
      <>
        <Big>{clockTime(d.seconds)}</Big>
        <Sub>{d.recording ? 'Recording' : d.playing ? `Playing ${d.playing}` : 'Ready to record'}</Sub>
        {d.recording && d.levels ? (
          <div className="fw-levels fw-push" aria-hidden="true">
            {d.levels.map((v, i) => <span key={i} style={{ height: `${v}%` }} />)}
          </div>
        ) : !room.mini && (
          <div className="fw-push">
            <Sub>{`${d.clips} ${d.clips === 1 ? 'clip' : 'clips'}`}</Sub>
            {d.latest && <Text lines={1}>{`${d.latest.name} · ${d.latest.len}`}</Text>}
          </div>
        )}
      </>
    ),
    actions: [d.recording
      ? { id: 'stop', label: 'Stop recording', icon: Square, run: act('stop') }
      : { id: 'record', label: 'Start recording', icon: Mic, run: act('record') }],
  };
}

export const FACES = {
  music: (d, room, act) => ({
    body: <Track glyph="♪" title={d.title} sub={d.artist} {...d} room={room} />,
    actions: [playAction(d, d.title, act('toggle'))],
  }),

  podcast: (d, room, act) => ({
    body: <Track glyph={<Podcast size={26} />} title={d.title} sub={d.show} {...d} room={room} />,
    actions: [playAction(d, d.title, act('toggle'))],
  }),

  voice: recorder,
  recorder,

  email: (d, room) => {
    if (d.draft) {
      return {
        body: (
          <>
            <Sub>Writing to</Sub>
            <Title>{d.draft.to}</Title>
            <Text lines={3}>{d.draft.subject || '(no subject)'}</Text>
          </>
        ),
      };
    }
    return {
      body: (
        <>
          <div className="fw-count">
            <Big>{d.unread}</Big>
            <Sub>unread</Sub>
          </div>
          {d.message && (
            <div className="fw-push">
              <Title lines={1}>{d.message.from}</Title>
              <Text lines={room.mini ? 1 : 2}>{d.message.subject}</Text>
              {room.large && <Sub>{d.message.preview}</Sub>}
            </div>
          )}
        </>
      ),
    };
  },

  messages: (d, room) => ({
    body: (
      <>
        <div className="fw-row">
          {!room.mini && <Person {...d} />}
          <Title lines={1}>{d.name}</Title>
        </div>
        <Text lines={room.mini ? 2 : room.fit(70, 18)}>
          {d.text === null ? 'No messages yet' : `${d.mine ? 'You: ' : ''}${d.text}`}
        </Text>
        <div className="fw-push"><Sub>{d.typing ? 'typing…' : d.time}</Sub></div>
      </>
    ),
  }),

  chat: (d, room) => ({
    body: (
      <>
        <Title lines={1}>{`#${d.channel}`}</Title>
        {d.who && <Sub>{d.who}</Sub>}
        <Text lines={room.mini ? 2 : room.fit(60, 18)}>{d.text ?? 'No messages yet'}</Text>
        {!room.mini && <div className="fw-push"><Sub>{`${d.count} messages`}</Sub></div>}
      </>
    ),
  }),

  contacts: (d, room, act) => (d.name === null
    ? { body: <Title>No matches</Title> }
    : {
      body: (
        <>
          {!room.mini && <Person {...d} />}
          <Title>{d.name}</Title>
          <Sub>
            {d.call ? `${d.call.ended ? 'Call ended' : 'Calling'} · ${clockTime(d.call.seconds)}` : d.role}
          </Sub>
          {room.large && <Sub>{d.email}</Sub>}
        </>
      ),
      actions: d.call && !d.call.ended
        ? [{ id: 'end', label: `End call with ${d.name}`, icon: PhoneOff, run: act('end') }]
        : [],
    }),

  videocall: (d, room, act) => (d.inCall
    ? {
      body: (
        <>
          <Big>{d.clock}</Big>
          <Title lines={1}>{d.speaking}</Title>
          <Sub>speaking</Sub>
          {!room.mini && (
            <div className="fw-push">
              <Sub>{`${d.muted ? 'Mic muted' : 'Mic on'} · camera ${d.camera ? 'on' : 'off'}`}</Sub>
            </div>
          )}
        </>
      ),
      actions: [{
        id: 'mute', label: d.muted ? 'Unmute microphone' : 'Mute microphone', icon: d.muted ? MicOff : Mic, run: act('mute'),
      }],
    }
    : {
      body: (
        <>
          <Title>Roadmap sync</Title>
          <Sub>{`${d.people} people waiting`}</Sub>
          {!room.mini && <div className="fw-push"><Sub>Not in the call</Sub></div>}
        </>
      ),
      actions: [{ id: 'join', label: 'Join call', icon: Phone, run: act('join') }],
    }),

  tasks: (d, room) => ({
    body: (
      <>
        <div className="fw-count">
          <Big>{d.open}</Big>
          <Sub>{`open · ${d.done} done`}</Sub>
        </div>
        {!room.mini && <Lines items={d.next.slice(0, room.fit(48, 17)).map((t) => `${t.high ? '!' : '•'} ${t.title}`)} />}
        {room.mini && d.next[0] && <Text lines={1}>{d.next[0].title}</Text>}
      </>
    ),
  }),

  notes: (d, room) => ({
    body: d.note ? (
      <>
        <Title lines={1}>{d.title || 'Untitled'}</Title>
        <Tail room={room} head={room.mini ? 18 : 24}>{d.tail}</Tail>
      </>
    ) : <Title>No note selected</Title>,
  }),

  text: (d, room) => ({
    body: (
      <>
        <Title lines={1}>{d.title || 'Empty document'}</Title>
        {/* The end of the document, which is where writing happens. */}
        <Tail room={room} head={room.mini ? 36 : 46}>{d.tail}</Tail>
        <div className="fw-push"><Sub>{`${d.words} words`}</Sub></div>
      </>
    ),
  }),

  code: (d, room) => {
    const shown = Math.min(d.lines.length, room.fit(26, 15));
    // Around the chosen line, else from the top.
    const from = Math.max(0, Math.min((d.selected ?? 1) - Math.ceil(shown / 2), d.lines.length - shown));
    return {
      body: (
        <>
          <Title lines={1}>{d.file}</Title>
          <div className="fw-code">
            {d.lines.slice(from, from + shown).map((line, i) => (
              <div key={from + i} data-selected={d.selected === from + i + 1 || undefined}>
                <span aria-hidden="true">{from + i + 1}</span>{line || ' '}
              </div>
            ))}
          </div>
        </>
      ),
    };
  },

  terminal: (d, room) => ({
    screen: true,
    body: (
      <div className="fw-screen">
        {d.lines.slice(-Math.max(1, room.fit(16, 14))).map((line, i) => <div key={i}>{line || ' '}</div>)}
        <div>{`${d.cwd}$ ${d.input}`}<span aria-hidden="true" className="fw-caret" /></div>
      </div>
    ),
  }),

  browser: (d, room) => ({
    body: (
      <>
        <Big className="fw-words">{d.title}</Big>
        <Text lines={room.mini ? 1 : 2}>{d.url}</Text>
        {!room.mini && (
          <div className="fw-push">
            <Sub>{d.loading ? 'Loading…' : d.offline ? 'Nothing was sent' : d.bookmarked ? '★ Bookmarked' : 'Local page'}</Sub>
          </div>
        )}
      </>
    ),
  }),

  calculator: (d, room) => ({
    body: (
      <div className="fw-value">
        <Figure value={d.expr || '0'} room={room} />
        {d.last && <Sub>{d.last.error ? `${d.last.expr}: ${d.last.error}` : `${d.last.expr} = ${d.last.value}`}</Sub>}
        {d.memory ? <Sub>{`Memory ${d.memory}`}</Sub> : null}
      </div>
    ),
  }),

  calendar: (d, room) => ({
    body: (
      <>
        <Title lines={1}>{d.label}</Title>
        {d.events.length === 0 && <Sub>Nothing scheduled</Sub>}
        {d.events.slice(0, room.mini ? 1 : Math.max(1, room.fit(30, 34))).map((e, i) => (
          <div key={i} className="fw-event">
            <Sub>{`${e.start}–${e.end}`}</Sub>
            <Text lines={1}>{e.title}</Text>
          </div>
        ))}
      </>
    ),
  }),

  clock: (d, room, act) => (d.tab === 'clock'
    ? {
      body: (
        <div className="fw-middle">
          <Big>{d.time}</Big>
          {!room.mini && <Sub>{d.date}</Sub>}
        </div>
      ),
    }
    : {
      body: (
        <div className="fw-middle">
          <Big>{d.stopwatch}</Big>
          <Sub>{`Stopwatch${d.laps ? ` · ${d.laps} laps` : ''}`}</Sub>
        </div>
      ),
      actions: [{
        id: 'stopwatch', label: d.running ? 'Stop stopwatch' : 'Start stopwatch', icon: d.running ? Pause : Play, run: act('stopwatch'),
      }],
    }),

  weather: (d, room) => ({
    body: (
      <>
        <Big>{`${d.temp}°${d.unit}`}</Big>
        <Title lines={1}>{d.condition}</Title>
        {!room.mini && <Sub>{d.place}</Sub>}
        <div className="fw-push"><Sub>{`${d.day} ${d.hi}° / ${d.lo}°`}</Sub></div>
      </>
    ),
  }),

  news: (d, room) => ({
    body: (
      <>
        <Title lines={room.mini ? 3 : room.fit(40, 20)}>{d.title}</Title>
        {!room.mini && (
          <div className="fw-push">
            <Sub>{`${d.source} · ${d.time}`}</Sub>
            <Sub>{`${d.unread} unread`}</Sub>
          </div>
        )}
      </>
    ),
  }),

  files: (d, room) => ({
    body: (
      <>
        <Title lines={1}>{`/${d.path}`}</Title>
        <Sub>{d.selected ? `Selected: ${d.selected}` : `${d.count} ${d.count === 1 ? 'item' : 'items'}`}</Sub>
        {!room.mini && <Lines items={d.names.slice(0, room.fit(46, 17)).map((f) => (f.folder ? `${f.name}/` : f.name))} />}
      </>
    ),
  }),

  database: (d, room) => ({
    body: (
      <>
        <div className="fw-count">
          <Big>{d.rows}</Big>
          <Sub>rows</Sub>
        </div>
        <Title lines={1}>{d.table}</Title>
        {d.error ? <Text lines={3}>{d.error}</Text> : !room.mini && <Lines mono items={d.first.slice(0, room.fit(66, 17))} />}
      </>
    ),
  }),

  disk: (d, room) => (
    {
      body: (
        <>
          <Title lines={1}>{d.name}</Title>
          <Big>{`${d.total - d.used} GB`}</Big>
          <Sub>{`free of ${d.total} GB`}</Sub>
          <div className="fw-push">
            <div className="fw-bar fw-space" role="img" aria-label={`${Math.round((d.used / d.total) * 100)}% used`}>
              {d.parts.map((p, i) => <span key={i} style={{ width: `${p.width}%`, opacity: p.shade }} />)}
            </div>
            {!room.mini && (
              <Sub>{d.scan === null ? `${d.used} GB used` : d.scan >= 100 ? 'Verified: no errors' : `Verifying ${d.scan}%`}</Sub>
            )}
          </div>
        </>
      ),
    }
  ),

  activity: (d, room) => ({
    body: (
      <>
        <div className="fw-pair">
          <div><Big>{`${d.cpu}%`}</Big><Sub>CPU</Sub></div>
          <div><Big>{`${d.mem}%`}</Big><Sub>Memory</Sub></div>
        </div>
        {!room.mini && <Spark values={d.samples} />}
        <div className="fw-push">
          <Sub>{`${d.windows} windows${d.paused ? ' · paused' : ''}`}</Sub>
        </div>
      </>
    ),
  }),

  taskmgr: (d, room) => ({
    body: (
      <>
        <div className="fw-meter">
          <Sub>CPU</Sub>
          <Big>{`${d.cpu}%`}</Big>
          <Bar value={d.cpu} />
        </div>
        <div className="fw-meter">
          <Sub>{`Memory ${d.memory} MB`}</Sub>
          <Bar value={(d.memory / 2048) * 100} />
        </div>
        {!room.mini && (
          <div className="fw-push">
            <Sub>{`${d.count} processes`}</Sub>
            {d.top && <Text lines={1}>{`${d.top.name} ${d.top.memory} MB`}</Text>}
          </div>
        )}
      </>
    ),
  }),

  presentation: (d, room, act) => ({
    body: (
      <>
        <Big className="fw-words">{d.title}</Big>
        {!room.mini && <Text lines={room.fit(58, 18)}>{d.body}</Text>}
        <div className="fw-push"><Sub>{`Slide ${d.index} of ${d.total}`}</Sub></div>
      </>
    ),
    actions: [{ id: 'next', label: 'Next slide', icon: ChevronRight, run: act('next') }],
  }),

  agent: (d, room) => ({
    body: (
      <>
        <Sub>{d.busy ? 'Thinking…' : d.from === 'you' ? 'You asked' : d.from ? 'Agent said' : 'Desktop agent'}</Sub>
        <Text lines={room.mini ? 2 : room.fit(56, 18)}>{d.text ?? 'Ask the desktop something'}</Text>
        {!room.mini && <div className="fw-push"><Sub>{`${d.windows} windows · workspace ${d.workspace}`}</Sub></div>}
      </>
    ),
  }),

  settings: (d, room) => ({
    body: (
      <>
        <Title lines={1}>{d.section}</Title>
        <div className="fw-row">
          <span aria-hidden="true" className="fw-swatch" style={{ backgroundColor: d.accent }} />
          <Text lines={1}>{d.theme}</Text>
        </div>
        {!room.mini && <div className="fw-push"><Sub>{`${d.mode} mode · accent ${d.accent}`}</Sub></div>}
      </>
    ),
  }),

  tileconfig: (d, room) => ({
    body: (
      <>
        <Big>{d.size}</Big>
        <Title lines={1}>{d.title}</Title>
        <Sub>{`${d.widgets} ${d.widgets === 1 ? 'widget' : 'widgets'} placed`}</Sub>
        {!room.mini && <div className="fw-push"><Sub>Tile being configured</Sub></div>}
      </>
    ),
  }),

  about: (d, room) => ({
    body: (
      <>
        <Big className="fw-words">{d.app ?? 'Modern OS'}</Big>
        <Sub>{d.app ? 'About this app' : 'A desktop that runs in a browser tab'}</Sub>
        {!room.mini && <div className="fw-push"><Sub>{`${d.windows} windows · ${d.workspaces} workspaces`}</Sub></div>}
      </>
    ),
  }),
};
