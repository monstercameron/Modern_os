pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components

// Where you are when inside a snapshot, and the way back: the up button, then
// each layer from the workspace down. Nothing on a workspace itself.
Item {
    id: root

    required property int desktop

    // Read again when a tile is renamed or moves.
    readonly property var layers: {
        Rooms.revision;
        Desktop.windows;
        return Rooms.path(desktop);
    }
    readonly property var above: layers.length ? [{
            to: Rooms.home(desktop),
            name: "Workspace " + Rooms.home(desktop)
        }].concat(layers.slice(0, -1).map(l => ({
                to: l.roomId,
                name: l.name
            }))) : []

    visible: layers.length > 0
    implicitWidth: visible ? row.width + 4 : 0
    implicitHeight: 26

    Row {
        id: row
        spacing: 6

        Rectangle {
            id: up
            width: inner.width + 14
            height: 26
            color: hover.containsMouse ? Theme.accentHover : Theme.accent
            radius: Theme.radius.control

            Row {
                id: inner
                x: 6
                anchors.verticalCenter: parent.verticalCenter
                spacing: 4

                Icon {
                    anchors.verticalCenter: parent.verticalCenter
                    name: "arrow-up"
                    size: 14
                    color: Theme.accentText
                }

                Label {
                    text: "Up"
                    color: Theme.accentText
                    font.weight: Font.DemiBold
                }
            }

            MouseArea {
                id: hover
                function barStop() {
                    Rooms.up();
                }
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: Rooms.up()
                PressFeedback {}
            }

            Tooltip {
                target: up
                shown: hover.containsMouse
                text: root.above.length ? "Up to " + root.above[root.above.length - 1].name + " (Super+Backspace)" : ""
            }
        }

        Row {
            height: 26
            spacing: 2

            Repeater {
                model: root.above

                Row {
                    id: crumb
                    required property var modelData

                    height: 26
                    spacing: 2

                    Rectangle {
                        anchors.verticalCenter: parent.verticalCenter
                        width: place.width + 8
                        height: place.height + 4
                        color: go.containsMouse ? Theme.surfaceAlt : "transparent"
                        radius: Theme.radius.control

                        Label {
                            id: place
                            anchors.centerIn: parent
                            width: Math.min(implicitWidth, 160)
                            text: crumb.modelData.name
                            color: go.containsMouse ? Theme.text : Theme.textMuted
                        }

                        MouseArea {
                            id: go
                            function barStop() {
                                Rooms.up(crumb.modelData.to);
                            }
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: Rooms.up(crumb.modelData.to)
                            PressFeedback {}
                        }
                    }

                    Icon {
                        anchors.verticalCenter: parent.verticalCenter
                        name: "chevron-right"
                        size: 12
                        color: Theme.textMuted
                    }
                }
            }

            Label {
                anchors.verticalCenter: parent.verticalCenter
                leftPadding: 4
                width: Math.min(implicitWidth, 200)
                text: root.layers.length ? root.layers[root.layers.length - 1].name : ""
                font.weight: Font.DemiBold
            }
        }
    }
}
