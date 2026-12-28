import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import qs.services
import qs.components

// The prototype's About box (components/AboutDialog.jsx), filled from the real
// app: its name and icon, what its launcher entry says it is, and the version
// of the package it came from.
PanelWindow {
    id: win

    readonly property var window: Desktop.windows.find(w => w.address === Ui.about) ?? null
    readonly property bool open: !!window
    // Kept while the card fades out.
    property var look: null
    property string description
    property string version

    screen: Desktop.screenNamed(Desktop.focusedMonitor?.name)
    visible: open || fade.running
    color: "transparent"
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.namespace: "modern-about"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }

    onOpenChanged: {
        if (!open)
            return;
        look = Apps.lookOfWindow(window);
        const entry = look.entry;
        description = entry?.comment || entry?.genericName || "A Modern OS application";
        // The shell's own windows carry the prototype's number.
        version = entry ? "" : "1.0.0";
        if (entry?.command?.length) {
            ask.command = ["sh", "-c", 'p=$(command -v "$1") && o=$(pacman -Qqo "$p" 2>/dev/null) && pacman -Q "$o"', "sh", entry.command[0]];
            ask.running = true;
        }
        keys.forceActiveFocus();
        rise.velocity = 0;
        rise.value = 0;
        rise.running = true;
    }

    Process {
        id: ask
        stdout: StdioCollector {
            // "name epoch:1.2.3-4" is version 1.2.3.
            onStreamFinished: win.version = (text.trim().split(" ")[1] ?? "").replace(/^\d+:/, "").replace(/-[^-]*$/, "")
        }
    }

    Item {
        id: keys
        anchors.fill: parent
        focus: true
        opacity: win.open ? 1 : 0

        Behavior on opacity {
            NumberAnimation {
                id: fade
                duration: Theme.ms(300)
                easing.type: Easing.InOutQuad
            }
        }

        Keys.onEscapePressed: Ui.about = ""
        Keys.onReturnPressed: Ui.about = ""

        Rectangle {
            anchors.fill: parent
            color: Theme.overlay

            MouseArea {
                anchors.fill: parent
                onClicked: Ui.about = ""
            }
        }

        Item {
            anchors.centerIn: parent
            width: 384
            height: card.height
            scale: 0.9 + 0.1 * rise.value

            Spring {
                id: rise
                to: 1
                stiffness: 550
                damping: 30
            }

            Shadow {
                target: card
            }

            Rectangle {
                id: card
                width: 384
                height: column.implicitHeight + 2
                color: Theme.elevated
                border.color: Theme.chromeBorder
                radius: Theme.radius.panel

                MouseArea {
                    anchors.fill: parent
                }

                Column {
                    id: column
                    x: 1
                    y: 1
                    width: 382

                    Rectangle {
                        width: parent.width
                        height: 40
                        color: Theme.surfaceAlt

                        Label {
                            x: 12
                            width: parent.width - 58
                            height: 39
                            verticalAlignment: Text.AlignVCenter
                            text: "About " + (win.look?.name ?? "")
                            font.pixelSize: 13
                            font.weight: Font.DemiBold
                        }

                        IconButton {
                            anchors.right: parent.right
                            anchors.rightMargin: 6
                            y: (39 - height) / 2
                            icon: "x"
                            iconSize: 16
                            danger: true
                            tip: "Close"
                            onClicked: Ui.about = ""
                        }

                        Rectangle {
                            anchors.bottom: parent.bottom
                            width: parent.width
                            height: 1
                            color: Theme.chromeBorder
                        }
                    }

                    Column {
                        width: parent.width
                        padding: 24

                        readonly property real inner: width - 48

                        Item {
                            width: parent.inner
                            height: 72

                            Icon {
                                anchors.horizontalCenter: parent.horizontalCenter
                                name: win.look?.glyph || "app-window"
                                size: 56
                                color: Theme.text
                            }
                        }

                        Label {
                            width: parent.inner
                            horizontalAlignment: Text.AlignHCenter
                            text: win.look?.name ?? ""
                            font.pixelSize: 30
                            font.weight: Font.Bold
                            lineHeightMode: Text.FixedHeight
                            lineHeight: 36
                            wrapMode: Text.Wrap
                            elide: Text.ElideNone
                            bottomPadding: 8
                        }

                        Label {
                            width: parent.inner
                            horizontalAlignment: Text.AlignHCenter
                            text: win.description
                            color: Theme.textMuted
                            font.pixelSize: 18
                            lineHeightMode: Text.FixedHeight
                            lineHeight: 28
                            wrapMode: Text.Wrap
                            elide: Text.ElideNone
                            bottomPadding: 16
                        }

                        Label {
                            width: parent.inner
                            height: 20
                            horizontalAlignment: Text.AlignHCenter
                            verticalAlignment: Text.AlignVCenter
                            text: win.version ? "Version " + win.version : ""
                            color: Theme.textMuted
                            font.pixelSize: 14
                        }
                    }

                    Rectangle {
                        width: parent.width
                        height: 1
                        color: Theme.border
                    }

                    Item {
                        width: parent.width
                        height: 70 // 16, the 38px button, 16

                        Choice {
                            anchors.right: parent.right
                            anchors.rightMargin: 16
                            y: 16
                            width: close.implicitWidth + 34
                            height: 38
                            chosen: true
                            name: "Close"
                            onClicked: Ui.about = ""

                            Label {
                                id: close
                                anchors.centerIn: parent
                                text: "Close"
                                font.pixelSize: 14
                                color: Theme.accentText
                            }
                        }
                    }
                }
            }
        }
    }
}
