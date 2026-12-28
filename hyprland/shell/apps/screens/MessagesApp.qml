pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui
import "../data/demoData.mjs" as Demo

AppFrame {
    id: app

    property string who: "sarah"
    property string draft
    readonly property var threads: Example.value("messages", Demo.MESSAGES)
    property bool typing: false
    readonly property var thread: threads[who] ?? []
    readonly property var conversations: threads[who] ? Object.keys(threads) : Object.keys(threads).concat([who])
    readonly property var person: Demo.personById(who)

    function post(to, text, from) {
        const next = Object.assign({}, threads);
        next[to] = (threads[to] ?? []).concat([
            {
                id: Date.now() + Math.random(),
                from: from,
                text: text,
                time: "now"
            }
        ]);
        Example.set("messages", next);
    }

    // Send, then let the other person "reply".
    function send(text) {
        const value = (text ?? draft).trim();
        if (!value)
            return;
        post(who, value, "me");
        draft = "";
        field.text = "";
        typing = true;
        answer.to = who;
        answer.text = ["Got it.", "Makes sense.", "I will take a look.", "Nice — thanks."][value.length % 4];
        answer.restart();
    }

    Timer {
        id: answer
        property string to
        property string text
        interval: 1400
        onTriggered: {
            app.typing = false;
            app.post(to, text, to);
        }
    }

    title: "Messages"
    subtitle: person.name + (typing ? " · typing…" : "")
    onIntent: data => {
        const hit = Demo.PEOPLE.find(p => p.name === data.contact);
        if (hit)
            who = hit.id;
        field.focusIt();
    }
    consoleSpec: ({
            intro: "Messages console. Try \"send on my way\".",
            suggestions: ["send running 5 late", "who am I talking to?"],
            handler: t => {
                if (/^send /i.test(t)) {
                    app.send(t.slice(5));
                    return "Sent to " + app.person.name + ".";
                }
                if (/who|thread/i.test(t))
                    return Object.keys(app.threads).map(k => Demo.personById(k).name + ": " + app.threads[k].length + " messages").join("\n");
                return null;
            }
        })
    widget: {
        const last = thread[thread.length - 1];
        return {
            name: person.name,
            initials: person.initials,
            color: person.color,
            text: last?.text ?? null,
            mine: last?.from === "me",
            time: last?.time ?? "",
            typing: typing
        };
    }

    sidebar: Component {
        ASidebar {
            Repeater {
                model: app.conversations

                ARow {
                    id: row
                    required property string modelData
                    readonly property var p: Demo.personById(modelData)
                    readonly property var last: app.threads[modelData]?.[app.threads[modelData].length - 1]
                    selected: app.who === modelData
                    name: p.name
                    onClicked: app.who = modelData

                    Item {
                        width: parent.width
                        height: 34.5

                        Avatar {
                            anchors.verticalCenter: parent.verticalCenter
                            person: row.p
                        }
                        AText {
                            x: 32
                            width: parent.width - 32
                            text: row.p.name
                            size: 12
                            font.weight: Font.Medium
                        }
                        AText {
                            x: 32
                            y: 18
                            width: parent.width - 32
                            text: row.last?.text ?? ""
                            size: 11
                            muted: true
                        }
                    }
                }
            }
        }
    }

    APane {
        id: log
        width: parent.width
        height: parent.height - foot.height
        pad: 12
        gap: 6
        onContentHeightChanged: contentY = Math.max(0, contentHeight - height)
        onHeightChanged: contentY = Math.max(0, contentHeight - height)

        Repeater {
            model: app.thread

            Item {
                id: entry
                required property var modelData
                readonly property bool mine: modelData.from === "me"
                width: parent.width
                height: bubble.height

                Rectangle {
                    id: bubble
                    anchors.right: entry.mine ? parent.right : undefined
                    width: Math.min(Math.max(said.implicitWidth, when.implicitWidth) + 20, entry.width * 0.8)
                    height: said.height + when.height + 14
                    color: entry.mine ? Theme.accent : Theme.surfaceAlt
                    radius: Theme.radius.control

                    AText {
                        id: said
                        x: 10
                        y: 6
                        width: parent.width - 20
                        wraps: true
                        text: entry.modelData.text
                        size: 12
                        color: entry.mine ? Theme.accentText : Theme.text
                    }
                    AText {
                        id: when
                        x: 10
                        y: said.y + said.height + 2
                        text: entry.modelData.time
                        size: 9
                        color: said.color
                    }
                }
            }
        }

        Rectangle {
            visible: app.typing
            width: 38
            height: 22
            color: Theme.surfaceAlt
            radius: Theme.radius.control

            Row {
                anchors.centerIn: parent
                spacing: 4

                Repeater {
                    model: 3

                    Rectangle {
                        id: dot
                        required property int index
                        width: 6
                        height: 6
                        radius: 3
                        color: Theme.textMuted

                        SequentialAnimation on opacity {
                            running: app.typing && Theme.ms(100) > 0
                            loops: Animation.Infinite
                            PauseAnimation {
                                duration: dot.index * 150
                            }
                            NumberAnimation {
                                to: 0.5
                                duration: 500
                            }
                            NumberAnimation {
                                to: 1
                                duration: 500
                            }
                            PauseAnimation {
                                duration: (2 - dot.index) * 150
                            }
                        }
                    }
                }
            }
        }
    }

    Column {
        id: foot
        anchors.bottom: parent.bottom
        width: parent.width

        Flow {
            x: 12
            width: parent.width - 24
            bottomPadding: 4
            spacing: 6

            Repeater {
                model: ["On my way", "Sounds good", "Give me 10"]

                AButton {
                    required property string modelData
                    implicitHeight: 23
                    name: modelData
                    onClicked: app.send(modelData)

                    AText {
                        text: parent.parent.parent.modelData
                        size: 11
                        muted: true
                    }
                }
            }
        }

        Rectangle {
            width: parent.width
            height: 1
            color: Theme.border
        }
        Item {
            width: parent.width
            height: 48

            AInput {
                id: field
                x: 8
                y: 8
                width: parent.width - 16 - go.width - 8
                placeholder: "Message " + app.person.name
                onEdited: text => app.draft = text
                onAccepted: app.send()
            }
            AButton {
                id: go
                anchors.right: parent.right
                anchors.rightMargin: 8
                y: 8
                variant: "accent"
                icon: "send"
                iconSize: 13
                name: "Send"
                enabled: app.draft.trim() !== ""
                onClicked: app.send()
            }
        }
    }
}
