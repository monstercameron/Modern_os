import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.components

// What this desktop has hidden, latest first, and a way to get any of it back.
PanelWindow {
    id: root

    property int at: 0
    readonly property bool open: Ui.hiddenOpen
    readonly property var windows: Desktop.hidden.filter(w => Desktop.home(w) === Desktop.workspace)

    function close() {
        Ui.hiddenOpen = false;
    }

    function restore(window) {
        if (!window)
            return;
        close();
        Desktop.act("unhide", window.address);
    }

    screen: Desktop.screenNamed(Desktop.focusedMonitor?.name)
    visible: open || scrim.opacity > 0
    WlrLayershell.namespace: "modern-hidden"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }
    color: "transparent"

    onOpenChanged: {
        if (!open)
            return;
        at = 0;
        keys.forceActiveFocus();
    }
    onWindowsChanged: at = Math.max(0, Math.min(at, windows.length - 1))

    Item {
        id: keys
        anchors.fill: parent
        focus: true

        Keys.onPressed: event => {
            const count = root.windows.length;
            event.accepted = true;
            if (event.key === Qt.Key_Escape)
                root.close();
            else if (event.key === Qt.Key_Down && count)
                root.at = (root.at + 1) % count;
            else if (event.key === Qt.Key_Up && count)
                root.at = (root.at + count - 1) % count;
            else if (event.key === Qt.Key_Home)
                root.at = 0;
            else if (event.key === Qt.Key_End)
                root.at = Math.max(0, count - 1);
            else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter)
                root.restore(root.windows[root.at]);
            else if (event.key === Qt.Key_Delete && root.windows[root.at])
                Desktop.act("close", root.windows[root.at].address);
            else
                event.accepted = event.key === Qt.Key_Tab || event.key === Qt.Key_Backtab;
        }

        Rectangle {
            id: scrim
            anchors.fill: parent
            color: Theme.overlay
            opacity: root.open ? 1 : 0

            Behavior on opacity {
                NumberAnimation {
                    duration: Theme.ms(160)
                }
            }

            MouseArea {
                anchors.fill: parent
                onClicked: root.close()
            }
        }

        Rectangle {
            id: card
            anchors.centerIn: parent
            anchors.verticalCenterOffset: root.open ? 0 : 8
            width: Math.min(360, parent.width * 0.92)
            height: column.height + 2
            color: Theme.surface
            border.color: Theme.accent
            radius: Theme.radius.panel
            opacity: scrim.opacity
            scale: root.open ? 1 : 0.97

            Behavior on scale {
                NumberAnimation {
                    duration: Theme.ms(220)
                    easing.type: Easing.OutCubic
                }
            }
            Behavior on anchors.verticalCenterOffset {
                NumberAnimation {
                    duration: Theme.ms(220)
                    easing.type: Easing.OutCubic
                }
            }

            Shadow {
                z: -1
            }

            MouseArea {
                anchors.fill: parent
            }

            Column {
                id: column
                x: 1
                y: 1
                width: parent.width - 2

                Label {
                    width: parent.width
                    height: 36
                    leftPadding: 12
                    verticalAlignment: Text.AlignVCenter
                    text: "Hidden windows"
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                }

                Rectangle {
                    width: parent.width
                    height: 1
                    color: Theme.border
                }

                Label {
                    visible: root.windows.length === 0
                    width: parent.width
                    height: 66
                    horizontalAlignment: Text.AlignHCenter
                    verticalAlignment: Text.AlignVCenter
                    text: "No hidden windows on this workspace."
                    color: Theme.textMuted
                }

                ListView {
                    visible: root.windows.length > 0
                    width: parent.width
                    height: Math.min(contentHeight + 8, root.height / 2)
                    topMargin: 4
                    bottomMargin: 4
                    clip: true
                    model: root.windows
                    currentIndex: root.at
                    boundsBehavior: Flickable.StopAtBounds

                    delegate: Item {
                        id: line

                        required property var modelData
                        required property int index
                        readonly property var look: Apps.lookOfWindow(modelData)

                        width: ListView.view.width
                        height: 36

                        Rectangle {
                            x: 4
                            width: parent.width - 8
                            height: parent.height
                            radius: Theme.radius.control
                            color: line.index === root.at ? Theme.accentSoft : "transparent"
                        }

                        Rectangle {
                            id: mark
                            x: 12
                            anchors.verticalCenter: parent.verticalCenter
                            width: 24
                            height: 24
                            radius: Theme.radius.control
                            color: Theme.tileColor(line.look.color)

                            Icon {
                                anchors.centerIn: parent
                                visible: !!line.look.glyph
                                name: line.look.glyph
                                size: 14
                                color: "white"
                            }
                            Image {
                                anchors.centerIn: parent
                                visible: !line.look.glyph
                                width: 16
                                height: 16
                                sourceSize: Qt.size(32, 32)
                                source: line.look.glyph ? "" : Apps.iconPath(line.look.entry)
                            }
                        }

                        Label {
                            anchors.left: mark.right
                            anchors.leftMargin: 10
                            anchors.right: parent.right
                            anchors.rightMargin: 12
                            anchors.verticalCenter: parent.verticalCenter
                            text: line.modelData.title || line.look.name
                        }

                        MouseArea {
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onPositionChanged: root.at = line.index
                            onClicked: root.restore(line.modelData)
                            PressFeedback {}
                        }
                    }
                }

                Rectangle {
                    width: parent.width
                    height: 1
                    color: Theme.border
                }

                Label {
                    width: parent.width
                    height: 27
                    leftPadding: 12
                    verticalAlignment: Text.AlignVCenter
                    text: root.windows.length ? "↑↓ choose · Enter restore · Del close · Esc dismiss" : "Esc dismiss"
                    font.pixelSize: 10
                    color: Theme.textMuted
                }
            }
        }
    }
}
