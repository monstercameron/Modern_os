pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.components

// The two questions snapshot tiles ask: which one to add here, and what to call
// one (the prototype's SnapshotsHost).
PanelWindow {
    id: win

    readonly property var request: Ui.snapshotAsk
    readonly property bool adding: request?.kind === "add"

    screen: Desktop.screenNamed(Desktop.focusedMonitor?.name)
    visible: !!request
    color: Theme.overlay
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.namespace: "modern-snapshot-dialog"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }

    onRequestChanged: {
        if (!request)
            return;
        if (adding) {
            keys.forceActiveFocus();
        } else {
            field.text = Rooms.entryOf(request.roomId)?.name ?? "";
            field.forceActiveFocus();
            field.selectAll();
        }
    }

    function close() {
        Ui.snapshotAsk = null;
    }

    function add(layoutId) {
        close();
        Rooms.add(layoutId);
    }

    MouseArea {
        anchors.fill: parent
        onClicked: win.close()
    }

    FocusScope {
        id: keys
        x: Math.round((parent.width - width) / 2)
        y: Theme.size.bar + 24
        width: card.width
        height: card.height
        Keys.onEscapePressed: win.close()

        Shadow {
            target: card
        }

        Rectangle {
            id: card
            width: Math.min(352, win.width - 32)
            height: Math.min(form.height + 26, win.height - 96)
            color: Theme.elevated
            border.color: Theme.border
            radius: Theme.radius.window
            clip: true

            MouseArea {
                anchors.fill: parent
            }

            Flickable {
                // Wider than the column by the focus ring, which the clip
                // would otherwise cut off.
                x: 9
                y: 13
                width: parent.width - 18
                height: parent.height - 26
                contentHeight: form.height
                boundsBehavior: Flickable.StopAtBounds
                clip: true

                Column {
                    id: form
                    x: 4
                    width: parent.width - 8
                    spacing: 10

                    Label {
                        width: parent.width
                        text: win.adding ? "Add a snapshot to " + Rooms.placeName(Desktop.workspace) : "Rename snapshot"
                        font.pixelSize: 13
                        font.weight: Font.DemiBold
                        height: 20
                        verticalAlignment: Text.AlignVCenter
                    }

                    Repeater {
                        model: win.adding ? Layouts.saved.concat([null]) : []

                        Choice {
                            id: choice
                            required property var modelData

                            readonly property string why: Rooms.refusal(modelData, Desktop.workspace)
                            readonly property color tone: hovered && !why ? Theme.text : Theme.textMuted

                            width: form.width
                            height: 64
                            activeFocusOnTab: !why
                            fill: "transparent"
                            border.color: "transparent"
                            opacity: why ? 0.5 : 1
                            name: "Add " + (modelData?.name ?? "Empty snapshot")
                            onClicked: if (!why) win.add(modelData?.id ?? "")

                            LayoutPreview {
                                x: 8
                                y: 8
                                width: 80
                                height: 48
                                visible: !!choice.modelData
                                desktop: choice.modelData?.desktop ?? null
                            }

                            Icon {
                                x: 37
                                y: 21
                                visible: !choice.modelData
                                name: "plus"
                                size: 22
                                color: choice.tone
                            }

                            Column {
                                x: 100
                                width: parent.width - 108
                                anchors.verticalCenter: parent.verticalCenter

                                Label {
                                    width: parent.width
                                    text: choice.modelData?.name ?? "Empty snapshot"
                                    color: choice.tone
                                    height: 20
                                    verticalAlignment: Text.AlignVCenter
                                    font.pixelSize: 13
                                    font.weight: Font.DemiBold
                                }

                                Label {
                                    width: parent.width
                                    text: choice.why || (choice.modelData ? Layouts.describe(choice.modelData.desktop) : "A blank desktop to fill")
                                    font.pixelSize: 11
                                    color: Theme.textMuted
                                    lineHeight: 16
                                    lineHeightMode: Text.FixedHeight
                                    wrapMode: Text.Wrap
                                    maximumLineCount: 2
                                }
                            }
                        }
                    }

                    Rectangle {
                        visible: !win.adding
                        width: parent.width
                        height: 34
                        color: Theme.background
                        border.color: Theme.border
                        radius: Theme.radius.control

                        // The keyboard's ring, round the field.
                        Rectangle {
                            anchors.fill: parent
                            anchors.margins: -3
                            visible: field.activeFocus
                            color: "transparent"
                            border.color: Theme.focusRing
                            border.width: 2
                            radius: parent.radius > 0 ? parent.radius + 3 : 0
                        }

                        TextInput {
                            id: field
                            x: 9
                            width: parent.width - 18
                            anchors.verticalCenter: parent.verticalCenter
                            color: Theme.text
                            selectionColor: "#0041ab"
                            selectedTextColor: "white"
                            font.family: Theme.font
                            font.pixelSize: 13
                            maximumLength: Layouts.maxName
                            clip: true
                            onAccepted: rename.clicked()
                        }
                    }

                    Row {
                        anchors.right: parent.right
                        spacing: 8

                        Choice {
                            width: cancel.implicitWidth + 26
                            height: 30
                            name: "Cancel"
                            fill: "transparent"
                            border.color: "transparent"
                            onClicked: win.close()

                            Label {
                                id: cancel
                                anchors.centerIn: parent
                                text: "Cancel"
                                color: parent.parent.hovered ? Theme.text : Theme.textMuted
                            }
                        }

                        Choice {
                            id: rename
                            visible: !win.adding
                            width: renameLabel.implicitWidth + 26
                            height: 30
                            name: "Rename"
                            chosen: true
                            onClicked: {
                                Rooms.rename(win.request.roomId, field.text);
                                win.close();
                            }

                            Label {
                                id: renameLabel
                                anchors.centerIn: parent
                                text: "Rename"
                                color: Theme.accentText
                                font.weight: Font.DemiBold
                            }
                        }
                    }
                }
            }
        }
    }
}
