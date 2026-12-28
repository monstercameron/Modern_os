pragma ComponentBehavior: Bound

import QtQuick
import Quickshell.Services.Pipewire
import qs.services
import qs.components
import qs.apps
import qs.apps.ui

AppFrame {
    id: app

    readonly property var state: Playback.state.music
    readonly property var tracks: Playback.library.music
    readonly property int current: Math.max(0, tracks.findIndex(x => x.id === state.id))
    readonly property var track: tracks[current]
    readonly property real total: track.len === "—" ? 0 : track.duration
    readonly property real elapsed: Playback.positionOf(Playback.state, "music", track.id)
    readonly property var liked: Example.value("music.liked", [1])
    readonly property var sink: Pipewire.defaultAudioSink?.audio ?? null
    readonly property int volume: sink ? Math.round(sink.volume * 100) : 75

    function setVolume(v) {
        if (sink) {
            sink.muted = false;
            sink.volume = v / 100;
        }
        Playback.setOption("music", "muted", false);
    }

    function toggleLike(key) {
        Example.set("music.liked", liked.includes(key) ? liked.filter(x => x !== key) : liked.concat([key]));
    }

    function ask(t) {
        const q = t.toLowerCase();
        if (/pause|stop/.test(q)) {
            Playback.pause("music");
            return "Paused.";
        }
        if (/play|resume/.test(q) && !/playing/.test(q)) {
            const named = tracks.findIndex(x => q.includes(x.title.toLowerCase()));
            const title = named >= 0 ? tracks[named].title : track.title;
            if (named >= 0)
                Playback.play("music", tracks[named].id, true);
            else
                Playback.play("music");
            return "Playing \"" + title + "\".";
        }
        if (/next|skip/.test(q)) {
            Playback.skip("music", 1);
            return "Skipped forward.";
        }
        if (/previous|back/.test(q)) {
            Playback.skip("music", -1);
            return "Back one track.";
        }
        if (/^volume|set volume/.test(q)) {
            const n = parseInt(q.replace(/\D+/g, ""), 10);
            if (!Number.isNaN(n)) {
                setVolume(Math.min(100, n));
                return "Volume " + Math.min(100, n) + "%.";
            }
        }
        if (/shuffle/.test(q)) {
            const was = state.shuffle;
            Playback.setOption("music", "shuffle", !was);
            return "Shuffle " + (was ? "off" : "on") + ".";
        }
        if (/playing|what/.test(q))
            return track.title + " — " + track.artist + " (" + track.album + "), " + Playback.clockTime(elapsed) + " of " + track.len + ".";
        if (/liked|favourite|favorite/.test(q)) {
            const l = tracks.filter(x => liked.includes(x.id));
            return l.length ? l.map(x => "- " + x.title).join("\n") : "Nothing liked yet.";
        }
        return null;
    }

    PwObjectTracker {
        objects: Pipewire.defaultAudioSink ? [Pipewire.defaultAudioSink] : []
    }

    title: "Music"
    subtitle: track.title + " — " + track.artist + (state.playing ? " · playing" : "")
    consoleSpec: ({
            intro: "Music console. Play, pause, skip, set the volume, or name a track.",
            suggestions: ["play", "next", "volume 30", "what's playing?"],
            handler: t => app.ask(t)
        })
    widget: ({
            title: track.title,
            artist: track.artist,
            playing: state.playing,
            elapsed: elapsed,
            duration: total
        })
    widgetActions: ({
            toggle: () => Playback.toggle("music")
        })

    toolbar: [
        AButton {
            compact: true
            active: app.state.shuffle
            icon: "shuffle"
            name: "Shuffle"
            tip: "Shuffle"
            onClicked: Playback.setOption("music", "shuffle", !app.state.shuffle)
        },
        AButton {
            compact: true
            active: app.state.repeat
            icon: "repeat"
            name: "Repeat one"
            tip: "Repeat one"
            onClicked: Playback.setOption("music", "repeat", !app.state.repeat)
        }
    ]

    APane {
        anchors.fill: parent

        ACard {
            width: parent.width
            pad: 12

            Column {
                width: parent.width

                Item {
                    width: parent.width
                    height: 56

                    Rectangle {
                        width: 56
                        height: 56
                        color: Theme.accentSoft
                        radius: Theme.radius.control

                        AText {
                            anchors.centerIn: parent
                            text: "♪"
                            size: 20
                        }
                    }
                    Column {
                        x: 68
                        anchors.verticalCenter: parent.verticalCenter
                        width: parent.width - 68 - 27

                        AText {
                            width: parent.width
                            text: app.track.title
                            font.weight: Font.DemiBold
                        }
                        AText {
                            width: parent.width
                            text: app.track.artist + " · " + app.track.album
                            size: 12
                            muted: true
                        }
                    }
                    AIcon {
                        anchors.right: parent.right
                        anchors.verticalCenter: parent.verticalCenter
                        icon: "heart"
                        filled: app.liked.includes(app.track.id)
                        color: filled ? Theme.danger : Theme.textMuted
                        size: 15
                        name: "Like"
                        onClicked: app.toggleLike(app.track.id)
                    }
                }

                Item {
                    width: 1
                    height: 12
                }
                Range {
                    width: parent.width
                    to: Math.max(1, app.total)
                    value: app.elapsed
                    name: "Seek"
                    onMoved: v => Playback.seek("music", v)
                }
                Item {
                    width: parent.width
                    height: 22

                    AText {
                        y: 6 // the browser's range input has room around it
                        text: Playback.clockTime(app.elapsed)
                        size: 10
                        mono: true
                        muted: true
                    }
                    AText {
                        y: 6
                        anchors.right: parent.right
                        text: app.track.len
                        size: 10
                        mono: true
                        muted: true
                    }
                }

                Item {
                    width: 1
                    height: 7
                }
                Item {
                    width: parent.width
                    height: 29

                    AIcon {
                        id: mute
                        anchors.verticalCenter: parent.verticalCenter
                        icon: app.state.muted || app.volume === 0 || (app.sink?.muted ?? false) ? "volume-x" : "volume-2"
                        size: 13
                        name: app.state.muted ? "Unmute" : "Mute"
                        onClicked: {
                            if (app.sink)
                                app.sink.muted = !app.sink.muted;
                            else
                                Playback.setOption("music", "muted", !app.state.muted);
                        }
                    }
                    Range {
                        x: 21
                        anchors.verticalCenter: parent.verticalCenter
                        width: Math.min(80, controls.x - x - 8)
                        value: app.state.muted || (app.sink?.muted ?? false) ? 0 : app.volume
                        name: "Volume"
                        onMoved: v => app.setVolume(v)
                    }
                    Row {
                        id: controls
                        x: Math.max(110, (parent.width - width) / 2)
                        spacing: 8

                        AButton {
                            variant: "ghost"
                            icon: "skip-back"
                            iconSize: 15
                            name: "Previous"
                            onClicked: Playback.skip("music", -1)
                        }
                        AButton {
                            variant: "accent"
                            icon: app.state.playing ? "pause" : "play"
                            iconSize: 15
                            name: app.state.playing ? "Pause" : "Play"
                            onClicked: Playback.toggle("music")
                        }
                        AButton {
                            variant: "ghost"
                            icon: "skip-forward"
                            iconSize: 15
                            name: "Next"
                            onClicked: Playback.skip("music", 1)
                        }
                    }
                }
            }
        }

        Column {
            width: parent.width

            ASection {
                text: "All tracks"
                note: app.liked.length + " liked"
            }

            Repeater {
                model: app.tracks.length

                ARow {
                    id: row
                    required property int index
                    readonly property var t: app.tracks[index] ?? app.tracks[0]
                    selected: index === app.current
                    name: t.title
                    onClicked: Playback.play("music", t.id, true)

                    Item {
                        width: parent.width
                        height: 33

                        Item {
                            width: 16
                            height: parent.height

                            AText {
                                anchors.centerIn: parent
                                visible: !bars.visible
                                text: row.index + 1
                                size: 10
                                muted: true
                                mono: true
                            }
                            Row {
                                id: bars
                                anchors.centerIn: parent
                                visible: row.index === app.current && app.state.playing
                                height: 12
                                spacing: 2

                                Repeater {
                                    model: 3

                                    Rectangle {
                                        id: bar
                                        required property int index
                                        anchors.bottom: parent.bottom
                                        width: 2
                                        height: 5 + ((row.index + index * 3) % 3) * 3
                                        color: Theme.accent

                                        SequentialAnimation on opacity {
                                            running: bars.visible && Theme.ms(100) > 0
                                            loops: Animation.Infinite
                                            PauseAnimation {
                                                duration: bar.index * 120
                                            }
                                            NumberAnimation {
                                                to: 0.5
                                                duration: 400
                                            }
                                            NumberAnimation {
                                                to: 1
                                                duration: 400
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        Column {
                            x: 24
                            width: parent.width - x - 70

                            AText {
                                width: parent.width
                                text: row.t.title
                                size: 12
                            }
                            AText {
                                width: parent.width
                                text: row.t.artist
                                size: 10
                                muted: true
                            }
                        }
                        Row {
                            anchors.right: parent.right
                            anchors.verticalCenter: parent.verticalCenter
                            spacing: 8

                            Icon {
                                anchors.verticalCenter: parent.verticalCenter
                                visible: app.liked.includes(row.t.id)
                                name: "heart-filled"
                                size: 10
                                color: Theme.danger
                            }
                            AText {
                                text: row.t.len
                                size: 10
                                muted: true
                                mono: true
                            }
                        }
                    }
                }
            }
        }
    }
}
