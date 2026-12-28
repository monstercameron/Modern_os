import QtQuick
import QtQuick.Effects
import qs.services
import qs.components

// The "?" button and its list of hints.
Item {
    id: root

    property bool open: false
    readonly property bool hovered: mouse.containsMouse

    implicitWidth: Theme.size.startControl
    implicitHeight: Theme.size.startControl

    // A string is something done with the pointer, a list is a chord.
    readonly property var help: [
        {
            keys: [["Arrows"]],
            does: "Move between tiles"
        },
        {
            keys: [["Enter"], "click"],
            does: "Open"
        },
        {
            keys: [["Ctrl", "Enter"], ["Ctrl", "click"]],
            does: "Open and keep Start up"
        },
        {
            keys: [["Shift", "Enter"], "hold a tile"],
            does: "Place it on the desktop"
        },
        {
            keys: [["PageUp"], ["PageDown"]],
            does: "Pan the board"
        }
    ]

    // [{ cap: bool, text }] for one hint's keys.
    function parts(keys) {
        const out = [];
        keys.forEach((chord, i) => {
            if (i > 0)
                out.push({
                    cap: false,
                    text: " or "
                });
            if (typeof chord === "string") {
                out.push({
                    cap: false,
                    text: chord
                });
                return;
            }
            chord.forEach((key, j) => {
                if (j > 0)
                    out.push({
                        cap: false,
                        text: "+"
                    });
                out.push({
                    cap: key !== "click",
                    text: key
                });
            });
        });
        return out;
    }

    Rectangle {
        anchors.fill: parent
        radius: width / 2
        color: root.open || mouse.pressed ? Theme.controlActive : mouse.containsMouse ? Theme.controlHover : "transparent"
        border.color: Theme.text
        border.width: 2

        Label {
            anchors.centerIn: parent
            text: "?"
            font.pixelSize: 15
            font.weight: Font.DemiBold
        }
    }

    MouseArea {
        id: mouse
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: root.open = !root.open
        PressFeedback {}
    }

    Item {
        visible: root.open
        anchors.right: parent.right
        y: root.height + 8
        width: list.width + 30
        height: list.height + 26
        z: 30

        RectangularShadow {
            anchors.fill: sheet
            offset.y: 10
            blur: 25
            spread: -5
            color: Qt.rgba(0, 0, 0, 0.3)
        }

        Rectangle {
            id: sheet
            anchors.fill: parent
            color: Theme.elevated
            border.color: Theme.chromeBorder
            radius: Theme.radius.control

            MouseArea {
                anchors.fill: parent
            }
        }

        Grid {
            id: list
            x: 15
            y: 13
            columns: 2
            columnSpacing: 16
            rowSpacing: 6

            Repeater {
                model: root.help.length * 2

                Item {
                    required property int index

                    readonly property var row: root.help[Math.floor(index / 2)]
                    readonly property bool keys: index % 2 === 0

                    width: keys ? chord.width : does.implicitWidth
                    height: 27

                    Row {
                        id: chord
                        visible: parent.keys
                        height: parent.height

                        Repeater {
                            model: parent.visible ? root.parts(parent.parent.row.keys) : []

                            Item {
                                required property var modelData

                                width: modelData.cap ? word.implicitWidth + 14 : word.implicitWidth
                                height: 27

                                Rectangle {
                                    visible: modelData.cap
                                    anchors.fill: parent
                                    color: Theme.controlBg
                                    border.color: Theme.controlBorder
                                    radius: Theme.radius.control

                                    Rectangle {
                                        anchors.bottom: parent.bottom
                                        width: parent.width
                                        height: 2
                                        color: Theme.controlBorder
                                    }
                                }

                                Label {
                                    id: word
                                    anchors.centerIn: parent
                                    anchors.verticalCenterOffset: modelData.cap ? -1 : 0
                                    text: modelData.text
                                    elide: Text.ElideNone
                                }
                            }
                        }
                    }

                    Label {
                        id: does
                        visible: !parent.keys
                        anchors.verticalCenter: parent.verticalCenter
                        text: parent.row.does
                        color: Theme.textMuted
                        elide: Text.ElideNone
                    }
                }
            }
        }
    }
}
