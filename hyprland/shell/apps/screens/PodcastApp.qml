pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui

AppFrame {
    id: app

    readonly property var state: Playback.state.podcast
    readonly property var shows: Playback.library.podcast.map(x => ({
                id: x.id,
                title: x.show,
                ep: x.title,
                len: Math.round(x.duration / 60),
                progress: Playback.positionOf(Playback.state, "podcast", x.id) / x.duration * 100
            }))
    readonly property var current: shows.find(s => s.id === state.id) ?? shows[0]
    readonly property real at: Playback.positionOf(Playback.state, "podcast", state.id)

    function setRate(r) {
        Playback.setOption("podcast", "rate", r);
    }

    function ask(t) {
        const q = t.toLowerCase();
        if (/unplayed|new/.test(q)) {
            const u = shows.filter(s => s.progress === 0);
            return u.length ? u.map(s => "- " + s.title + ": " + s.ep).join("\n") : "Everything is started.";
        }
        if (/speed|rate/.test(q)) {
            const n = parseFloat(q.replace(/[^\d.]/g, ""));
            if (n) {
                setRate(n);
                return "Speed " + n + "×.";
            }
        }
        if (/pause/.test(q)) {
            Playback.pause("podcast");
            return "Paused.";
        }
        const hit = shows.find(s => q.includes(s.title.toLowerCase().split(" ")[0]));
        if (hit) {
            Playback.play("podcast", hit.id);
            return "Playing \"" + hit.ep + "\".";
        }
        return null;
    }

    title: "Podcasts"
    subtitle: shows.length + " subscriptions · " + state.rate + "× speed"
    consoleSpec: ({
            // What the console calls the app: its header, not its menu name.
            title: "Podcasts",
            intro: "Podcast console. Play a show, change speed, or see what is unplayed.",
            suggestions: ["what is unplayed?", "play design notes", "speed 2"],
            handler: t => app.ask(t)
        })
    widget: ({
            show: current.title,
            title: current.ep,
            playing: state.playing,
            elapsed: at,
            duration: Playback.itemOf("podcast", state.id).duration
        })
    widgetActions: ({
            toggle: () => Playback.toggle("podcast")
        })

    toolbar: [
        ASegmented {
            options: [
                {
                    value: 1,
                    label: "1×"
                },
                {
                    value: 1.5,
                    label: "1.5×"
                },
                {
                    value: 2,
                    label: "2×"
                }
            ]
            value: app.state.rate
            onChanged: value => app.setRate(value)
        }
    ]

    APane {
        anchors.fill: parent

        ACard {
            width: parent.width
            pad: 12

            Column {
                width: parent.width

                AText {
                    text: "NOW PLAYING"
                    size: 10
                    // (an inline run in the demo: the card's line, not its own)
                    line: 19.5
                    muted: true
                    font.letterSpacing: 0.5
                }
                AText {
                    width: parent.width
                    text: app.current.ep
                    font.weight: Font.DemiBold
                }
                AText {
                    width: parent.width
                    text: app.current.title + " · " + app.current.len + " min"
                    size: 12
                    muted: true
                }
                Item {
                    width: 1
                    height: 8
                }
                AMeter {
                    value: app.current.progress
                }
                Item {
                    width: 1
                    height: 8
                }
                Item {
                    width: parent.width
                    height: 32

                    AText {
                        anchors.verticalCenter: parent.verticalCenter
                        text: Playback.clockTime(app.at) + " / " + app.current.len + " min"
                        size: 10
                        mono: true
                        muted: true
                    }
                    AButton {
                        anchors.right: parent.right
                        variant: "accent"
                        icon: app.state.playing ? "pause" : "play"
                        iconSize: 13
                        text: app.state.playing ? "Pause" : "Play"
                        onClicked: Playback.toggle("podcast")
                    }
                }
            }
        }

        Column {
            width: parent.width

            ASection {
                text: "Library"
            }

            Repeater {
                model: app.shows.length

                ARow {
                    id: row
                    required property int index
                    readonly property var s: app.shows[index]
                    selected: s.id === app.state.id
                    name: s.ep
                    onClicked: Playback.play("podcast", s.id)

                    Item {
                        width: parent.width
                        height: 33

                        Column {
                            width: parent.width - tag.width - 8

                            AText {
                                width: parent.width
                                text: row.s.ep
                                size: 12
                            }
                            AText {
                                width: parent.width
                                text: row.s.title + " · " + row.s.len + " min"
                                size: 10
                                muted: true
                            }
                        }
                        ATag {
                            id: tag
                            anchors.right: parent.right
                            anchors.verticalCenter: parent.verticalCenter
                            tone: row.s.progress >= 100 ? "success" : row.s.progress > 0 ? "accent" : "default"
                            text: row.s.progress >= 100 ? "Played" : row.s.progress > 0 ? Math.round(row.s.progress) + "%" : "New"
                        }
                    }
                }
            }
        }
    }
}
