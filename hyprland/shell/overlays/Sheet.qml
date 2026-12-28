import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.components

// A dimmed screen with a card in the middle that has the keyboard: the frame of
// the key list and of the hidden-window picker.
PanelWindow {
    id: root

    property bool open: false
    // Shown only while a key is held: to be read, so it takes no input.
    property bool passive: false
    property string title
    property string hint: "Esc to close"
    property string footer
    property int cardWidth: 880
    // The height the content would like; the card is as tall, up to 80% of the screen.
    property int contentHeight: 0
    default property alias content: body.data

    signal dismissed
    // Keys other than Escape; set event.accepted to keep them.
    signal keyed(var event)

    screen: Desktop.screenNamed(Desktop.focusedMonitor?.name)
    visible: open || fade.running
    WlrLayershell.namespace: "modern-sheet"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: open && !passive ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    mask: passive ? nothing : null
    exclusionMode: ExclusionMode.Ignore
    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }
    color: "transparent"

    onOpenChanged: if (open) keys.forceActiveFocus()

    Region {
        id: nothing
    }

    Item {
        id: keys
        anchors.fill: parent
        focus: true
        opacity: root.open ? 1 : 0

        Behavior on opacity {
            NumberAnimation {
                id: fade
                duration: Theme.ms(Theme.motion.fast)
            }
        }

        Keys.onPressed: event => {
            if (event.key === Qt.Key_Escape) {
                root.dismissed();
                event.accepted = true;
            } else {
                root.keyed(event);
            }
        }

        Rectangle {
            anchors.fill: parent
            color: Theme.overlay

            MouseArea {
                anchors.fill: parent
                onClicked: root.dismissed()
            }
        }

        Rectangle {
            id: card
            anchors.centerIn: parent
            width: Math.min(root.cardWidth, parent.width - 2 * Theme.space.xl)
            height: Math.min(head.height + root.contentHeight + foot.height, parent.height * 0.8)
            color: Theme.elevated
            border.color: Theme.accent
            radius: Theme.radius.panel
            scale: 0.97 + 0.03 * rise.value
            transform: Translate {
                y: 8 * (1 - rise.value)
            }

            Spring {
                id: rise
                to: root.open ? 1 : 0
                stiffness: 400
                damping: 30
                mass: 0.8
            }

            MouseArea {
                anchors.fill: parent
            }

            Rectangle {
                id: head
                x: 1
                y: 1
                width: parent.width - 2
                height: root.passive ? 40 : 44
                color: Theme.surfaceAlt

                Label {
                    id: name
                    x: Theme.space.lg
                    anchors.verticalCenter: parent.verticalCenter
                    text: root.title
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                }

                Label {
                    anchors.left: name.right
                    anchors.leftMargin: Theme.space.md
                    anchors.verticalCenter: parent.verticalCenter
                    text: root.hint
                    color: Theme.textMuted
                    font.pixelSize: 11
                }

                IconButton {
                    visible: !root.passive
                    anchors.right: parent.right
                    anchors.rightMargin: Theme.space.sm
                    anchors.verticalCenter: parent.verticalCenter
                    icon: "x"
                    iconSize: 14
                    tip: "Close"
                    onClicked: root.dismissed()
                }

                Rectangle {
                    anchors.bottom: parent.bottom
                    width: parent.width
                    height: 1
                    color: Theme.border
                }
            }

            Item {
                id: body
                x: 1
                anchors.top: head.bottom
                anchors.bottom: foot.top
                width: parent.width - 2
                clip: true
            }

            Item {
                id: foot
                anchors.bottom: parent.bottom
                width: parent.width
                height: root.footer ? note.implicitHeight + Theme.space.lg + 1 : 1

                Rectangle {
                    visible: root.footer !== ""
                    x: 1
                    width: parent.width - 2
                    height: 1
                    color: Theme.border
                }

                Label {
                    id: note
                    visible: root.footer !== ""
                    x: Theme.space.lg
                    anchors.verticalCenter: parent.verticalCenter
                    width: parent.width - 2 * Theme.space.lg
                    text: root.footer
                    color: Theme.textMuted
                    font.pixelSize: 11
                    wrapMode: Text.Wrap
                    elide: Text.ElideNone
                }
            }
        }
    }
}
