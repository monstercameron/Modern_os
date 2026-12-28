pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui
import "../data/demoData.mjs" as Demo

AppFrame {
    id: app

    property bool inCall: false
    property bool muted: false
    property bool camera: true
    property int seconds: 0
    property string speaking: "sarah"
    readonly property var participants: Demo.PEOPLE.slice(0, 4)
    readonly property string clock: String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0")

    function leave() {
        inCall = false;
        seconds = 0;
    }

    Timer {
        interval: 1000
        repeat: true
        running: app.inCall
        onTriggered: app.seconds++
    }
    // Who is speaking moves round, so the ring has something to do.
    Timer {
        interval: 2600
        repeat: true
        running: app.inCall
        onTriggered: app.speaking = app.participants[Math.floor(Math.random() * app.participants.length)].id
    }

    title: "Video Call"
    subtitle: inCall ? "Connected · " + clock + " · " + participants.length + " people" : "Not in a call"
    onIntent: data => {
        if (data.action === "join")
            inCall = true;
    }
    consoleSpec: ({
            intro: "Video console. Join, leave, mute, or check who is here.",
            suggestions: ["join", "mute", "who is here?"],
            handler: t => {
                const q = t.toLowerCase();
                if (/join|start/.test(q)) {
                    app.inCall = true;
                    return "Joined the call.";
                }
                if (/leave|hang/.test(q)) {
                    app.leave();
                    return "Left the call.";
                }
                if (/unmute/.test(q)) {
                    app.muted = false;
                    return "Microphone on.";
                }
                if (/mute/.test(q)) {
                    app.muted = true;
                    return "Microphone muted.";
                }
                if (/camera/.test(q)) {
                    app.camera = !app.camera;
                    return "Camera " + (app.camera ? "on" : "off") + ".";
                }
                if (/who/.test(q))
                    return app.participants.map(p => p.name + " (" + p.role + ")").join("\n");
                return null;
            }
        })
    widget: ({
            inCall: inCall,
            clock: clock,
            speaking: Demo.personById(speaking)?.name,
            muted: muted,
            camera: camera,
            people: participants.length
        })
    widgetActions: ({
            join: () => app.inCall = true,
            mute: () => app.muted = !app.muted
        })

    // The lobby.
    Column {
        visible: !app.inCall
        anchors.centerIn: parent
        width: parent.width - 48

        Row {
            anchors.horizontalCenter: parent.horizontalCenter
            spacing: -8

            Repeater {
                model: app.participants

                Avatar {
                    required property var modelData
                    person: modelData
                    size: 34
                }
            }
        }
        Item {
            width: 1
            height: 12
        }
        AText {
            width: parent.width
            horizontalAlignment: Text.AlignHCenter
            text: "Roadmap sync"
            font.weight: Font.Medium
        }
        Item {
            width: 1
            height: 4
        }
        AText {
            width: parent.width
            horizontalAlignment: Text.AlignHCenter
            wraps: true
            text: app.participants.length + " people waiting · camera and mic are simulated"
            size: 12
            muted: true
        }
        Item {
            width: 1
            height: 16
        }
        Row {
            anchors.horizontalCenter: parent.horizontalCenter
            spacing: 12

            AToggle {
                label: "Mic"
                name: "Microphone"
                checked: !app.muted
                onToggled: on => app.muted = !on
            }
            AToggle {
                label: "Camera"
                checked: app.camera
                onToggled: on => app.camera = on
            }
        }
        Item {
            width: 1
            height: 16
        }
        AButton {
            anchors.horizontalCenter: parent.horizontalCenter
            variant: "accent"
            text: "Join call"
            onClicked: app.inCall = true
        }
    }

    Item {
        visible: app.inCall
        anchors.fill: parent
        anchors.margins: 12

        Grid {
            id: tiles
            readonly property int fit: Math.max(1, Math.floor((width + 8) / 138))
            width: parent.width
            height: parent.height - buttons.height - 12
            columns: Math.min(fit, 5)
            spacing: 8

            readonly property real cell: Math.floor((width - (columns - 1) * 8) / columns)
            readonly property real tall: Math.max(86, Math.floor((height - (Math.ceil(5 / columns) - 1) * 8) / Math.ceil(5 / columns)))

            Repeater {
                model: app.participants.concat([null])

                Rectangle {
                    id: seat
                    required property var modelData
                    readonly property bool me: !modelData
                    readonly property bool active: !me && app.speaking === modelData.id

                    width: tiles.cell
                    height: tiles.tall
                    color: Theme.surfaceAlt
                    radius: Theme.radius.control

                    Rectangle {
                        anchors.fill: parent
                        anchors.margins: -2
                        color: "transparent"
                        border.width: 2
                        border.color: seat.active ? Theme.accent : Theme.alpha(Theme.accent, 0)

                        Behavior on border.color {
                            ColorAnimation {
                                duration: Theme.ms(Theme.motion.fast)
                            }
                        }
                    }

                    Avatar {
                        anchors.centerIn: parent
                        visible: !seat.me || app.camera
                        round: true
                        size: 40
                        person: seat.me ? ({
                                initials: "ME",
                                color: ""
                            }) : seat.modelData
                    }
                    Row {
                        anchors.centerIn: parent
                        visible: seat.me && !app.camera
                        spacing: 4

                        Icon {
                            anchors.verticalCenter: parent.verticalCenter
                            name: "video-off"
                            size: 13
                            color: Theme.textMuted
                        }
                        AText {
                            text: "Camera off"
                            size: 11
                            muted: true
                        }
                    }
                    Row {
                        x: 8
                        anchors.bottom: parent.bottom
                        anchors.bottomMargin: 4
                        spacing: 4

                        AText {
                            text: seat.me ? "You" : seat.modelData.name.split(" ")[0]
                            size: 10
                        }
                        Rectangle {
                            anchors.verticalCenter: parent.verticalCenter
                            visible: seat.active
                            width: 6
                            height: 6
                            radius: 3
                            color: Theme.success
                        }
                        Icon {
                            anchors.verticalCenter: parent.verticalCenter
                            visible: seat.me && app.muted
                            name: "mic-off"
                            size: 10
                            color: Theme.text
                        }
                    }
                }
            }
        }

        Flow {
            id: buttons
            anchors.bottom: parent.bottom
            anchors.horizontalCenter: parent.horizontalCenter
            width: Math.min(parent.width, 320)
            spacing: 8
            leftPadding: Math.max(0, (width - (muteButton.width + cameraButton.width + leaveButton.width + 16)) / 2)

            AButton {
                id: muteButton
                active: app.muted
                icon: app.muted ? "mic-off" : "mic"
                iconSize: 13
                text: app.muted ? "Unmute" : "Mute"
                onClicked: app.muted = !app.muted
            }
            AButton {
                id: cameraButton
                active: !app.camera
                icon: app.camera ? "video" : "video-off"
                iconSize: 13
                text: "Camera"
                name: "Camera " + (app.camera ? "on" : "off")
                onClicked: app.camera = !app.camera
            }
            AButton {
                id: leaveButton
                variant: "danger"
                text: "Leave"
                onClicked: app.leave()
            }
        }
    }
}
