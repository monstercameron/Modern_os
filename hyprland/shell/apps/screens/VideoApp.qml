pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui
import qs.session

AppFrame {
    id: app

    // Your own videos when there are any, else the sample programmes and their
    // pretend clock.
    readonly property bool own: Media.videos.length > 0
    property string ownId
    property bool ownPlaying: false
    // A playing video keeps the screen awake while its window is open, not
    // after (session/Idle.qml).
    property bool counted: false
    function count(on) {
        if (on === counted)
            return;
        counted = on;
        SessionState.watching += on ? 1 : -1;
    }
    onPlayingChanged: count(playing)
    Component.onDestruction: count(false)
    readonly property var programmes: own ? Media.videos.map(path => ({
                id: path,
                title: Media.name(path),
                duration: 0
            })) : Playback.library.video
    readonly property var item: programmes.find(x => x.id === (own ? ownId : Playback.state.video.id)) ?? programmes[0]
    readonly property bool playing: own ? ownPlaying : Playback.state.video.playing
    readonly property real total: own ? view.item?.duration ?? 0 : item.duration
    readonly property real at: own ? view.item?.position ?? 0 : Playback.positionOf(Playback.state, "video", item.id)
    readonly property int pos: total ? Math.round(at / total * 100) : 0
    readonly property var upNext: programmes.filter(v => v.id !== item.id).slice(0, 8)
    property string quality: "1080p"
    property bool captions: false

    function setPlaying(on) {
        if (own)
            ownPlaying = on;
        else if (on)
            Playback.play("video");
        else
            Playback.pause("video");
    }

    function seekPercent(percent) {
        if (own)
            view.item?.seek(percent / 100 * total);
        else
            Playback.seek("video", percent / 100 * total);
    }

    function start(id) {
        if (own) {
            ownId = id;
            ownPlaying = true;
        } else {
            Playback.play("video", id, true);
        }
    }

    function ask(t) {
        const q = t.toLowerCase();
        if (/pause/.test(q)) {
            setPlaying(false);
            return "Paused.";
        }
        if (/play/.test(q)) {
            setPlaying(true);
            return "Playing.";
        }
        if (/caption|subtitle/.test(q)) {
            captions = !/off/.test(q);
            return "Captions " + (captions ? "on" : "off") + ".";
        }
        if (/4k|1080|720/.test(q)) {
            const m = q.match(/4k|1080p?|720p?/)[0];
            quality = m === "4k" ? "4K" : m.endsWith("p") ? m : m + "p";
            return "Quality " + m + ".";
        }
        if (/seek/.test(q)) {
            const n = parseInt(q.replace(/\D+/g, ""), 10);
            if (!Number.isNaN(n)) {
                seekPercent(Math.min(100, n));
                return "Seeked to " + n + "%.";
            }
        }
        return null;
    }

    Component.onCompleted: {
        Media.scan();
        count(playing);
    }

    title: "Video"
    subtitle: item.title + " · " + quality + (captions ? " · CC" : "")
    onIntent: data => {
        if (data.action === "resume")
            setPlaying(true);
    }
    consoleSpec: ({
            intro: "Video console. Play, pause, seek, or change quality.",
            suggestions: ["play", "seek 75", "captions on"],
            handler: t => app.ask(t)
        })

    toolbar: [
        ASegmented {
            options: ["720p", "1080p", "4K"]
            capital: false
            value: app.quality
            onChanged: value => app.quality = value
        }
    ]

    APane {
        anchors.fill: parent

        Rectangle {
            width: parent.width
            height: width * 9 / 16
            color: "#000000"
            radius: Theme.radius.control
            clip: true

            Loader {
                id: view
                anchors.fill: parent
                active: app.own
                source: "../media/VideoView.qml"
                onLoaded: {
                    item.source = Qt.binding(() => Media.url(app.item.id));
                    item.playing = Qt.binding(() => app.ownPlaying);
                    item.ended.connect(() => app.ownPlaying = false);
                }
            }

            AButton {
                anchors.centerIn: parent
                width: 48
                height: 48
                radius: 24
                variant: "accent"
                icon: app.playing ? "pause" : "play"
                iconSize: 18
                name: app.playing ? "Pause" : "Play"
                opacity: app.own && app.playing && !hovered ? 0 : 1
                scale: hovered ? 1.1 : 1
                onClicked: app.setPlaying(!app.playing)

                Behavior on scale {
                    NumberAnimation {
                        duration: Theme.ms(Theme.motion.fast)
                    }
                }
            }

            Rectangle {
                visible: app.captions && !app.own
                anchors.horizontalCenter: parent.horizontalCenter
                anchors.bottom: parent.bottom
                anchors.bottomMargin: 24
                width: Math.min(parent.width - 16, caption.implicitWidth + 16)
                height: caption.height + 8
                color: Qt.rgba(0, 0, 0, 0.6)

                AText {
                    id: caption
                    x: 8
                    y: 4
                    width: parent.width - 16
                    text: "…the tide retreats, and the shoreline changes shape overnight."
                    size: 11
                    color: "#ffffff"
                }
            }

            Range {
                x: 8
                anchors.bottom: parent.bottom
                anchors.bottomMargin: 4
                width: parent.width - 16
                value: app.pos
                name: "Seek"
                onMoved: v => app.seekPercent(v)
            }
        }

        Item {
            width: parent.width
            height: 19

            AText {
                id: time
                anchors.verticalCenter: parent.verticalCenter
                text: Playback.clockTime(app.at) + " / " + Playback.clockTime(app.total)
                size: 11
                mono: true
                muted: true
            }
            ATag {
                x: time.width + 12
                tone: app.playing ? "accent" : "default"
                text: app.playing ? "Playing" : "Paused"
            }
            AToggle {
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                label: "Captions"
                checked: app.captions
                onToggled: on => app.captions = on
            }
        }

        ACard {
            width: parent.width
            pad: 12

            Column {
                width: parent.width

                ASection {
                    text: "Up next"
                }

                Repeater {
                    model: app.upNext

                    ARow {
                        id: row
                        required property var modelData
                        required property int index
                        inset: 0
                        name: modelData.title
                        onClicked: app.start(modelData.id)

                        Item {
                            width: parent.width
                            height: 18

                            AText {
                                anchors.verticalCenter: parent.verticalCenter
                                text: row.index + 1
                                size: 10
                                mono: true
                                muted: true
                            }
                            AText {
                                x: 24
                                width: parent.width - 80
                                text: row.modelData.title
                                size: 12
                            }
                            AText {
                                anchors.right: parent.right
                                anchors.verticalCenter: parent.verticalCenter
                                text: row.modelData.duration ? Playback.clockTime(row.modelData.duration) : ""
                                size: 10
                                muted: true
                            }
                        }
                    }
                }
            }
        }
    }
}
