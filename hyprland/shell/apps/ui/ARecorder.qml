pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Services.Pipewire
import qs.services
import qs.components
import qs.apps

// Voice and Recorder. With a microphone it records real clips, kept in the
// shell's state folder; without one it is the prototype's silent demo, which is
// also where the sample clips come from.
AppFrame {
    id: app

    property string appId: win.appId
    property string appName
    readonly property bool mic: !!Pipewire.defaultAudioSource
    readonly property string folder: Apps.stateDir + "/" + appId
    property bool recording: false
    property int seconds: 0
    property var levels: flat()
    property var own: [] // { id, name, len, path }
    readonly property var samples: Example.value(appId + ".clips", [
        {
            id: 1,
            name: "Standup notes",
            len: "1:04"
        },
        {
            id: 2,
            name: "Layout idea",
            len: "0:38"
        }
    ])
    readonly property var clips: own.concat(samples)
    property var playback: null // { id, at, length }
    property var doomed: null

    function flat() {
        return Array(28).fill(8);
    }

    function toSeconds(len) {
        const [m, s] = String(len).split(":").map(Number);
        return m * 60 + s;
    }

    function list() {
        lister.running = false;
        lister.running = true;
    }

    function record() {
        if (recording)
            return;
        playback = null;
        recording = true;
        if (mic) {
            const n = own.length + samples.length + 1;
            capture.command = ["sh", "-c", "mkdir -p \"$1\" && exec python3 \"$2\" \"$1/Clip $3 $(date +%s).wav\"", "sh", folder, Quickshell.shellDir + "/apps/media/record.py", String(n)];
            capture.running = true;
        }
    }

    function stop() {
        if (mic) {
            capture.signal(2);
        } else if (seconds > 0) {
            Example.set(appId + ".clips", [
                {
                    id: Date.now(),
                    name: "Clip " + (clips.length + 1),
                    len: Playback.clockTime(seconds)
                }
            ].concat(samples));
        }
        recording = false;
        seconds = 0;
        levels = flat();
    }

    function playClip(c) {
        playback = playback?.id === c.id ? null : {
            id: c.id,
            at: 0,
            length: toSeconds(c.len),
            path: c.path ?? ""
        };
    }

    function remove(c) {
        if (playback?.id === c.id)
            playback = null;
        if (c.path)
            doomed = c;
        else
            Example.set(appId + ".clips", samples.filter(x => x.id !== c.id));
    }

    function trash() {
        Quickshell.execDetached(["gio", "trash", "--", doomed.path]);
        doomed = null;
        relist.restart();
    }

    function ask(t) {
        const q = t.toLowerCase();
        if (/start|record/.test(q)) {
            record();
            return "Recording started.";
        }
        if (/stop/.test(q)) {
            stop();
            return "Stopped and saved.";
        }
        if (/list|clip/.test(q))
            return clips.map(c => "- " + c.name + " (" + c.len + ")").join("\n");
        if (/delete|clear/.test(q)) {
            Example.set(appId + ".clips", []);
            return own.length ? "Cleared the sample clips. Your recordings are kept: delete them one at a time." : "Cleared all clips.";
        }
        return null;
    }

    Component.onCompleted: list()
    Component.onDestruction: if (capture.running)
        capture.signal(2)

    Process {
        id: capture
        stdout: SplitParser {
            // a last reading can arrive after Stop
            onRead: line => {
                if (app.recording)
                    app.levels = app.levels.slice(1).concat([10 + Math.round(Number(line) * 0.75)]);
            }
        }
        onExited: app.list()
    }
    Process {
        id: player
        command: ["pw-play", app.playback?.path ?? ""]
        running: !!app.playback?.path
    }
    // Name, path and size in bytes: sixteen kHz mono makes 32000 a second.
    Process {
        id: lister
        command: ["sh", "-c", "for f in \"$1\"/*.wav; do [ -f \"$f\" ] && stat -c '%s\t%Y\t%n' \"$f\"; done", "sh", app.folder]
        stdout: StdioCollector {
            onStreamFinished: app.own = this.text.split("\n").filter(Boolean).map(line => {
                const [size, time, path] = line.split("\t");
                const file = path.slice(path.lastIndexOf("/") + 1);
                return {
                    id: path,
                    path: path,
                    time: Number(time),
                    name: file.replace(/ \d+\.wav$/, ""),
                    len: Playback.clockTime(Math.max(0, Math.round((size - 44) / 32000)))
                };
            }).sort((a, b) => b.time - a.time)
        }
    }
    Timer {
        id: relist
        interval: 400
        onTriggered: app.list()
    }

    Timer {
        interval: 1000
        repeat: true
        running: app.recording
        onTriggered: app.seconds++
    }
    Timer {
        interval: 110
        repeat: true
        running: app.recording && !app.mic
        onTriggered: app.levels = app.levels.slice(1).concat([10 + Math.round(Math.random() * 75)])
    }
    Timer {
        interval: 1000
        repeat: true
        running: !!app.playback
        onTriggered: app.playback = app.playback.at + 1 >= app.playback.length ? null : Object.assign({}, app.playback, {
            at: app.playback.at + 1
        })
    }

    title: appName
    subtitle: recording ? "Recording · " + Playback.clockTime(seconds) : clips.length + " clips"
    consoleSpec: ({
            intro: appName + " console. Start and stop recording, or list clips.",
            suggestions: ["start recording", "stop", "list clips"],
            handler: t => app.ask(t)
        })
    widget: ({
            recording: recording,
            seconds: !recording && playback ? playback.at : seconds,
            levels: recording ? levels : null,
            playing: clips.find(c => c.id === playback?.id)?.name ?? null,
            clips: clips.length,
            latest: clips[0] ? {
                name: clips[0].name,
                len: clips[0].len
            } : null
        })
    widgetActions: ({
            record: () => app.record(),
            stop: () => app.stop()
        })

    APane {
        anchors.fill: parent

        ACard {
            width: parent.width
            pad: 16

            Column {
                width: parent.width
                spacing: 12

                Row {
                    anchors.horizontalCenter: parent.horizontalCenter
                    height: 56
                    spacing: 3

                    Repeater {
                        model: 28

                        Rectangle {
                            required property int index
                            anchors.bottom: parent.bottom
                            width: 6
                            height: 56 * Math.min(100, app.levels[index]) / 100
                            radius: 1
                            color: app.recording ? Theme.accent : Theme.border

                            Behavior on height {
                                NumberAnimation {
                                    duration: Theme.ms(Theme.motion.fast)
                                }
                            }
                        }
                    }
                }
                AText {
                    width: parent.width
                    horizontalAlignment: Text.AlignHCenter
                    text: Playback.clockTime(app.seconds)
                    size: 18
                    line: 28
                    mono: true
                }
                AButton {
                    anchors.horizontalCenter: parent.horizontalCenter
                    variant: app.recording ? "danger" : "accent"
                    icon: app.recording ? "square" : "mic"
                    iconSize: 13
                    text: app.recording ? "Stop" : "Record"
                    onClicked: app.recording ? app.stop() : app.record()
                }
            }
        }

        Column {
            width: parent.width

            ASection {
                text: "Clips"
            }
            AEmpty {
                visible: app.clips.length === 0
                title: "No clips"
                hint: "Press Record to make one."
            }
            Column {
                width: parent.width
                spacing: 6

                Repeater {
                    model: app.clips

                    ACard {
                        id: clip
                        required property var modelData
                        readonly property bool playing: app.playback?.id === modelData.id
                        width: parent.width

                        Item {
                            width: parent.width
                            height: 34

                            AIcon {
                                x: 12
                                anchors.verticalCenter: parent.verticalCenter
                                icon: clip.playing ? "square" : "play"
                                size: 12
                                name: (clip.playing ? "Stop " : "Play ") + clip.modelData.name
                                onClicked: app.playClip(clip.modelData)
                            }
                            AText {
                                x: 32
                                anchors.verticalCenter: parent.verticalCenter
                                width: parent.width - x - length.width - 44
                                text: clip.modelData.name
                                size: 12
                            }
                            AText {
                                id: length
                                anchors.right: cross.left
                                anchors.rightMargin: 8
                                anchors.verticalCenter: parent.verticalCenter
                                text: clip.playing ? Playback.clockTime(app.playback.at) + " / " + clip.modelData.len + (clip.modelData.path ? "" : " · silent demo") : clip.modelData.len
                                size: 10
                                mono: true
                                muted: true
                            }
                            Item {
                                id: cross
                                anchors.right: parent.right
                                anchors.rightMargin: 12
                                anchors.verticalCenter: parent.verticalCenter
                                width: 10
                                height: 19

                                AText {
                                    anchors.centerIn: parent
                                    text: "×"
                                    color: Theme.danger
                                }
                                MouseArea {
                                    anchors.fill: parent
                                    anchors.margins: -5
                                    cursorShape: Qt.PointingHandCursor
                                    Accessible.role: Accessible.Button
                                    Accessible.name: "Delete clip"
                                    onClicked: app.remove(clip.modelData)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    AModal {
        open: !!app.doomed
        title: "Delete recording"
        onClosed: app.doomed = null
        footer: [
            AButton {
                text: "Cancel"
                onClicked: app.doomed = null
            },
            AButton {
                variant: "danger"
                text: "Move to Trash"
                onClicked: app.trash()
            }
        ]

        AText {
            width: parent.width
            wraps: true
            size: 12
            text: "Move \"" + (app.doomed?.name ?? "") + "\" to the Trash?"
        }
    }
}
