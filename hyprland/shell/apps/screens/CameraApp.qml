pragma ComponentBehavior: Bound

import QtQuick
import QtQuick.Effects
import Quickshell
import qs.services
import qs.components
import qs.apps
import qs.apps.ui

AppFrame {
    id: app

    readonly property var filters: ["none", "mono", "warm", "cool"]
    // A real camera is used when there is one; its pictures go to Pictures.
    readonly property bool real: Media.cameras.length > 0 && view.status === Loader.Ready
    readonly property var shots: Example.value("camera.shots", [])
    property string filter: "none"
    property int countdown: 0

    // Roughly what CSS's grayscale, sepia and hue-rotate make of a colour.
    function filtered(colour, how) {
        const c = Qt.color(colour);
        let r = c.r, g = c.g, b = c.b;
        const mix = (m, amount) => {
            const to = [0, 1, 2].map(i => m[i * 3] * r + m[i * 3 + 1] * g + m[i * 3 + 2] * b);
            r += (to[0] - r) * amount;
            g += (to[1] - g) * amount;
            b += (to[2] - b) * amount;
        };
        const saturate = s => mix([0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s, 0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s, 0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s], 1);
        if (how === "mono") {
            saturate(0);
        } else if (how === "warm") {
            mix([0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131], 0.45);
            saturate(1.4);
        } else if (how === "cool") {
            mix([-0.574, 1.43, 0.144, 0.426, 0.43, 0.144, 0.426, 1.43, -0.856], 1);
            saturate(1.2);
        }
        const clamp = v => Math.max(0, Math.min(1, v));
        return Qt.rgba(clamp(r), clamp(g), clamp(b), c.a);
    }

    function add(shot) {
        Example.set("camera.shots", [shot].concat(shots).slice(0, 12));
    }

    function capture() {
        const id = Math.max(Date.now(), (shots[0]?.id ?? 0) + 1);
        if (real) {
            const folder = Media.home + "/Pictures/Camera";
            Quickshell.execDetached(["mkdir", "-p", folder]);
            view.item.capture(folder);
        } else {
            add({
                id: id,
                tone: String(Qt.hsla((shots.length * 57) % 360 / 360, 0.55, 0.45, 1)),
                filter: filter
            });
        }
    }

    function timed() {
        countdown = 3;
    }

    function ask(t) {
        const q = t.toLowerCase();
        if (/timer|countdown/.test(q)) {
            timed();
            return "Three, two, one…";
        }
        if (/take|shot|photo|capture/.test(q)) {
            capture();
            return "Captured.";
        }
        if (/clear/.test(q)) {
            Example.set("camera.shots", []);
            return "Roll cleared.";
        }
        const f = filters.find(k => q.includes(k));
        if (f) {
            filter = f;
            return "Filter set to " + f + ".";
        }
        return null;
    }

    Component.onCompleted: Media.scan()

    Timer {
        interval: 700
        repeat: true
        running: app.countdown > 0
        onTriggered: {
            if (app.countdown === 1)
                app.capture();
            app.countdown--;
        }
    }

    title: "Camera"
    subtitle: shots.length + " shots · " + filter + " filter"
    consoleSpec: ({
            intro: "Camera console. Take a shot, use the timer, or change filter.",
            suggestions: ["take a photo", "timer", "filter mono"],
            handler: t => app.ask(t)
        })

    toolbar: [
        ASegmented {
            options: app.filters
            value: app.filter
            onChanged: value => app.filter = value
        }
    ]

    APane {
        anchors.fill: parent

        Rectangle {
            id: finder
            width: parent.width
            height: width * 9 / 16
            radius: Theme.radius.control
            clip: true

            gradient: Gradient {
                GradientStop {
                    position: 0
                    color: app.filtered(Theme.surfaceAlt, app.filter)
                }
                GradientStop {
                    position: 1
                    color: app.filtered(Theme.background, app.filter)
                }
            }

            Loader {
                id: view
                anchors.fill: parent
                active: Media.cameras.length > 0
                source: "../media/CameraView.qml"
                onLoaded: item.saved.connect(path => app.add({
                        id: Date.now(),
                        path: path,
                        tone: "#000000",
                        filter: app.filter
                    }))
                layer.enabled: app.filter !== "none"
                layer.effect: MultiEffect {
                    saturation: app.filter === "mono" ? -1 : 0.3
                    colorization: app.filter === "warm" ? 0.3 : app.filter === "cool" ? 0.3 : 0
                    colorizationColor: app.filter === "warm" ? "#c08040" : "#4080c0"
                }
            }

            AText {
                anchors.centerIn: parent
                visible: app.countdown > 0
                text: app.countdown
                size: 48
                line: 48
                color: app.filtered(Theme.accent, app.filter)
                font.weight: Font.DemiBold
            }
            AText {
                anchors.centerIn: parent
                visible: app.countdown === 0 && !app.real
                text: "Viewfinder (simulated)"
                size: 12
                muted: true
            }

            Rectangle {
                anchors.horizontalCenter: parent.horizontalCenter
                anchors.bottom: parent.bottom
                anchors.bottomMargin: 12
                width: 44
                height: 44
                radius: 22
                color: app.filtered(Theme.surface, app.filter)
                border.width: 4
                border.color: app.filtered(Theme.accent, app.filter)
                activeFocusOnTab: true
                Accessible.role: Accessible.Button
                Accessible.name: "Shutter"
                Keys.onReturnPressed: app.capture()
                Keys.onSpacePressed: app.capture()

                MouseArea {
                    anchors.fill: parent
                    cursorShape: Qt.PointingHandCursor
                    onClicked: app.capture()
                }
            }
            AButton {
                anchors.right: parent.right
                anchors.rightMargin: 12
                anchors.bottom: parent.bottom
                anchors.bottomMargin: 16
                text: "Timer"
                onClicked: app.timed()
            }
        }

        AEmpty {
            visible: app.shots.length === 0
            title: "No shots yet"
            hint: "Press the shutter, or say “take a photo” in the console."
        }

        Grid {
            id: roll
            visible: app.shots.length > 0
            width: parent.width
            columns: Math.max(1, Math.floor((width + 8) / 78))
            spacing: 8

            Repeater {
                model: app.shots

                Rectangle {
                    id: shot
                    required property var modelData
                    width: Math.floor((roll.width - (roll.columns - 1) * 8) / roll.columns)
                    height: width
                    color: app.filtered(modelData.tone, modelData.filter)
                    radius: Theme.radius.control
                    clip: true

                    Image {
                        anchors.fill: parent
                        visible: !!shot.modelData.path
                        asynchronous: true
                        fillMode: Image.PreserveAspectCrop
                        sourceSize: Qt.size(160, 160)
                        source: shot.modelData.path ? Media.url(shot.modelData.path) : ""
                    }
                }
            }
        }
    }
}
