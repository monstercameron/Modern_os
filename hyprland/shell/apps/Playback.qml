pragma Singleton

import QtQuick
import Quickshell
import "data/demoData.mjs" as Demo

// Pretend playback for the sample music, video and podcasts: one clock outside
// any window, so the app, its tile and its small face show the same thing.
// Nothing is decoded and no sound is made.
Singleton {
    id: root

    // Your own music when there is any.
    readonly property bool ownMusic: Media.music.length > 0
    property var durations: ({})
    readonly property var library: ({
            music: ownMusic ? Media.music.map(path => ({
                        id: path,
                        path: path,
                        title: Media.name(path),
                        artist: Media.folder(path),
                        album: "Your music",
                        duration: durations[path] ?? 86400,
                        len: durations[path] ? clockTime(durations[path]) : "—"
                    })) : Demo.TRACKS.map(t => Object.assign({}, t, {
                    duration: seconds(t.len)
                })),
            video: [
                {
                    id: "nature",
                    title: "Nature Documentary",
                    duration: 45 * 60
                },
                {
                    id: "coastlines",
                    title: "Coastlines",
                    duration: 38 * 60
                },
                {
                    id: "forest",
                    title: "Deep Forest",
                    duration: 42 * 60
                },
                {
                    id: "night",
                    title: "Night Skies",
                    duration: 46 * 60
                }
            ],
            podcast: [
                {
                    id: 1,
                    show: "Interface Weekly",
                    title: "Tiling in the browser",
                    duration: 42 * 60
                },
                {
                    id: 2,
                    show: "Design Notes",
                    title: "Against hamburger menus",
                    duration: 28 * 60
                },
                {
                    id: 3,
                    show: "Platform Status",
                    title: "Container queries everywhere",
                    duration: 35 * 60
                }
            ]
        })
    readonly property var channels: ["music", "video", "podcast"]
    readonly property var seedPositions: ({
            "video:nature": 23 * 60 + 45,
            "podcast:1": 25 * 60,
            "podcast:3": 35 * 60
        })

    property var state: fresh()
    readonly property bool playing: channels.some(c => state[c].playing)

    function seconds(len) {
        const [m, s] = len.split(":").map(Number);
        return m * 60 + s;
    }

    function idle(channel) {
        return {
            id: library[channel][0].id,
            playing: false,
            muted: false,
            shuffle: false,
            repeat: false,
            rate: 1
        };
    }

    function fresh() {
        const out = {
            last: null,
            positions: Example.value("playback.positions", seedPositions)
        };
        for (const c of ["music", "video", "podcast"])
            out[c] = idle(c);
        return out;
    }

    function itemOf(channel, id) {
        return library[channel].find(x => x.id === id) ?? library[channel][0];
    }

    function positionOf(s, channel, id) {
        return s.positions[channel + ":" + id] ?? 0;
    }

    function commit(next, save) {
        state = next;
        if (save)
            Example.set("playback.positions", next.positions);
    }

    function withChannel(s, channel, changes) {
        const out = Object.assign({}, s);
        out[channel] = Object.assign({}, s[channel], changes);
        return out;
    }

    function withPosition(s, channel, id, at) {
        const positions = Object.assign({}, s.positions);
        positions[channel + ":" + id] = at;
        return Object.assign({}, s, {
            positions: positions
        });
    }

    function neighbour(s, channel, step) {
        const list = library[channel];
        const at = list.findIndex(x => x.id === s[channel].id);
        if (s[channel].shuffle && list.length > 1) {
            const jump = 1 + Math.floor(Math.random() * (list.length - 1));
            return list[(at + jump) % list.length].id;
        }
        return list[(at + step + list.length) % list.length].id;
    }

    function tick() {
        let next = state;
        let ended = false;
        for (const channel of channels) {
            const c = next[channel];
            // A real file keeps its own time.
            if (!c.playing || (channel === "music" && ownMusic))
                continue;
            const duration = itemOf(channel, c.id).duration;
            const at = positionOf(next, channel, c.id) + c.rate;
            if (at < duration) {
                next = withPosition(next, channel, c.id, at);
                continue;
            }
            ended = true;
            if (c.repeat) {
                next = withPosition(next, channel, c.id, 0);
            } else if (channel === "podcast") {
                next = withChannel(withPosition(next, channel, c.id, duration), channel, {
                    playing: false
                });
            } else {
                const following = neighbour(next, channel, 1);
                next = withPosition(withChannel(withPosition(next, channel, c.id, 0), channel, {
                    id: following
                }), channel, following, 0);
            }
        }
        commit(next, ended);
    }

    function play(channel, id, restart) {
        const target = id ?? state[channel].id;
        const duration = itemOf(channel, target).duration;
        let next = withChannel(state, channel, {
            id: target,
            playing: true
        });
        if (restart || positionOf(state, channel, target) >= duration)
            next = withPosition(next, channel, target, 0);
        next.last = channel;
        commit(next, true);
    }

    function pause(channel) {
        commit(withChannel(state, channel, {
            playing: false
        }), true);
    }

    function toggle(channel) {
        if (state[channel].playing)
            pause(channel);
        else
            play(channel);
    }

    function skip(channel, step) {
        const id = neighbour(state, channel, step);
        commit(withPosition(withChannel(state, channel, {
            id: id
        }), channel, id, 0), true);
    }

    function seek(channel, seconds) {
        const id = state[channel].id;
        const duration = itemOf(channel, id).duration;
        if (channel === "music" && ownMusic)
            audio.item?.seek(Math.max(0, Math.min(duration, seconds)));
        commit(withPosition(state, channel, id, Math.max(0, Math.min(duration, seconds))), true);
    }

    function setOption(channel, key, value) {
        const change = {};
        change[key] = value;
        commit(withChannel(state, channel, change), false);
    }

    function clockTime(s) {
        return Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
    }

    Connections {
        target: Example

        function onWasReset() {
            root.state = root.fresh();
        }
    }

    onOwnMusicChanged: state = fresh()

    Loader {
        id: audio
        property bool used: false
        readonly property bool wanted: root.ownMusic && root.state.music.playing
        onWantedChanged: if (wanted)
            used = true
        active: used
        source: "media/Audio.qml"
    }
    Binding {
        when: !!audio.item
        target: audio.item
        property: "source"
        value: Media.url(String(root.itemOf("music", root.state.music.id).path ?? ""))
    }
    Binding {
        when: !!audio.item
        target: audio.item
        property: "playing"
        value: root.state.music.playing
    }
    Binding {
        when: !!audio.item
        target: audio.item
        property: "muted"
        value: root.state.music.muted
    }

    Connections {
        target: audio.item

        function onPositionChanged() {
            const id = root.state.music.id;
            root.state = root.withPosition(root.state, "music", id, audio.item.position);
        }

        function onDurationChanged() {
            if (audio.item.duration > 0) {
                const next = Object.assign({}, root.durations);
                next[root.state.music.id] = audio.item.duration;
                root.durations = next;
            }
        }

        function onEnded() {
            if (root.state.music.repeat) {
                audio.item.seek(0);
                audio.item.playing = false;
                audio.item.playing = true;
            } else {
                root.skip("music", 1);
            }
        }
    }

    Timer {
        interval: 1000
        repeat: true
        running: root.playing
        onTriggered: root.tick()
    }
}
