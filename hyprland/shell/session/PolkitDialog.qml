import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import Quickshell.Services.Polkit
import qs.services
import qs.components

// Password prompts: the session's polkit agent and its dialog.
Scope {
    id: root

    // Every request still waiting, oldest first. Quickshell 0.3 hands each new
    // one over at once and lets go of the one before, so they are kept here and
    // answered newest first: finishing an older one while Quickshell still holds
    // a newer would destroy the newer one.
    property var flows: []

    function prune() {
        flows = flows.filter(f => f && !f.isCompleted);
    }

    PolkitAgent {
        id: agent
        onAuthenticationRequestStarted: {
            root.prune();
            root.flows = root.flows.concat([agent.flow]);
        }
    }

    readonly property var flow: flows.length ? flows[flows.length - 1] : null

    PanelWindow {
        id: win

        screen: Desktop.screenNamed(Desktop.focusedMonitor?.name)
        visible: !!root.flow
        color: Theme.overlay
        exclusionMode: ExclusionMode.Ignore
        WlrLayershell.namespace: "modern-polkit"
        WlrLayershell.layer: WlrLayer.Overlay
        WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
        anchors {
            top: true
            bottom: true
            left: true
            right: true
        }

        property bool waiting: false

        // A newer request takes the dialog over (see flows). Enter does nothing
        // for a moment then, so a password meant for the one before is not
        // sent to it unread.
        property bool swapped: false
        property int shownCount: 0

        Timer {
            id: hold
            interval: 1500
            onTriggered: win.swapped = false
        }

        // Who the request is for. The system gives the program only when it is
        // part of the message, as with pkexec; Quickshell drops the rest.
        readonly property string program: /[`‘'"](\/[^`’'"]+)[`’'"]/.exec(root.flow?.message ?? "")?.[1] ?? ""
        property string what
        property string vendor

        Process {
            id: about
            stdout: StdioCollector {
                onStreamFinished: {
                    win.what = /^\s*description:\s*(.+)$/m.exec(text)?.[1] ?? "";
                    win.vendor = /^\s*vendor:\s*(.+)$/m.exec(text)?.[1] ?? "";
                }
            }
        }

        function describe() {
            what = "";
            vendor = "";
            about.running = false;
            if (root.flow)
                about.exec(["pkaction", "--verbose", "--action-id", root.flow.actionId]);
        }

        function clear() {
            field.text = "";
            waiting = false;
        }

        function send() {
            if (swapped || !root.flow?.isResponseRequired || field.text === "")
                return;
            waiting = true;
            root.flow.submit(field.text);
            field.text = "";
        }

        function cancel() {
            field.text = "";
            root.flow?.cancelAuthenticationRequest();
        }

        // Each request starts clean, also the one that was queued behind.
        Connections {
            target: root
            function onFlowChanged() {
                const typing = field.text !== "";
                const newer = root.flows.length > win.shownCount && win.shownCount > 0;
                win.shownCount = root.flows.length;
                win.clear();
                win.describe();
                win.swapped = !!root.flow && (newer || typing);
                if (win.swapped)
                    hold.restart();
                if (root.flow) {
                    entry.restart();
                    field.forceActiveFocus();
                }
            }
        }

        Connections {
            target: root.flow
            function onIsCompletedChanged() {
                root.prune();
            }
            function onIsResponseRequiredChanged() {
                if (root.flow.isResponseRequired) {
                    win.waiting = false;
                    field.forceActiveFocus();
                }
            }
            function onAuthenticationFailed() {
                win.waiting = false;
                shaking.restart();
                field.forceActiveFocus();
            }
        }

        // A press outside does nothing: a password box should not vanish by
        // accident.
        MouseArea {
            anchors.fill: parent
            onClicked: field.forceActiveFocus()
        }

        Item {
            property real shake: 0
            id: holder
            x: Math.round((parent.width - width) / 2) + shake
            y: Math.round((parent.height - height) / 2) + rise.y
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

            SequentialAnimation {
                id: shaking
                NumberAnimation { target: holder; property: "shake"; to: -10; duration: Theme.ms(50) }
                NumberAnimation { target: holder; property: "shake"; to: 8; duration: Theme.ms(70) }
                NumberAnimation { target: holder; property: "shake"; to: -5; duration: Theme.ms(70) }
                NumberAnimation { target: holder; property: "shake"; to: 0; duration: Theme.ms(60) }
            }

            Shadow {
                target: card
            }

            Rectangle {
                id: card
                width: Math.min(400, win.width - 32)
                height: form.height + 32
                color: Theme.elevated
                border.color: Theme.border
                radius: Theme.radius.window

                MouseArea {
                    anchors.fill: parent
                }

                Column {
                    id: form
                    x: 16
                    y: 16
                    width: parent.width - 32
                    spacing: 10

                    Keys.onEscapePressed: win.cancel()

                    Row {
                        spacing: 10

                        Icon {
                            name: "lock"
                            size: 18
                            color: Theme.accent
                        }

                        Label {
                            text: "Authentication required"
                            font.pixelSize: 13
                            font.weight: Font.DemiBold
                        }
                    }

                    // What is being approved, before anything can be typed.
                    Rectangle {
                        width: parent.width
                        height: who.height + 16
                        color: Theme.background
                        border.color: win.swapped ? Theme.accent : Theme.border
                        radius: Theme.radius.control

                        Column {
                            id: who
                            x: 9
                            y: 8
                            width: parent.width - 18
                            spacing: 3

                            Label {
                                width: parent.width
                                textFormat: Text.PlainText
                                text: win.what || root.flow?.actionId || ""
                                font.pixelSize: 13
                                font.weight: Font.DemiBold
                                wrapMode: Text.Wrap
                                elide: Text.ElideNone
                            }

                            Label {
                                width: parent.width
                                textFormat: Text.PlainText
                                text: win.program ? "Program: " + win.program : "Program: not named by the system"
                                font.pixelSize: 11
                                wrapMode: Text.WrapAnywhere
                                elide: Text.ElideNone
                            }

                            Label {
                                width: parent.width
                                visible: !!win.vendor
                                textFormat: Text.PlainText
                                text: "Part of: " + win.vendor
                                font.pixelSize: 11
                                color: Theme.textMuted
                            }
                        }
                    }

                    Label {
                        width: parent.width
                        visible: win.swapped || root.flows.length > 1
                        text: (win.swapped ? "The request changed. Read it before typing. " : "") + (root.flows.length > 1 ? (root.flows.length - 1) + " more waiting." : "")
                        font.pixelSize: 11
                        color: Theme.accent
                        wrapMode: Text.Wrap
                        elide: Text.ElideNone
                    }

                    Label {
                        width: parent.width
                        textFormat: Text.PlainText
                        text: root.flow?.message ?? ""
                        wrapMode: Text.Wrap
                        elide: Text.ElideNone
                    }

                    Label {
                        width: parent.width
                        text: (root.flow?.actionId ?? "") + (root.flow?.selectedIdentity ? "  ·  as " + root.flow.selectedIdentity.displayName : "")
                        font.pixelSize: 11
                        color: Theme.textMuted
                        wrapMode: Text.WrapAnywhere
                        elide: Text.ElideNone
                    }

                    Rectangle {
                        width: parent.width
                        height: 34
                        color: Theme.background
                        border.color: root.flow?.failed ? Theme.danger : Theme.border
                        radius: Theme.radius.control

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
                            font.family: Theme.font
                            font.pixelSize: 13
                            echoMode: root.flow?.responseVisible ? TextInput.Normal : TextInput.Password
                            passwordMaskDelay: 0
                            inputMethodHints: Qt.ImhSensitiveData | Qt.ImhNoPredictiveText
                            readOnly: win.waiting
                            clip: true
                            Accessible.name: "Password"
                            onAccepted: win.send()
                        }

                        Label {
                            x: 9
                            anchors.verticalCenter: parent.verticalCenter
                            visible: field.text === ""
                            text: (root.flow?.inputPrompt || "Password").replace(/:\s*$/, "")
                            font.pixelSize: 13
                            color: Theme.textMuted
                        }
                    }

                    Label {
                        width: parent.width
                        height: 16
                        text: win.waiting ? "Checking…" : root.flow?.supplementaryMessage || (root.flow?.failed ? "Wrong password. Try again." : "")
                        color: !win.waiting && (root.flow?.failed || root.flow?.supplementaryIsError) ? Theme.danger : Theme.textMuted
                        font.pixelSize: 11
                    }

                    Row {
                        anchors.right: parent.right
                        spacing: 8

                        Choice {
                            width: 80
                            height: 30
                            name: "Cancel"
                            fill: "transparent"
                            border.color: "transparent"
                            onClicked: win.cancel()

                            Label {
                                anchors.centerIn: parent
                                text: "Cancel"
                                color: parent.parent.hovered ? Theme.text : Theme.textMuted
                            }
                        }

                        Choice {
                            width: 120
                            height: 30
                            name: "Authenticate"
                            chosen: true
                            opacity: field.text && !win.waiting ? 1 : 0.4
                            onClicked: win.send()

                            Label {
                                anchors.centerIn: parent
                                text: "Authenticate"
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
