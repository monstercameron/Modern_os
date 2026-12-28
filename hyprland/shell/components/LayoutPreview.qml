import QtQuick
import qs.services

// A small picture of a saved layout: the screen it was saved on, each window a
// block in its app's colour.
Item {
    id: root

    required property var desktop
    readonly property real aspect: desktop?.screen ? desktop.screen.w / desktop.screen.h : 16 / 9

    Rectangle {
        id: screen
        anchors.centerIn: parent
        width: Math.floor(Math.min(root.width, root.height * root.aspect))
        height: Math.floor(Math.min(root.height, root.width / root.aspect))
        color: Qt.rgba(0, 0, 0, 0.35)

        Repeater {
            model: root.desktop ? Layouts.shapes(root.desktop) : []

            Rectangle {
                id: block
                required property var modelData

                x: Math.round(modelData.x * screen.width)
                y: Math.round(modelData.y * screen.height)
                width: Math.round(modelData.w * screen.width)
                height: Math.round(modelData.h * screen.height)
                clip: true
                color: Theme.tileColor(modelData.look.color)

                // Over the fill, as CSS draws a translucent border.
                Rectangle {
                    anchors.fill: parent
                    color: "transparent"
                    border.color: block.modelData.floating ? "white" : Qt.rgba(1, 1, 1, 0.45)
                }

                // A second edge behind it says there is more than one here.
                Rectangle {
                    visible: block.modelData.count > 1
                    x: 1
                    y: 1
                    width: parent.width - 2
                    height: 2
                    color: Qt.rgba(1, 1, 1, 0.45)
                }
                Rectangle {
                    visible: block.modelData.count > 1
                    x: 1
                    y: 1
                    width: 2
                    height: parent.height - 2
                    color: Qt.rgba(1, 1, 1, 0.45)
                }

                Icon {
                    anchors.centerIn: parent
                    name: block.modelData.look.glyph || "app-window"
                    size: 10
                    color: Theme.tileText
                }
            }
        }
    }
}
