pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.components

// The summoned agent (the prototype's AgentOverlay): over whatever is on
// screen, not a window. Esc or the taskbar button puts it away.
PanelWindow {
    id: win

    readonly property var windows: Desktop.windows.map(w => Agent.describe(w))
    readonly property int picked: windows.filter(w => Agent.contextAddresses.includes(w.address)).length

    screen: Desktop.screenNamed(Desktop.focusedMonitor?.name)
    visible: Ui.agentOpen
    color: Theme.overlay
    WlrLayershell.namespace: "modern-agent"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }

    onVisibleChanged: {
        if (!visible)
            return;
        Agent.seed();
        input.text = "";
        input.forceActiveFocus();
        entry.restart();
    }

    function submit(text) {
        if (!text.trim())
            return;
        input.text = "";
        input.forceActiveFocus();
        Agent.send(text);
    }

    MouseArea {
        anchors.fill: parent
        onClicked: Ui.agentOpen = false
    }

    Item {
        x: Math.round((parent.width - width) / 2)
        y: 12 + rise.y
        width: panel.width
        height: panel.height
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
            target: panel
        }

        Rectangle {
            id: panel
            width: Math.min(680, win.width - 16)
            height: Math.min(600, win.height - 24)
            color: Theme.elevated
            border.color: Theme.accent
            radius: Theme.radius.window
            clip: true

            MouseArea {
                anchors.fill: parent
            }

            Column {
                id: top
                x: 1
                y: 1
                width: parent.width - 2

                Rectangle {
                    width: parent.width
                    height: 40
                    color: Theme.surfaceAlt

                    Rectangle {
                        anchors.bottom: parent.bottom
                        width: parent.width
                        height: 1
                        color: Theme.chromeBorder
                    }

                    Row {
                        x: 12
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 8

                        Icon {
                            anchors.verticalCenter: parent.verticalCenter
                            name: "bot"
                            size: 15
                        }
                        Label {
                            anchors.verticalCenter: parent.verticalCenter
                            text: "Agent"
                            font.pixelSize: 13
                            font.weight: Font.DemiBold
                        }
                        Row {
                            anchors.verticalCenter: parent.verticalCenter
                            spacing: 4

                            Repeater {
                                model: Agent.adapters

                                Choice {
                                    id: which
                                    required property var modelData
                                    width: adapter.implicitWidth + 18
                                    height: 22
                                    name: modelData.label
                                    chosen: Agent.ade === modelData.id
                                    onClicked: Agent.setAde(modelData.id)

                                    Label {
                                        id: adapter
                                        anchors.centerIn: parent
                                        text: which.modelData.label
                                        font.pixelSize: 11
                                        color: which.ink
                                    }
                                }
                            }
                        }
                    }

                    Row {
                        anchors.right: parent.right
                        anchors.rightMargin: 6
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 2

                        IconButton {
                            icon: "trash-2"
                            iconSize: 14
                            tip: "Clear conversation"
                            enabled: Agent.messages.length > 0
                            onClicked: {
                                Agent.clear();
                                input.forceActiveFocus();
                            }
                        }
                        IconButton {
                            icon: "x"
                            iconSize: 14
                            tip: "Close agent overlay"
                            onClicked: Ui.agentOpen = false
                        }
                    }
                }

                Rectangle {
                    width: parent.width
                    height: notice.implicitHeight + 13
                    color: Theme.accentSoft
                    // 11px at the prototype's line height, padding 6, one rule.

                    Rectangle {
                        anchors.bottom: parent.bottom
                        width: parent.width
                        height: 1
                        color: Theme.border
                    }

                    Text {
                        id: notice
                        x: 12
                        y: 6
                        width: parent.width - 24
                        text: "<b>" + Agent.adeLabel + " is not connected yet.</b> Replies come from this desktop’s built-in local agent, not from " + Agent.adeLabel + "."
                        textFormat: Text.StyledText
                        wrapMode: Text.Wrap
                        lineHeightMode: Text.FixedHeight
                        lineHeight: 16.5
                        color: Theme.text
                        font.family: Theme.font
                        font.pixelSize: 11
                    }
                }

                Item {
                    width: parent.width
                    height: context.implicitHeight + 17

                    Rectangle {
                        anchors.bottom: parent.bottom
                        width: parent.width
                        height: 1
                        color: Theme.border
                    }

                    Column {
                        id: context
                        x: 8
                        y: 8
                        width: parent.width - 16
                        spacing: 4

                        Label {
                            x: 4
                            height: 15
                            text: ("Context · " + win.picked + " of " + win.windows.length + " window" + (win.windows.length === 1 ? "" : "s")).toUpperCase()
                            font.pixelSize: 10
                            font.weight: Font.DemiBold
                            font.letterSpacing: 0.5
                            color: Theme.textMuted
                        }

                        Label {
                            x: 4
                            visible: win.windows.length === 0
                            text: "Nothing is open."
                            color: Theme.textMuted
                        }

                        ListView {
                            width: parent.width
                            height: Math.min(132, contentHeight)
                            visible: win.windows.length > 0
                            clip: true
                            spacing: 4
                            boundsBehavior: Flickable.StopAtBounds
                            model: win.windows

                            delegate: Choice {
                                id: card
                                required property var modelData
                                readonly property bool on: Agent.contextAddresses.includes(modelData.address)

                                width: ListView.view.width
                                height: 28
                                kind: "card"
                                chosen: on
                                name: (on ? "Remove from context: " : "Add to context: ") + modelData.title
                                onClicked: Agent.toggleContext(modelData.address)

                                Icon {
                                    x: 9
                                    anchors.verticalCenter: parent.verticalCenter
                                    name: card.on ? "check" : "plus"
                                    size: 13
                                    color: card.on ? Theme.accent : Theme.textMuted
                                }
                                Label {
                                    x: 30
                                    anchors.verticalCenter: parent.verticalCenter
                                    width: Math.min(implicitWidth, parent.width - x - about.width - 17)
                                    text: card.modelData.title
                                    font.weight: Font.Medium
                                }
                                Label {
                                    id: about
                                    anchors.right: parent.right
                                    anchors.rightMargin: 9
                                    anchors.verticalCenter: parent.verticalCenter
                                    text: card.modelData.app + " · " + card.modelData.place + " · " + card.modelData.state + (card.modelData.focused ? " · focused" : "")
                                    font.pixelSize: 11
                                    color: Theme.textMuted
                                }
                            }
                        }
                    }
                }
            }

            Transcript {
                anchors.top: top.bottom
                anchors.bottom: form.top
                x: 1
                width: parent.width - 2
                messages: Agent.messages

                header: Flow {
                    width: parent.width
                    spacing: 6

                    Repeater {
                        model: ["describe these", "what is open?", "workspaces"]

                        Choice {
                            id: idea
                            required property string modelData
                            width: suggestion.implicitWidth + 18
                            height: 25
                            name: modelData
                            onClicked: win.submit(modelData)

                            Label {
                                id: suggestion
                                anchors.centerIn: parent
                                text: idea.modelData
                                font.pixelSize: 11
                            }
                        }
                    }
                }
            }

            Item {
                id: form
                x: 1
                anchors.bottom: parent.bottom
                anchors.bottomMargin: 1
                width: parent.width - 2
                height: 41

                Rectangle {
                    width: parent.width
                    height: 1
                    color: Theme.border
                }

                FocusRing {
                    field: input
                }

                TextInput {
                    id: input
                    x: 12
                    anchors.verticalCenter: parent.verticalCenter
                    width: parent.width - 56
                    height: 20
                    verticalAlignment: TextInput.AlignVCenter
                    color: Theme.text
                    selectionColor: "#0041ab"
                    selectedTextColor: "white"
                    font.family: Theme.font
                    font.pixelSize: 13
                    clip: true
                    onAccepted: win.submit(text)
                    Keys.onEscapePressed: Ui.agentOpen = false

                    Label {
                        anchors.verticalCenter: parent.verticalCenter
                        visible: !input.text
                        text: "Ask about the windows in context"
                        font.pixelSize: 13
                        color: Theme.textMuted
                    }
                }

                IconButton {
                    anchors.right: parent.right
                    anchors.rightMargin: 12
                    anchors.verticalCenter: parent.verticalCenter
                    size: 24
                    icon: "corner-down-left"
                    iconSize: 13
                    tip: "Send"
                    enabled: !!input.text.trim()
                    onClicked: win.submit(input.text)
                }
            }
        }
    }
}
