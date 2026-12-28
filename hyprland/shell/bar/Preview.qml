import QtQuick
import QtQuick.Effects
import Quickshell
import qs.services
import qs.components

// The card under a taskbar button while the pointer is on it: the window's
// name, its state, its buttons and what a press will do.
PopupWindow {
    id: root

    required property var barWindow

    property var window: null
    property real centre: 0
    readonly property int pad: 24
    // Room over the card only down from the bar's edge: a popup reaching over its
    // own button takes the pointer from it before the mask below applies, and a
    // press without a move would be lost.
    readonly property int above: 43 - Theme.size.bar
    readonly property var live: window ? Desktop.windows.find(w => w.address === window.address) ?? null : null
    readonly property bool hiddenNow: !!live && Desktop.isHidden(live)
    readonly property bool maximized: !!live && live.fullscreen !== 0
    readonly property bool inUse: !!live && live.address === Desktop.activeAddress && !hiddenNow

    function show(window, centre) {
        closing.stop();
        this.window = window;
        this.centre = centre;
        visible = true;
    }

    // Leaving the button, or the card, puts it away after a moment.
    function leave(wait) {
        closing.interval = wait;
        closing.restart();
    }

    function close() {
        closing.stop();
        visible = false;
    }

    onLiveChanged: if (visible && !live) close()

    visible: false
    color: "transparent"
    implicitWidth: 280 + 2 * pad
    implicitHeight: 192 + above + pad
    anchor.window: barWindow
    anchor.rect.x: Math.max(8, Math.min(centre - 140, barWindow.width - 288)) - pad
    anchor.rect.y: Theme.size.bar
    anchor.rect.width: 1
    anchor.rect.height: 1
    anchor.edges: Edges.Top | Edges.Left
    anchor.gravity: Edges.Bottom | Edges.Right
    mask: Region {
        item: card
    }

    Timer {
        id: closing
        onTriggered: root.visible = false
    }

    RectangularShadow {
        anchors.fill: card
        offset.y: 8
        blur: 24
        color: Qt.rgba(0, 0, 0, 0.26)
    }

    Rectangle {
        id: card
        x: root.pad
        y: root.above
        width: 280
        height: 192
        color: Theme.elevated
        border.color: Theme.border
        radius: Theme.radius.panel

        HoverHandler {
            onHoveredChanged: hovered ? closing.stop() : root.leave(200)
        }

        Rectangle {
            id: head
            x: 1
            y: 1
            width: 278
            height: 40
            color: Theme.surfaceAlt

            Rectangle {
                anchors.bottom: parent.bottom
                width: parent.width
                height: 1
                color: Theme.border
            }

            Row {
                x: 12
                height: 39
                spacing: 8

                Label {
                    id: title
                    anchors.verticalCenter: parent.verticalCenter
                    width: Math.min(implicitWidth, 140)
                    text: root.live?.title ?? ""
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                }

                Label {
                    anchors.verticalCenter: parent.verticalCenter
                    text: root.hiddenNow ? "min" : root.maximized ? "ful" : root.live?.floating ? "flo" : "til"
                    color: Theme.textMuted
                }
            }

            Rectangle {
                anchors.right: parent.right
                anchors.rightMargin: 6
                y: 5
                width: 82
                height: 30
                color: Theme.elevated
                border.color: Theme.border
                radius: Theme.radius.control

                Row {
                    x: 3
                    y: 3
                    spacing: 2

                    BarButton {
                        small: true
                        icon: "chevron-down"
                        tip: root.hiddenNow ? "Restore" : root.inUse ? "Minimize" : "Activate"
                        iconSize: 14
                        onClicked: {
                            const address = root.live.address;
                            Desktop.act(root.hiddenNow ? "unhide" : root.inUse ? "hide" : "activate", address);
                            root.close();
                        }
                    }

                    BarButton {
                        small: true
                        icon: root.maximized ? "minimize-2" : "maximize-2"
                        tip: root.maximized ? "Restore / Snap" : "Maximize / Snap"
                        iconSize: 14
                        onClicked: {
                            const address = root.live.address;
                            if (root.hiddenNow)
                                Desktop.act("unhide", address);
                            Desktop.act("maximize", address);
                            root.close();
                        }
                    }

                    BarButton {
                        small: true
                        danger: true
                        icon: "x"
                        tip: "Close"
                        iconSize: 14
                        onClicked: {
                            Desktop.act("close", root.live.address);
                            root.close();
                        }
                    }
                }
            }
        }

        Rectangle {
            x: 1
            y: 41
            width: 278
            height: 150
            color: Theme.background

            Column {
                anchors.centerIn: parent
                spacing: 8

                Icon {
                    name: root.live ? Apps.lookOfWindow(root.live).glyph || "app-window" : ""
                    size: 14
                    color: Theme.textMuted
                }

                Label {
                    text: root.hiddenNow ? "Hidden — click to restore" : "Click to switch to it"
                    color: Theme.textMuted
                }
            }

            Rectangle {
                anchors.fill: parent
                color: "transparent"
                border.width: 2
                border.color: Theme.controlBg
            }

            MouseArea {
                anchors.fill: parent
                cursorShape: Qt.PointingHandCursor
                onClicked: {
                    const address = root.live.address;
                    Desktop.act(root.hiddenNow ? "unhide" : "raise", address);
                    Ui.closeStart();
                    root.close();
                }
                PressFeedback {}
            }
        }

        NumberAnimation on opacity {
            running: root.visible
            from: 0
            to: 1
            duration: Theme.ms(200)
            easing.type: Easing.OutCubic
        }
    }
}
