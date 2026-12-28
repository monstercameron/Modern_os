pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import qs.services
import qs.components

// The desktop agent as an app (the prototype's AgentApp): a window like any
// other, so it tiles beside the work it is talking about.
FloatingWindow {
    id: win

    title: "Agent"
    implicitWidth: 560
    implicitHeight: 480
    color: Theme.surface
    onClosed: Agent.windowOpen = false
    Component.onCompleted: input.forceActiveFocus()

    readonly property var window: Desktop.windows.find(w => w.class === "org.quickshell" && w.title === "Agent") ?? null
    readonly property bool floating: window?.floating ?? false

    function submit(text) {
        if (!text.trim())
            return;
        input.text = "";
        input.forceActiveFocus();
        Agent.ask(text);
    }

    ChromeStop {}

    Rectangle {
        id: header
        width: parent.width
        height: 40
        color: Theme.surfaceAlt

        Rectangle {
            anchors.bottom: parent.bottom
            width: parent.width
            height: 1
            color: Theme.chromeBorder
        }

        // Floating, the header is the title bar: it maximises and has the
        // window's menu, and shows the app's icon.
        MouseArea {
            anchors.fill: parent
            enabled: win.floating
            acceptedButtons: Qt.LeftButton | Qt.RightButton
            onDoubleClicked: event => {
                if (event.button === Qt.LeftButton)
                    Desktop.act("maximize", win.window.address);
            }
            onClicked: event => {
                if (event.button === Qt.RightButton)
                    Frames.menu(win.window.address, win.window.at[0] + event.x, win.window.at[1] + event.y);
            }
        }

        Rectangle {
            visible: win.floating
            x: 8
            y: 9
            width: 24
            height: 24
            radius: Theme.radius.control
            color: "#1d293d"

            Icon {
                anchors.centerIn: parent
                name: "sparkles"
                size: 14
                color: Theme.tileText
            }
        }

        Column {
            x: win.floating ? 40 : 12
            anchors.verticalCenter: parent.verticalCenter

            Label {
                text: "Agent"
                font.pixelSize: 13
                font.weight: Font.DemiBold
            }
            Label {
                text: Desktop.windows.length + " windows · workspace " + Rooms.home(Desktop.workspace)
                font.pixelSize: 11
                color: Theme.textMuted
            }
        }

        Choice {
            anchors.right: parent.right
            anchors.rightMargin: 8
            anchors.verticalCenter: parent.verticalCenter
            width: clear.width + 20
            height: 27
            enabled: Agent.transcript.length > 0
            opacity: enabled ? 1 : 0.4
            name: "Clear"
            onClicked: {
                Agent.transcript = [];
                input.forceActiveFocus();
            }

            Row {
                id: clear
                anchors.centerIn: parent
                spacing: 6

                Icon {
                    anchors.verticalCenter: parent.verticalCenter
                    name: "trash-2"
                    size: 12
                }
                Label {
                    anchors.verticalCenter: parent.verticalCenter
                    text: "Clear"
                }
            }
        }
    }

    Column {
        visible: Agent.transcript.length === 0
        // Centred between the header and the input, as the demo's log is.
        anchors.horizontalCenter: parent.horizontalCenter
        y: header.height + (form.y - header.height - height) / 2
        width: Math.min(384, parent.width - 24)
        spacing: 0

        Icon {
            anchors.horizontalCenter: parent.horizontalCenter
            name: "sparkles"
            size: 22
            color: Theme.accent
        }
        Item {
            width: 1
            height: 8
        }
        Label {
            anchors.horizontalCenter: parent.horizontalCenter
            height: 19.5
            verticalAlignment: Text.AlignVCenter
            text: "Desktop agent"
            font.pixelSize: 13
            font.weight: Font.Medium
        }
        Item {
            width: 1
            height: 4
        }
        Label {
            width: parent.width
            height: lineCount * 18
            topPadding: 2
            horizontalAlignment: Text.AlignHCenter
            wrapMode: Text.Wrap
            elide: Text.ElideNone
            lineHeightMode: Text.FixedHeight
            lineHeight: 18
            color: Theme.textMuted
            text: "I read the running desktop — windows, workspaces, the theme and the keymap — and I can act on it. Nothing here is invented; every answer comes from live state."
        }
        Item {
            width: 1
            height: 16
        }
        // In a row, centred; wrapped only where the window is narrow.
        Flow {
            id: ideas
            readonly property real natural: {
                let sum = -spacing;
                for (const child of children)
                    if (child.width)
                        sum += child.width + spacing;
                return sum;
            }

            anchors.horizontalCenter: parent.horizontalCenter
            width: Math.min(parent.width, natural)
            spacing: 6

            Repeater {
                model: Agent.suggestions

                Choice {
                    id: idea
                    required property string modelData
                    width: suggestion.implicitWidth + 18
                    height: 26.5
                    fill: "transparent"
                    border.color: Theme.border
                    name: modelData
                    onClicked: win.submit(modelData)

                    Label {
                        id: suggestion
                        anchors.centerIn: parent
                        text: idea.modelData
                        font.pixelSize: 11
                        color: Theme.textMuted
                    }
                }
            }
        }
        Item {
            width: 1
            height: 16
        }
        Row {
            anchors.horizontalCenter: parent.horizontalCenter
            spacing: 3

            KeyCap {
                quiet: true
                implicitHeight: 17
                anchors.verticalCenter: parent.verticalCenter
                text: "Super+G"
            }
            Label {
                anchors.verticalCenter: parent.verticalCenter
                text: "opens this from anywhere"
                font.pixelSize: 11
                color: Theme.textMuted
            }
        }
    }

    Transcript {
        // Empty, it must not lie over the suggestions and take their clicks.
        visible: Agent.transcript.length > 0
        anchors.top: header.bottom
        anchors.bottom: form.top
        width: parent.width
        nameWidth: 44
        messages: Agent.transcript
    }

    Item {
        id: form
        anchors.bottom: parent.bottom
        width: parent.width
        height: 36

        Rectangle {
            width: parent.width
            height: 1
            color: Theme.border
        }

        Text {
            x: 12
            anchors.verticalCenter: parent.verticalCenter
            text: ">"
            color: Theme.accent
            font.family: Theme.mono
            font.pixelSize: 12
        }

        FocusRing {
            field: input
        }

        TextInput {
            id: input
            activeFocusOnTab: true
            x: 28
            anchors.verticalCenter: parent.verticalCenter
            width: parent.width - 62
            height: 18
            verticalAlignment: TextInput.AlignVCenter
            color: Theme.text
            selectionColor: "#0041ab"
            selectedTextColor: "white"
            font.family: Theme.font
            font.pixelSize: 12
            clip: true
            onAccepted: win.submit(text)

            Label {
                anchors.verticalCenter: parent.verticalCenter
                visible: !input.text
                text: "Ask the desktop something"
                color: Theme.textMuted
            }
        }

        IconButton {
            anchors.right: parent.right
            anchors.rightMargin: 8
            anchors.verticalCenter: parent.verticalCenter
            size: 24
            icon: "corner-down-left"
            activeFocusOnTab: true
            iconSize: 13
            tip: "Send"
            enabled: !!input.text.trim()
            onClicked: win.submit(input.text)
        }
    }
}
