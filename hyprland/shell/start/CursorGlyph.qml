import QtQuick
import qs.services
import qs.components

// A mark that trails the pointer over the start screen and says what a click
// would do. It takes no events and the system cursor stays.
Item {
    id: root

    property point at
    property string mode: "" // "" while there is no pointer: idle, tile, control
    property bool down: false
    property string flash: ""

    readonly property string shown: flash || mode
    readonly property int size: shown === "tile" ? 34 : shown === "control" ? 22 : shown === "menu" || shown === "zoom" ? 30 : 8

    function show(name) {
        flash = name;
        clear.restart();
    }

    function pulse() {
        ring.restart();
    }

    x: at.x
    y: at.y
    visible: mode !== ""

    Timer {
        id: clear
        interval: 500
        onTriggered: root.flash = ""
    }

    Spring {
        id: span
        to: root.size
        stiffness: 520
        damping: 34
        mass: 0.5
    }
    Spring {
        id: squeeze
        to: root.down ? 0.75 : 1
        stiffness: 520
        damping: 34
        mass: 0.5
    }

    // Drawn twice: a dark halo under the accent, so it shows on any tile.
    Repeater {
        model: 2

        Item {
            id: glyph
            required property int index

            readonly property color ink: index ? Theme.accent : Qt.rgba(0, 0, 0, 0.75)
            readonly property real grow: index ? 0 : 1
            readonly property real d: span.value

            x: -d / 2
            y: -d / 2
            width: d
            height: d
            scale: squeeze.value

            Rectangle {
                visible: root.shown === "idle"
                anchors.centerIn: parent
                width: parent.d * 18 / 32 + 2 * glyph.grow
                height: width
                radius: width / 2
                color: glyph.ink
            }

            Rectangle {
                visible: root.shown === "control" || root.shown === "menu" || root.shown === "zoom"
                anchors.centerIn: parent
                width: parent.d * (root.shown === "control" ? 29 : 30) / 32 + 2 * glyph.grow
                height: width
                radius: width / 2
                color: "transparent"
                border.color: glyph.ink
                border.width: parent.d * (root.shown === "control" ? 3 : 2) / 32 + 2 * glyph.grow
            }

            // Corner brackets around a tile.
            Repeater {
                model: root.shown === "tile" ? 8 : 0

                Rectangle {
                    required property int index

                    readonly property int corner: Math.floor(index / 2)
                    readonly property bool flat: index % 2 === 0
                    readonly property real unit: glyph.d / 32
                    readonly property real long_: 8 * unit
                    readonly property real thick: 2 * unit
                    readonly property bool atRight: corner === 1 || corner === 2
                    readonly property bool atBottom: corner >= 2

                    x: (atRight ? glyph.d - (flat ? long_ : thick) - unit : unit) - glyph.grow
                    y: (atBottom ? glyph.d - (flat ? thick : long_) - unit : unit) - glyph.grow
                    width: (flat ? long_ : thick) + 2 * glyph.grow
                    height: (flat ? thick : long_) + 2 * glyph.grow
                    color: glyph.ink
                }
            }
        }
    }

    Icon {
        visible: root.shown === "menu" || root.shown === "zoom"
        x: span.value / 2
        y: -span.value / 2 - 4
        name: root.shown === "menu" ? "menu" : "zoom-in"
        size: 12
        color: Theme.accent
    }

    Rectangle {
        id: wave
        property real t: 1

        visible: t < 1
        x: -width / 2
        y: -width / 2
        width: 32 * (0.3 + 1.1 * t)
        height: width
        radius: width / 2
        color: "transparent"
        border.color: Theme.accent
        border.width: 2
        opacity: 1 - t

        NumberAnimation {
            id: ring
            target: wave
            property: "t"
            from: 0
            to: 1
            duration: Theme.ms(360)
            easing.type: Easing.OutQuad
        }
    }
}
