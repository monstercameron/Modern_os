pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui
import "../data/demoData.mjs" as Demo

AppFrame {
    id: app

    readonly property var seed: ({
            standup: [
                {
                    id: 1,
                    who: "alex",
                    text: "Let's sync up at 3pm about the roadmap"
                },
                {
                    id: 2,
                    who: "sarah",
                    text: "Works. I want ten minutes on the tiling review."
                },
                {
                    id: 3,
                    who: "mike",
                    text: "I will bring the subscriber audit."
                }
            ],
            design: [
                {
                    id: 1,
                    who: "sarah",
                    text: "The gloss reads better at 8 degrees than 12."
                },
                {
                    id: 2,
                    who: "tom",
                    text: "Agreed, 12 looked like a novelty."
                }
            ],
            incidents: [
                {
                    id: 1,
                    who: "tom",
                    text: "No open incidents. Quiet week."
                }
            ]
        })
    property string channel: "standup"
    readonly property var channels: Example.value("chat", seed)
    readonly property var reactions: Example.value("chat.reactions", {})
    property string draft
    readonly property var messages: channels[channel]

    function add(text) {
        const next = Object.assign({}, channels);
        next[channel] = channels[channel].concat([
            {
                id: Date.now(),
                who: "me",
                text: text
            }
        ]);
        Example.set("chat", next);
    }

    function post() {
        const text = draft.trim();
        if (!text)
            return;
        add(text);
        draft = "";
        field.text = "";
    }

    function react(id, emoji) {
        const key = channel + ":" + id + ":" + emoji;
        const next = Object.assign({}, reactions);
        next[key] = (next[key] ?? 0) + 1;
        Example.set("chat.reactions", next);
    }

    title: "Chat"
    subtitle: "#" + channel + " · " + messages.length + " messages"
    onIntent: data => {
        if (data.action !== "openChat")
            return;
        channel = "standup";
        field.focusIt();
    }
    consoleSpec: ({
            intro: "Chat console. Post a message or check channel activity.",
            suggestions: ["post shipping the tiling engine", "which channels are active?"],
            handler: t => {
                if (/^post /i.test(t)) {
                    app.add(t.slice(5));
                    return "Posted to #" + app.channel + ".";
                }
                if (/channel|active/i.test(t))
                    return Object.keys(app.channels).map(k => "#" + k + ": " + app.channels[k].length + " messages").join("\n");
                return null;
            }
        })
    widget: {
        const latest = messages[messages.length - 1];
        return {
            channel: channel,
            count: messages.length,
            who: latest ? Demo.personById(latest.who)?.name ?? "You" : null,
            text: latest?.text ?? null
        };
    }

    sidebar: Component {
        ASidebar {
            ASection {
                x: 12
                width: parent.width - 24
                text: "Channels"
            }

            Repeater {
                model: Object.keys(app.channels)

                ARow {
                    id: row
                    required property string modelData
                    selected: app.channel === modelData
                    name: modelData
                    onClicked: app.channel = modelData

                    Item {
                        width: parent.width
                        height: 18

                        Icon {
                            anchors.verticalCenter: parent.verticalCenter
                            name: "hash"
                            size: 11
                            color: Theme.textMuted
                        }
                        AText {
                            x: 17
                            anchors.verticalCenter: parent.verticalCenter
                            text: row.modelData
                            size: 12
                        }
                        AText {
                            anchors.right: parent.right
                            anchors.verticalCenter: parent.verticalCenter
                            text: app.channels[row.modelData].length
                            size: 10
                            muted: true
                        }
                    }
                }
            }

            Column {
                x: 12
                width: parent.width - 24
                topPadding: 16

                ASection {
                    text: "In this channel"
                }
                Flow {
                    width: parent.width
                    spacing: 4

                    Repeater {
                        model: Demo.PEOPLE.slice(0, 4)

                        Avatar {
                            required property var modelData
                            person: modelData
                            size: 20
                        }
                    }
                }
            }
        }
    }

    APane {
        width: parent.width
        height: parent.height - foot.height
        pad: 12
        gap: 12
        onContentHeightChanged: contentY = Math.max(0, contentHeight - height)

        Repeater {
            model: app.messages

            Item {
                id: entry
                required property var modelData
                readonly property var p: Demo.personById(modelData.who) ?? ({
                        name: "You",
                        initials: "ME",
                        color: "",
                        role: ""
                    })
                width: parent.width
                height: words.height

                Avatar {
                    person: entry.p
                }

                Column {
                    id: words
                    x: 32
                    width: parent.width - 32

                    Row {
                        spacing: 4

                        AText {
                            text: entry.p.name
                            size: 12
                            font.weight: Font.Medium
                        }
                        AText {
                            visible: entry.p.role !== ""
                            y: 1
                            text: entry.p.role
                            size: 10
                            muted: true
                        }
                    }
                    AText {
                        width: parent.width
                        wraps: true
                        text: entry.modelData.text
                    }
                    Row {
                        topPadding: 4
                        spacing: 4

                        Repeater {
                            model: ["👍", "🎉", "👀"]

                            Rectangle {
                                id: chip
                                required property string modelData
                                readonly property int count: app.reactions[app.channel + ":" + entry.modelData.id + ":" + modelData] ?? 0

                                width: emoji.implicitWidth + 14
                                height: 21
                                color: "transparent"
                                border.color: count ? Theme.accent : Theme.border
                                radius: Theme.radius.control
                                opacity: count || over.containsMouse ? 1 : 0.45
                                activeFocusOnTab: true
                                Accessible.role: Accessible.Button
                                Accessible.name: "React " + modelData + (count ? ", " + count : "")
                                Keys.onReturnPressed: app.react(entry.modelData.id, modelData)
                                Keys.onSpacePressed: app.react(entry.modelData.id, modelData)

                                AText {
                                    id: emoji
                                    anchors.centerIn: parent
                                    text: chip.modelData + (chip.count ? " " + chip.count : "")
                                    size: 10
                                    muted: true
                                }
                                MouseArea {
                                    id: over
                                    anchors.fill: parent
                                    hoverEnabled: true
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: app.react(entry.modelData.id, chip.modelData)
                                }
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
                placeholder: "Message #" + app.channel
                onEdited: text => app.draft = text
                onAccepted: app.post()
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
                onClicked: app.post()
            }
        }
    }
}
