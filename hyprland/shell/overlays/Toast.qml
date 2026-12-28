import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.components

// The pop-up for a new notification. It never takes the keyboard, and stays
// while the pointer is on it.
PanelWindow {
    id: win

    // What is on the card, kept while it slides out.
    property var shown: null

    screen: Desktop.screenNamed(Desktop.focusedMonitor?.name)
    visible: !!Notifications.toast || slide.value > 0.002
    color: "transparent"
    implicitWidth: 352
    implicitHeight: card.height + 72
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.namespace: "modern-toast"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
    mask: Region {
        item: Notifications.toast ? card : null
    }
    anchors {
        bottom: true
        right: true
    }

    Connections {
        target: Notifications

        function onToastChanged() {
            if (Notifications.toast)
                win.shown = Notifications.toast;
        }
    }

    Spring {
        id: slide
        to: Notifications.toast ? 1 : 0
        stiffness: 400
        damping: 30
        mass: 0.8
    }

    Item {
        x: 20 + (1 - slide.value) * 352
        y: 36
        width: Math.min(320, win.width - 24)
        height: card.height
        opacity: Math.max(0, Math.min(1, slide.value))

        Shadow {
            target: card
        }

        Rectangle {
            id: card
            width: parent.width
            // The prototype's card: its 1px border is outside the 12px padding.
            height: words.height + 26
            color: Theme.elevated
            border.color: Theme.border

            HoverHandler {
                onHoveredChanged: Notifications.held = hovered
            }

            Rectangle {
                width: 3
                height: parent.height
                color: Theme.accent
            }

            MouseArea {
                anchors.fill: parent
                cursorShape: Qt.PointingHandCursor
                onClicked: Notifications.open(win.shown)
                PressFeedback {}
            }

            Icon {
                id: glyph
                x: 15
                y: 15
                visible: !!win.shown?.glyph || !win.shown?.icon
                name: win.shown?.glyph || "info"
                size: 18
                color: Theme.accent
            }

            Image {
                x: 15
                y: 15
                visible: !glyph.visible
                width: 18
                height: 18
                sourceSize: Qt.size(36, 36)
                source: visible ? win.shown.icon : ""
            }

            Column {
                id: words
                x: 45
                y: 13
                width: parent.width - x - 12 - 28

                Label {
                    width: parent.width
                    height: 15
                    verticalAlignment: Text.AlignVCenter
                    text: win.shown?.app ?? ""
                    font.pixelSize: 10
                    font.weight: Font.DemiBold
                    font.capitalization: Font.AllUppercase
                    font.letterSpacing: 0.3
                    color: Theme.textMuted
                }

                Label {
                    width: parent.width
                    height: 19.5
                    verticalAlignment: Text.AlignVCenter
                    text: win.shown?.title ?? ""
                    font.pixelSize: 13
                    font.weight: Font.Medium
                }

                Label {
                    width: parent.width
                    visible: text !== ""
                    text: win.shown?.message ? Prefs.showPreviews ? win.shown.message : "Preview hidden" : ""
                    wrapMode: Text.WrapAtWordBoundaryOrAnywhere
                    maximumLineCount: 2
                    lineHeight: 16.5
                    lineHeightMode: Text.FixedHeight
                    // CSS centres a line in its box; Qt sets it at the top.
                    transform: Translate {
                        y: 1.5
                    }
                    color: Theme.textMuted
                }
            }

            Item {
                anchors.right: parent.right
                anchors.rightMargin: 1
                y: 1
                width: 28
                height: 28

                Icon {
                    anchors.centerIn: parent
                    name: "x"
                    size: 12
                    color: Theme.textMuted
                }

                MouseArea {
                    anchors.fill: parent
                    cursorShape: Qt.PointingHandCursor
                    onClicked: Notifications.toast = null
                    PressFeedback {}
                }
            }
        }
    }
}
