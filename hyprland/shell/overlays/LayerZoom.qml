import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.components

// Going into a snapshot and coming back out, as one zoom (the prototype's
// zoom.js): the desktop inside grows from the picture on its tile while the one
// around it rushes past, and shrinks back into its place on the way out. Both
// are pictures, taken before the desktop changes underneath: the one on screen
// whole, the other from its windows.
PanelWindow {
    id: win

    readonly property var crossing: Rooms.zoom
    readonly property var monitor: Desktop.focusedMonitor
    // "taking" the pictures, then "up" over the desktop they were taken from,
    // then "moving", with the desktop changed underneath.
    property string phase: ""
    property real u: 0

    screen: Desktop.screenNamed(monitor?.name)
    visible: !!crossing && phase !== ""
    color: "transparent"
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.namespace: "modern-layer-zoom"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
    mask: Region {}
    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }

    onCrossingChanged: {
        if (!crossing)
            return;
        run.stop();
        settle.stop();
        u = 0;
        phase = "taking";
        limit.restart();
    }

    function ready() {
        if (phase !== "taking")
            return;
        limit.stop();
        frames = 0;
        phase = "up";
        settle.restart();
    }

    // The pictures are on screen: the desktop under them can change.
    function go() {
        if (phase !== "up")
            return;
        settle.stop();
        phase = "moving";
        run.start();
        Desktop.goTo(crossing.target);
    }

    // A picture that never comes does not hold up the way in.
    Timer {
        id: limit
        interval: 900
        onTriggered: win.ready()
    }

    // Frames drawn since the pictures went up. The first to be reported can be
    // one drawn before them, so it is the second that counts.
    property int frames: 0

    // Where no frame is reported, a short wait does instead.
    Timer {
        id: settle
        interval: 250
        onTriggered: win.go()
    }

    CapturePulse {
        on: win.phase === "taking"
        every: 16
    }

    NumberAnimation {
        id: run
        target: win
        property: "u"
        from: 0
        to: 1
        duration: Theme.ms(340)
        easing.type: Easing.BezierSpline
        easing.bezierCurve: [0.2, 0.75, 0.2, 1, 1, 1]
        onFinished: win.phase = ""
    }

    Loader {
        anchors.fill: parent
        active: win.visible

        sourceComponent: Item {
            id: stage

            // The desktop, the tile's picture on it, and where that picture
            // would take the whole desktop to be: past it, out of view.
            readonly property bool deeper: win.crossing.deeper
            readonly property rect whole: deeper ? win.crossing.to : win.crossing.from
            readonly property rect small: deeper ? win.crossing.from : win.crossing.to
            readonly property rect past: Qt.rect(whole.x + (whole.x - small.x) * whole.width / small.width, whole.y + (whole.y - small.y) * whole.height / small.height, whole.width * whole.width / small.width, whole.height * whole.height / small.height)

            function at(a, b) {
                return Qt.rect(a.x + (b.x - a.x) * win.u - (win.monitor?.x ?? 0), a.y + (b.y - a.y) * win.u - (win.monitor?.y ?? 0), a.width + (b.width - a.width) * win.u, a.height + (b.height - a.height) * win.u);
            }

            // Out of sight, not undrawn, until there is something to show.
            opacity: win.phase === "taking" ? 0.004 : 1

            Connections {
                target: stage.Window.window

                function onFrameSwapped() {
                    if (win.phase === "up" && ++win.frames >= 2)
                        win.go();
                }
            }

            // A change too small to see, so that there is a next frame to report.
            Rectangle {
                width: 1
                height: 1
                color: win.frames % 2 ? "#01000000" : "#02000000"
            }

            Timer {
                interval: 16
                repeat: true
                running: win.phase === "taking"
                onTriggered: {
                    if (shot.hasContent && other.drawn())
                        win.ready();
                }
            }

            // Covers the desktop that changes underneath.
            Rectangle {
                y: Theme.size.bar
                width: parent.width
                height: parent.height - Theme.size.bar
                color: Theme.background
            }

            Item {
                y: Theme.size.bar
                width: parent.width
                height: parent.height - Theme.size.bar
                clip: true

                // The desktop that was on screen: rushing past on the way in,
                // back into its tile on the way out.
                Item {
                    readonly property rect place: stage.deeper ? stage.at(stage.whole, stage.past) : stage.at(stage.whole, stage.small)
                    readonly property real kx: place.width / stage.whole.width
                    readonly property real ky: place.height / stage.whole.height

                    x: place.x
                    y: place.y - Theme.size.bar
                    width: place.width
                    height: place.height
                    z: stage.deeper ? 1 : 3
                    opacity: 1 - win.u
                    clip: true

                    ScreencopyView {
                        id: shot
                        x: -(stage.whole.x - (win.monitor?.x ?? 0)) * parent.kx
                        y: -(stage.whole.y - (win.monitor?.y ?? 0)) * parent.ky
                        width: win.width * parent.kx
                        height: win.height * parent.ky
                        captureSource: win.screen
                        live: false
                    }
                }

                // The other: up out of its tile, or back in from past the edges.
                SnapshotPicture {
                    id: other
                    // Not `place`: the picture has a function of that name.
                    readonly property rect spot: stage.deeper ? stage.at(stage.small, stage.whole) : stage.at(stage.past, stage.whole)

                    x: spot.x
                    y: spot.y - Theme.size.bar
                    width: spot.width
                    height: spot.height
                    z: 2
                    opacity: stage.deeper ? 0.35 + 0.65 * win.u : 0.2 + 0.8 * win.u
                    roomId: stage.deeper ? win.crossing.roomId : win.crossing.outside
                    named: false
                    literal: true
                    color: "transparent"
                }
            }
        }
    }
}
