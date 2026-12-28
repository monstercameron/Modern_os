import QtQuick
import QtQuick.Shapes
import qs.services
import qs.components

// Windows 8's selection tick, for a moment, over what was just opened.
Item {
    id: root

    // Still under the "launcher" switch or below full motion, as in the prototype.
    readonly property bool moves: Theme.allows("launcher") && Theme.motion.level === "full"

    function show() {
        run.restart();
    }

    visible: opacity > 0
    opacity: 0

    SequentialAnimation {
        id: run

        ParallelAnimation {
            NumberAnimation {
                target: root
                property: "opacity"
                from: 0
                to: 1
                duration: root.moves ? Theme.ms(200) : 0
            }
            NumberAnimation {
                target: root
                property: "scale"
                from: 1.08
                to: 1
                duration: root.moves ? Theme.ms(200) : 0
                easing.type: Easing.OutCubic
            }
        }
        PauseAnimation {
            duration: 1200
        }
        PropertyAction {
            target: root
            property: "opacity"
            value: 0
        }
    }

    Rectangle {
        anchors.fill: parent
        color: "transparent"
        border.color: Theme.accent
        border.width: 3
    }
    Rectangle {
        anchors.fill: parent
        anchors.margins: 3
        color: "transparent"
        border.color: Qt.rgba(1, 1, 1, 0.85)
    }
    Shape {
        anchors.right: parent.right
        width: 28
        height: 28

        ShapePath {
            strokeWidth: -1
            fillColor: Theme.accent
            startX: 0
            startY: 0
            PathLine {
                x: 28
                y: 0
            }
            PathLine {
                x: 28
                y: 28
            }
        }
    }
    Icon {
        x: parent.width - 15
        y: 2
        name: "check"
        size: 13
        strokeWidth: 3
        color: Theme.accentText
    }
}
