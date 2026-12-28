import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import qs.services
import qs.components

// The demo's own short tour. Not part of the shell: demo/update.sh adds it to
// the frozen copy. Shown until it is dismissed.
PanelWindow {
    id: win

    property bool dismissed: false
    // Away from the first desktop it folds to its title, so it covers nothing.
    readonly property bool away: Desktop.workspace !== 1
    property bool unfolded: false
    readonly property bool folded: away && !unfolded
    onAwayChanged: unfolded = false

    readonly property var tour: [
        ["Start screen", "Super+Space", "the grid button, top left"],
        ["Focus view", "Super+2", "click 2 in the bar; click a small window"],
        ["Go inside a snapshot", "Super+Backspace out", "Open on the Workload B tile; Up in the bar"],
        ["Cycle a stack", "Super+Alt+.", "the dots at the right edge of Music"],
        ["Float and tile", "Super+V", "point at a window, click the arrows button at its top"],
        ["Save this layout", "Super+Alt+L", "the bookmark button in the bar"],
        ["Ask the agent", "Super+G", "the robot button, right of the bar"],
        ["Change the theme", "Super+/ lists all keys", "the palette button, right of the bar"]
    ]

    screen: Desktop.screenNamed(Desktop.focusedMonitor?.name)
    visible: !dismissed && !Ui.startOpen
    color: "transparent"
    implicitWidth: 420
    implicitHeight: card.height + (folded ? 44 : 24)
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.namespace: "demo-welcome"
    WlrLayershell.layer: WlrLayer.Top
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
    anchors {
        bottom: true
        left: true
    }
    mask: Region {
        item: card
    }

    function dismiss() {
        dismissed = true;
        file.setText("{\"dismissed\":true}\n");
    }

    FileView {
        id: file
        path: Quickshell.statePath("demo-welcome.json")
        blockLoading: true
        printErrors: false
    }

    Component.onCompleted: {
        try {
            dismissed = JSON.parse(file.text()).dismissed === true;
        } catch (error) {}
    }

    IpcHandler {
        target: "demo"

        function welcome(): void {
            win.dismissed = false;
        }

        function dismiss(): void {
            win.dismiss();
        }

        // The made-up notification feed from its beginning, for preparing.
        function fresh(): void {
            Prefs.set("demoNotifications", false);
            Prefs.set("demoNotifications", true);
        }
    }

    Rectangle {
        id: card
        x: 16
        y: 8
        width: win.folded ? 116 : 396
        height: win.folded ? 34 : column.implicitHeight + 2
        color: Theme.elevated
        border.color: Theme.accent
        radius: Theme.radius.panel

        Choice {
            anchors.fill: parent
            anchors.margins: 1
            visible: win.folded
            name: "Show the tour"
            onClicked: win.unfolded = true

            Label {
                anchors.centerIn: parent
                text: "Demo tour"
                font.weight: Font.DemiBold
            }
        }

        Column {
            id: column
            visible: !win.folded
            x: 1
            y: 1
            width: parent.width - 2

            Rectangle {
                width: parent.width
                height: 40
                color: Theme.surfaceAlt

                Label {
                    x: 14
                    anchors.verticalCenter: parent.verticalCenter
                    text: "Welcome to Modern OS"
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                }

                IconButton {
                    anchors.right: parent.right
                    anchors.rightMargin: 6
                    anchors.verticalCenter: parent.verticalCenter
                    icon: "x"
                    iconSize: 14
                    tip: "Close the tour"
                    onClicked: win.dismiss()
                }
            }

            Label {
                x: 14
                width: parent.width - 28
                topPadding: 10
                bottomPadding: 8
                wrapMode: Text.Wrap
                elide: Text.ElideNone
                text: "Press Ctrl+Alt+G first, so Super reaches this window (again to give it back). Ctrl+Alt+F is full screen. Or just use the mouse."
                font.pixelSize: 12
                color: Theme.textMuted
            }

            Repeater {
                model: win.tour

                Item {
                    id: row
                    required property var modelData
                    width: column.width
                    height: 42

                    Rectangle {
                        width: parent.width
                        height: 1
                        color: Theme.border
                    }

                    Label {
                        x: 14
                        y: 5
                        text: row.modelData[0]
                        font.pixelSize: 13
                    }

                    KeyCap {
                        anchors.right: parent.right
                        anchors.rightMargin: 12
                        y: 4
                        height: 18
                        text: row.modelData[1]
                    }

                    Label {
                        x: 14
                        y: 23
                        width: parent.width - 28
                        text: "Mouse: " + row.modelData[2]
                        font.pixelSize: 11
                        color: Theme.textMuted
                    }
                }
            }

            Item {
                width: parent.width
                height: 48

                Rectangle {
                    width: parent.width
                    height: 1
                    color: Theme.border
                }

                Choice {
                    anchors.right: parent.right
                    anchors.rightMargin: 12
                    anchors.verticalCenter: parent.verticalCenter
                    width: 88
                    height: 28
                    chosen: true
                    name: "Got it"
                    onClicked: win.dismiss()

                    Label {
                        anchors.centerIn: parent
                        text: "Got it"
                        color: Theme.accentText
                    }
                }
            }
        }
    }
}
