import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.components

// The small field a layout is named in, for saving and for renaming (the
// prototype's features/layouts/LayoutsHost).
PanelWindow {
    id: win

    readonly property var request: Layouts.asking
    readonly property bool saving: request?.mode === "save"

    screen: Desktop.screenNamed(Desktop.focusedMonitor?.name)
    visible: !!request
    color: Theme.overlay
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.namespace: "modern-layout-dialog"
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
        field.text = request.name;
        field.forceActiveFocus();
        field.selectAll();
        entry.restart();
    }

    // A press outside the card closes it.
    MouseArea {
        anchors.fill: parent
        onClicked: Layouts.asking = null
    }

    Item {
        x: Math.round((parent.width - width) / 2)
        y: Theme.size.bar + 24 + rise.y
        width: card.width
        height: card.height
        opacity: rise.shown

        QtObject {
            id: rise
            property real y: 0
            property real shown: 1
        }

        ParallelAnimation {
            id: entry

            NumberAnimation {
                target: rise
                property: "y"
                from: -8
                to: 0
                duration: Theme.ms(Theme.motion.fast)
                easing.type: Easing.OutCubic
            }
            NumberAnimation {
                target: rise
                property: "shown"
                from: 0
                to: 1
                duration: Theme.ms(Theme.motion.fast)
            }
        }

        Shadow {
            target: card
        }

        Rectangle {
            id: card
            width: Math.min(320, win.width - 32)
            height: form.height + 26
            color: Theme.elevated
            border.color: Theme.border
            radius: Theme.radius.window

            MouseArea {
                anchors.fill: parent
            }

            Column {
                id: form
                x: 13
                y: 13
                width: parent.width - 26
                spacing: 10

                Label {
                    text: win.saving ? "Save layout" : "Rename layout"
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                    height: 20
                    verticalAlignment: Text.AlignVCenter
                }

                LayoutPreview {
                    visible: win.saving
                    width: parent.width
                    height: 112
                    desktop: win.saving ? win.request.desktop : null
                }

                Label {
                    visible: win.saving
                    width: parent.width
                    text: win.saving ? Layouts.describe(win.request.desktop) : ""
                    font.pixelSize: 11
                    color: Theme.textMuted
                    wrapMode: Text.Wrap
                    elide: Text.ElideNone
                }

                Rectangle {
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
                        onAccepted: Layouts.submit(text)
                        Keys.onEscapePressed: Layouts.asking = null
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
                        onClicked: Layouts.asking = null

                        Label {
                            id: cancel
                            anchors.centerIn: parent
                            text: "Cancel"
                            color: parent.parent.hovered ? Theme.text : Theme.textMuted
                        }
                    }

                    Choice {
                        width: submit.implicitWidth + 26
                        height: 30
                        name: submit.text
                        chosen: true
                        opacity: field.text.trim() ? 1 : 0.4
                        onClicked: Layouts.submit(field.text)

                        Label {
                            id: submit
                            anchors.centerIn: parent
                            text: win.saving ? "Save" : "Rename"
                            color: Theme.accentText
                            font.weight: Font.DemiBold
                        }
                    }
                }
            }
        }
    }
}
