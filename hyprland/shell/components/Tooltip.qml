import QtQuick
import Quickshell
import qs.services

// A tooltip under (or above) its target, after a short rest of the pointer.
Item {
    id: root

    required property Item target
    property string text
    property bool shown: false
    property bool above: false

    property bool ready: false

    // No cards while a window is in hand.
    readonly property bool wanted: shown && !Frames.drag

    onWantedChanged: {
        if (wanted) {
            delay.restart();
        } else {
            delay.stop();
            ready = false;
        }
    }

    Timer {
        id: delay
        interval: 350
        onTriggered: root.ready = true
    }

    LazyLoader {
        active: root.ready && root.text !== ""

        PopupWindow {
            visible: true
            color: "transparent"
            implicitWidth: box.width
            implicitHeight: box.height + 6
            anchor.item: root.target
            anchor.rect.x: root.target.width / 2
            anchor.rect.y: root.above ? 0 : root.target.height
            anchor.rect.width: 1
            anchor.rect.height: 1
            anchor.edges: root.above ? Edges.Top : Edges.Bottom
            anchor.gravity: root.above ? Edges.Top : Edges.Bottom
            anchor.adjustment: PopupAdjustment.SlideX

            Rectangle {
                id: box
                y: root.above ? 0 : 6
                width: Math.ceil(label.width) + 18
                height: label.height + 8
                color: Theme.elevated
                border.color: Qt.tint(Theme.border, Theme.alpha(Theme.text, 0.12))
                radius: Theme.radius.control

                Text {
                    id: label
                    anchors.centerIn: parent
                    width: Math.min(implicitWidth, 420)
                    text: root.text
                    color: Theme.text
                    font.family: Theme.font
                    font.pixelSize: 11
                    lineHeightMode: Text.FixedHeight
                    lineHeight: 16
                    elide: Text.ElideRight
                    textFormat: Text.PlainText
                }

                NumberAnimation on opacity {
                    from: 0
                    to: 1
                    duration: Theme.ms(160)
                    easing.type: Easing.OutQuad
                }
            }
        }
    }
}
