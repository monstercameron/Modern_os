import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import Quickshell.Services.Pipewire
import qs.services
import qs.components

// The level shown for a moment when a volume, microphone or brightness key is
// pressed.
PanelWindow {
    id: win

    property string kind: "volume"
    property bool shown: false
    property int brightness: 0

    readonly property var sink: Pipewire.defaultAudioSink?.audio ?? null
    readonly property var source: Pipewire.defaultAudioSource?.audio ?? null
    readonly property var audio: kind === "mic" ? source : sink
    readonly property bool muted: kind !== "brightness" && !!audio?.muted
    readonly property int level: kind === "brightness" ? brightness : Math.round((audio?.volume ?? 0) * 100)
    readonly property string icon: kind === "brightness" ? "sun" : kind === "mic" ? (muted ? "mic-off" : "mic") : (muted || level === 0 ? "volume-x" : "volume-2")

    function show(what) {
        if (what === "brightness") {
            // The key's own command has to land first.
            read.restart();
            return;
        }
        kind = what;
        reveal();
    }

    function reveal() {
        shown = true;
        away.restart();
    }

    PwObjectTracker {
        objects: [Pipewire.defaultAudioSink, Pipewire.defaultAudioSource]
    }

    Timer {
        id: read
        interval: 80
        onTriggered: light.running = true
    }

    Process {
        id: light
        command: ["brightnessctl", "-m", "-c", "backlight"]
        stdout: StdioCollector {
            onStreamFinished: {
                const percent = parseInt(text.split(",")[3]);
                if (isNaN(percent))
                    return;
                win.brightness = percent;
                win.kind = "brightness";
                win.reveal();
            }
        }
    }

    Timer {
        id: away
        interval: 1500
        onTriggered: win.shown = false
    }

    screen: Desktop.screenNamed(Desktop.focusedMonitor?.name)
    visible: card.opacity > 0
    implicitWidth: 300
    implicitHeight: 96
    color: "transparent"
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.namespace: "modern-osd"
    WlrLayershell.layer: WlrLayer.Overlay
    mask: Region {}
    anchors.bottom: true
    margins.bottom: 64

    Item {
        id: card
        x: 18
        y: 16 + (win.shown ? 0 : 8)
        width: 264
        height: 56
        opacity: win.shown ? 1 : 0

        Behavior on opacity {
            NumberAnimation {
                duration: Theme.ms(Theme.motion.fast)
            }
        }
        Behavior on y {
            NumberAnimation {
                duration: Theme.ms(Theme.motion.fast)
                easing.type: Easing.BezierSpline
                easing.bezierCurve: [0.1, 0.9, 0.2, 1, 1, 1]
            }
        }

        Shadow {
            target: face
        }

        Rectangle {
            id: face
            anchors.fill: parent
            color: Theme.elevated
            border.color: Theme.border
            radius: Theme.radius.window

            Icon {
                x: 16
                anchors.verticalCenter: parent.verticalCenter
                name: win.icon
                size: 20
                color: win.muted ? Theme.textMuted : Theme.text
            }

            Rectangle {
                x: 52
                anchors.verticalCenter: parent.verticalCenter
                width: 148
                height: 4
                color: Theme.border

                Rectangle {
                    width: parent.width * Math.min(100, win.level) / 100
                    height: parent.height
                    color: win.muted ? Theme.textMuted : Theme.accent

                    Behavior on width {
                        NumberAnimation {
                            duration: Theme.ms(Theme.motion.instant)
                        }
                    }
                }
            }

            Label {
                anchors.right: parent.right
                anchors.rightMargin: 14
                anchors.verticalCenter: parent.verticalCenter
                text: win.muted ? "Muted" : win.level + "%"
                elide: Text.ElideNone
            }
        }
    }
}
