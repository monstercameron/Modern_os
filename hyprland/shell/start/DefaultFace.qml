import QtQuick
import qs.services
import qs.components

// The prototype's fallback face: the icon, the name under it and, where there
// is something real to report, its value.
Column {
    id: root

    required property var tile
    required property var live
    property bool hovered: false
    // { value, unit, headline }, or null.
    property var feed: null
    // Unread for the faces that count by their title, and the newest of them.
    property int count: 0
    property string latest

    Item {
        width: 28
        height: 28
        opacity: 0.9

        Icon {
            visible: root.tile.glyph !== ""
            name: root.tile.glyph
            size: 28
            color: Theme.tileText
        }

        Image {
            visible: root.tile.glyph === ""
            anchors.fill: parent
            sourceSize: Qt.size(56, 56)
            source: root.tile.glyph === "" ? Apps.iconPath(root.tile.entry) : ""
        }
    }

    // The words shift a little under the pointer.
    Item {
        id: words
        width: root.width
        height: lines.height
        scale: 1 + nudge.value * 0.02
        transform: Translate {
            x: nudge.value * 6
        }

        Spring {
            id: nudge
            to: root.hovered ? 1 : 0
            mass: 0.8
        }

        Column {
            id: lines
            width: parent.width

            Row {
                width: parent.width
                spacing: 8

                Label {
                    width: Math.min(implicitWidth, parent.width - (chip.visible ? chip.width + 8 : 0))
                    height: 24
                    bottomPadding: 2 // sits where the browser's line box puts it
                    text: root.tile.name
                    color: Theme.tileText
                    font.pixelSize: 16
                    font.weight: Font.DemiBold
                    verticalAlignment: Text.AlignVCenter
                }

                CountChip {
                    id: chip
                    anchors.verticalCenter: parent.verticalCenter
                    count: root.count
                    pulses: true
                }
            }

            Label {
                visible: root.latest !== ""
                width: parent.width
                height: visible ? 18 : 0
                text: root.latest
                color: Theme.alpha(Theme.tileText, 0.9)
                font.pixelSize: 12
                verticalAlignment: Text.AlignVCenter
            }

            Row {
                visible: !!root.feed
                width: parent.width
                height: visible ? 20 : 0
                spacing: 4

                Label {
                    id: value
                    height: 20
                    text: root.feed?.value ?? ""
                    color: Theme.tileText
                    font.pixelSize: 20
                    font.weight: Font.Bold
                    elide: Text.ElideNone
                    verticalAlignment: Text.AlignVCenter
                }

                Label {
                    visible: !!root.feed?.unit
                    anchors.baseline: value.baseline
                    text: root.feed?.unit ?? ""
                    color: Theme.alpha(Theme.tileText, 0.7)
                    font.pixelSize: 11
                }

                Label {
                    visible: root.live.tier > 1
                    width: Math.min(implicitWidth, Math.max(0, parent.width - x))
                    leftPadding: 4
                    anchors.baseline: value.baseline
                    text: root.feed?.headline ?? ""
                    color: Theme.alpha(Theme.tileText, 0.6)
                    font.pixelSize: 10
                }
            }
        }
    }
}
