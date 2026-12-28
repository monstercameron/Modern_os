import QtQuick
import qs.services
import qs.components

// Tile size, 50% to 200%: step, drag or reset.
Rectangle {
    id: root

    property real value: 1
    readonly property real from: 0.5
    readonly property real to: 2
    readonly property bool hovered: hover.hovered

    signal moved(real value)

    function set(next) {
        moved(Math.max(from, Math.min(to, Math.round(next * 20) / 20)));
    }

    implicitWidth: row.width + 2
    implicitHeight: Theme.size.startControl
    color: Theme.surface
    border.color: Theme.border
    radius: Theme.radius.control

    HoverHandler {
        id: hover
    }

    component Step: Rectangle {
        id: step

        property string icon
        signal used

        width: Theme.size.startControl - 2
        height: width
        color: !enabled ? "transparent" : area.pressed ? Theme.controlActive : area.containsMouse ? Theme.controlHover : "transparent"
        opacity: enabled ? 1 : 0.4

        Icon {
            anchors.centerIn: parent
            name: step.icon
            size: 14
        }

        MouseArea {
            id: area
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: step.used()
            PressFeedback {}
        }
    }

    Row {
        id: row
        x: 1
        y: 1
        height: root.height - 2

        Step {
            icon: "minus"
            enabled: root.value > root.from
            onUsed: root.set(root.value - 0.1)
        }

        // The range input as Chrome draws it: an 8px track, a 15px thumb.
        Item {
            id: slider
            width: 104
            height: row.height

            readonly property real at: (root.value - root.from) / (root.to - root.from)
            readonly property real centre: 4 + 7.5 + at * (96 - 15)

            Rectangle {
                x: 4
                anchors.verticalCenter: parent.verticalCenter
                width: 94
                height: 8
                radius: 4
                color: Theme.mode === "light" ? "#efefef" : "#3b3b3b"
                border.color: Theme.mode === "light" ? "#b2b2b2" : "#858585"

                Rectangle {
                    width: slider.centre - 4
                    height: parent.height
                    radius: 4
                    color: Theme.accent
                }
            }

            Rectangle {
                x: slider.centre - 7.5
                anchors.verticalCenter: parent.verticalCenter
                width: 15
                height: 15
                radius: 7.5
                color: Theme.accent
            }

            MouseArea {
                anchors.fill: parent
                cursorShape: Qt.SizeHorCursor
                function apply(x) {
                    root.set(root.from + (root.to - root.from) * Math.max(0, Math.min(1, (x - 4 - 7.5) / (96 - 15))));
                }
                onPressed: event => apply(event.x)
                onPositionChanged: event => apply(event.x)
            }
        }

        Step {
            icon: "plus"
            enabled: root.value < root.to
            onUsed: root.set(root.value + 0.1)
        }

        Rectangle {
            width: 52
            height: row.height
            color: root.value !== 1 && level.containsMouse ? Theme.controlHover : "transparent"

            Rectangle {
                width: 1
                height: parent.height
                color: Theme.border
            }

            Label {
                anchors.centerIn: parent
                text: Math.round(root.value * 100) + "%"
            }

            MouseArea {
                id: level
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: root.value === 1 ? Qt.ArrowCursor : Qt.PointingHandCursor
                onClicked: root.set(1)
                PressFeedback {}
            }
        }
    }
}
