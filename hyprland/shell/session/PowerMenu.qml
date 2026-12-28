import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.components

// Lock, sleep, log out, restart, shut down. The last three ask first.
PanelWindow {
    id: win

    readonly property var actions: [
        { name: "Lock", icon: "lock", run: () => SessionState.lock() },
        { name: "Sleep", icon: "moon", run: () => Quickshell.execDetached(["sh", "-c", "\"$0\" --wait && systemctl suspend", Quickshell.shellDir + "/session/lock.sh"]) },
        { name: "Log out", icon: "log-out", ask: "Log out? Open apps will be closed.", run: () => Desktop.dispatch("hl.dsp.exit()") },
        { name: "Restart", icon: "rotate-cw", ask: "Restart the computer? Open apps will be closed.", run: () => Quickshell.execDetached(["systemctl", "reboot"]) },
        { name: "Shut down", icon: "power", ask: "Shut down the computer? Open apps will be closed.", run: () => Quickshell.execDetached(["systemctl", "poweroff"]) }
    ]
    // The action waiting for a yes.
    property var pending: null

    screen: Desktop.screenNamed(Desktop.focusedMonitor?.name)
    visible: SessionState.powerOpen
    color: Theme.overlay
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.namespace: "modern-power"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }

    onVisibleChanged: {
        pending = null;
        if (!visible)
            return;
        entry.restart();
        Qt.callLater(() => buttons.itemAt(0)?.forceActiveFocus());
    }

    function choose(action) {
        if (action.ask) {
            pending = action;
            Qt.callLater(() => no.forceActiveFocus());
            return;
        }
        SessionState.powerOpen = false;
        action.run();
    }

    function back() {
        if (!pending) {
            SessionState.powerOpen = false;
            return;
        }
        const at = actions.indexOf(pending);
        pending = null;
        Qt.callLater(() => buttons.itemAt(at)?.forceActiveFocus());
    }

    function walk(step) {
        const ring = pending ? [no, yes] : actions.map((a, i) => buttons.itemAt(i));
        const at = ring.findIndex(item => item.activeFocus);
        ring[(at + step + ring.length) % ring.length].forceActiveFocus();
    }

    MouseArea {
        anchors.fill: parent
        onClicked: SessionState.powerOpen = false
    }

    Item {
        anchors.centerIn: parent
        width: card.width
        height: card.height
        opacity: shown
        scale: 0.94 + 0.06 * shown
        property real shown: 1

        NumberAnimation on shown {
            id: entry
            from: 0
            to: 1
            duration: Theme.ms(Theme.motion.normal)
            easing.type: Easing.BezierSpline
            easing.bezierCurve: [0.1, 0.9, 0.2, 1, 1, 1]
        }

        Keys.onEscapePressed: win.back()
        Keys.onLeftPressed: win.walk(-1)
        Keys.onRightPressed: win.walk(1)

        Shadow {
            target: card
        }

        Rectangle {
            id: card
            width: tiles.width + 32
            height: column.height + 32
            color: Theme.elevated
            border.color: Theme.border
            radius: Theme.radius.window

            MouseArea {
                anchors.fill: parent
            }

            Column {
                id: column
                x: 16
                y: 16
                spacing: 12

                Label {
                    text: win.pending ? win.pending.name : "Power"
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                }

                Row {
                    id: tiles
                    spacing: Theme.tileGap
                    // Kept in the layout while asking, so the card holds its size.
                    opacity: win.pending ? 0 : 1
                    enabled: !win.pending

                    Repeater {
                        id: buttons
                        model: win.actions

                        Choice {
                            id: tile
                            required property var modelData

                            width: 104
                            height: 96
                            name: modelData.name
                            onClicked: win.choose(modelData)

                            Column {
                                anchors.centerIn: parent
                                spacing: 10

                                Icon {
                                    anchors.horizontalCenter: parent.horizontalCenter
                                    name: tile.modelData.icon
                                    size: 28
                                    strokeWidth: 1.5
                                }

                                Label {
                                    anchors.horizontalCenter: parent.horizontalCenter
                                    text: tile.modelData.name
                                }
                            }
                        }
                    }
                }
            }

            Column {
                anchors.centerIn: parent
                anchors.verticalCenterOffset: 8
                visible: !!win.pending
                spacing: 20

                Label {
                    anchors.horizontalCenter: parent.horizontalCenter
                    text: win.pending?.ask ?? ""
                    font.pixelSize: 14
                }

                Row {
                    anchors.horizontalCenter: parent.horizontalCenter
                    spacing: 8

                    Choice {
                        id: no
                        width: 96
                        height: 32
                        name: "Cancel"
                        onClicked: win.back()

                        Label {
                            anchors.centerIn: parent
                            text: "Cancel"
                        }
                    }

                    Choice {
                        id: yes
                        width: 120
                        height: 32
                        name: win.pending?.name ?? ""
                        chosen: true
                        onClicked: {
                            const action = win.pending;
                            SessionState.powerOpen = false;
                            action.run();
                        }

                        Label {
                            anchors.centerIn: parent
                            text: win.pending?.name ?? ""
                            color: Theme.accentText
                            font.weight: Font.DemiBold
                        }
                    }
                }
            }
        }
    }
}
