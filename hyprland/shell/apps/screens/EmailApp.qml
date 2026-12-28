pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui
import "../data/demoData.mjs" as Demo

AppFrame {
    id: app

    property string folder: "inbox"
    property string selectedId: "m1"
    property string query
    readonly property var mail: Example.value("mail", Demo.MAIL)
    property bool composing: false
    property var draft: blank()

    readonly property var list: {
        const q = query.trim().toLowerCase();
        return mail.filter(m => m.folder === folder && (!q || (m.subject + m.preview + m.body).toLowerCase().includes(q)));
    }
    readonly property var selected: mail.find(m => m.id === selectedId) ?? null
    readonly property var unreadMail: mail.filter(m => m.folder === "inbox" && m.unread)
    readonly property int unread: unreadMail.length

    function blank() {
        return {
            to: "sarah",
            subject: "",
            body: ""
        };
    }

    function person(id) {
        return Demo.personById(id) ?? null;
    }

    function sender(m) {
        return person(m.from) ?? {
            name: "You",
            initials: "ME",
            color: ""
        };
    }

    function compose(to, subject) {
        draft = {
            to: to ?? "sarah",
            subject: subject ?? "",
            body: ""
        };
        toField.text = draft.subject;
        composing = true;
    }

    function discard() {
        draft = blank();
        composing = false;
    }

    function patch(id, changes) {
        Example.set("mail", mail.map(m => m.id === id ? Object.assign({}, m, changes) : m));
    }

    function open(m) {
        selectedId = m.id;
        if (m.unread)
            patch(m.id, {
                unread: false
            });
    }

    function edit(changes) {
        draft = Object.assign({}, draft, changes);
    }

    function send() {
        const id = "m" + Date.now();
        Example.set("mail", [
            {
                id: id,
                from: "me",
                to: draft.to,
                folder: "sent",
                unread: false,
                time: "now",
                subject: draft.subject || "(no subject)",
                preview: draft.body.slice(0, 80),
                body: draft.body
            }
        ].concat(mail));
        composing = false;
        draft = blank();
        folder = "sent";
        selectedId = id;
    }

    function ask(text) {
        const q = text.toLowerCase();
        if (q.includes("unread"))
            return unread ? unread + " unread:\n" + unreadMail.map(m => "- " + m.subject + " (" + person(m.from)?.name + ")").join("\n") : "Inbox is clear.";
        if (q.includes("summar")) {
            if (!selected)
                return "Open a message first.";
            return "\"" + selected.subject + "\"\n\n" + selected.body.split("\n").filter(Boolean).slice(0, 3).join("\n");
        }
        if (q.includes("mark all")) {
            Example.set("mail", mail.map(m => Object.assign({}, m, {
                    unread: false
                })));
            return "Marked everything read.";
        }
        if (q.startsWith("compose") || q.includes("new message")) {
            composing = true;
            return "Opened a new message.";
        }
        if (q.startsWith("search ")) {
            query = q.slice(7);
            return "Filtering by \"" + q.slice(7) + "\".";
        }
        if (q.includes("star")) {
            const s = mail.filter(m => m.starred);
            return s.length ? s.map(m => "- " + m.subject).join("\n") : "Nothing starred.";
        }
        return null;
    }

    title: "Mail"
    subtitle: unread + " unread · " + mail.filter(m => m.folder === folder).length + " in " + folder
    onIntent: data => {
        if (data.action === "compose")
            compose(data.to);
    }
    consoleSpec: ({
            // What the console calls the app: its header, not its menu name.
            title: "Mail",
            intro: "Mail console. Summarise what is open, list unread, compose, or search.",
            suggestions: ["what is unread?", "summarise this message", "compose"],
            handler: text => app.ask(text)
        })
    widget: {
        const newest = unreadMail[0] ?? selected;
        return {
            unread: unread,
            message: newest ? {
                from: person(newest.from)?.name ?? "You",
                subject: newest.subject,
                preview: newest.preview
            } : null,
            draft: composing ? {
                to: person(draft.to)?.name,
                subject: draft.subject
            } : null
        };
    }

    toolbar: [
        AInput {
            width: 112
            height: 28
            placeholder: "Search"
            text: app.query
            onEdited: text => app.query = text
        },
        AButton {
            variant: "accent"
            compact: true
            primary: true
            icon: "square-pen"
            text: "New"
            onClicked: app.composing = true
        }
    ]

    sidebar: Component {
        ASidebar {
            Repeater {
                model: [["inbox", "Inbox"], ["sent", "Sent"], ["archive", "Archive"]]

                ARow {
                    id: box
                    required property var modelData
                    selected: app.folder === modelData[0]
                    name: modelData[1]
                    onClicked: app.folder = modelData[0]

                    Item {
                        width: parent.width
                        height: 19.5

                        AText {
                            text: box.modelData[1]
                        }
                        ATag {
                            anchors.right: parent.right
                            anchors.verticalCenter: parent.verticalCenter
                            visible: box.modelData[0] === "inbox" && app.unread > 0
                            tone: "accent"
                            text: app.unread
                        }
                    }
                }
            }

            Column {
                x: 12
                width: parent.width - 24
                topPadding: 16

                ASection {
                    text: "People"
                }

                Repeater {
                    model: Demo.PEOPLE.slice(0, 4)

                    Item {
                        id: who
                        required property var modelData
                        width: parent.width
                        height: 28
                        activeFocusOnTab: true
                        Accessible.role: Accessible.Button
                        Accessible.name: modelData.name
                        Keys.onReturnPressed: app.query = modelData.name.split(" ")[0]
                        Keys.onSpacePressed: app.query = modelData.name.split(" ")[0]

                        Avatar {
                            y: 4
                            person: who.modelData
                            size: 20
                        }
                        AText {
                            x: 28
                            anchors.verticalCenter: parent.verticalCenter
                            width: parent.width - 28
                            text: who.modelData.name
                            size: 12
                        }
                        MouseArea {
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            onClicked: app.query = who.modelData.name.split(" ")[0]
                        }
                    }
                }
            }
        }
    }

    Flickable {
        id: listView
        width: app.narrow ? parent.width : Math.max(190, parent.width / 2.5)
        height: app.narrow ? parent.height / 2 : parent.height
        contentHeight: rows.height
        boundsBehavior: Flickable.StopAtBounds
        clip: true

        Column {
            id: rows
            width: parent.width

            AEmpty {
                visible: app.list.length === 0
                height: listView.height
                title: "Nothing here"
                hint: "Try a different search or folder."
            }

            Repeater {
                model: app.list

                ARow {
                    id: line
                    required property var modelData
                    readonly property var from: app.sender(modelData)
                    selected: modelData.id === app.selectedId
                    underline: true
                    name: (modelData.unread ? "Unread. " : "") + from.name + " " + modelData.subject
                    onClicked: app.open(modelData)

                    Item {
                        width: parent.width
                        height: 54

                        Avatar {
                            person: line.from
                        }
                        Item {
                            x: 32
                            width: parent.width - 32 - 24
                            height: parent.height

                            AText {
                                width: parent.width - time.width - 8
                                text: line.from.name
                                font.weight: line.modelData.unread ? Font.DemiBold : Font.Normal
                            }
                            AText {
                                id: time
                                anchors.right: parent.right
                                y: 4
                                text: line.modelData.time
                                size: 10
                                muted: true
                            }
                            AText {
                                y: 19.5
                                width: parent.width
                                text: line.modelData.subject
                                size: 12
                                font.weight: line.modelData.unread ? Font.Medium : Font.Normal
                            }
                            AText {
                                y: 37.5
                                width: parent.width
                                text: line.modelData.preview
                                size: 11
                                muted: true
                            }
                        }
                    }

                    // Over the row's own area, so it takes its press first.
                    AIcon {
                        parent: line
                        z: 2
                        anchors.right: parent.right
                        anchors.bottom: parent.bottom
                        anchors.margins: 6
                        pad: 6
                        icon: "star"
                        filled: !!line.modelData.starred
                        color: line.modelData.starred ? Theme.accent : Theme.textMuted
                        name: "Star " + line.modelData.subject
                        onClicked: app.patch(line.modelData.id, {
                            starred: !line.modelData.starred
                        })
                    }
                }
            }
        }
    }

    Rectangle {
        id: reader
        x: app.narrow ? 0 : listView.width - 1
        y: app.narrow ? listView.height - 1 : 0
        width: app.narrow ? parent.width : 1
        height: app.narrow ? 1 : parent.height
        color: Theme.border
    }

    APane {
        x: app.narrow ? 0 : listView.width
        y: app.narrow ? listView.height : 0
        width: parent.width - x
        height: parent.height - y
        pad: 16
        gap: 0

        AEmpty {
            visible: !app.selected
            height: reader.height - 32
            title: "No message selected"
            hint: "Pick something from the list."
        }

        AText {
            visible: !!app.selected
            width: parent.width
            wraps: true
            text: app.selected?.subject ?? ""
            size: 16
            font.weight: Font.DemiBold
        }
        Item {
            width: 1
            height: 4
        }

        Flow {
            id: meta
            visible: !!app.selected
            width: parent.width
            spacing: 8

            AText {
                width: Math.min(implicitWidth, meta.width)
                height: 32
                verticalAlignment: Text.AlignVCenter
                size: 12
                muted: true
                text: !app.selected ? "" : (app.selected.from === "me" && app.selected.to ? "You to " + app.person(app.selected.to)?.name : app.sender(app.selected).name) + " · " + app.selected.time
            }
            // Pushes the actions to the right while they share the line.
            Item {
                width: Math.max(0, meta.width - meta.children[0].width - actions.width - 16)
                height: 1
            }
            Row {
                id: actions
                spacing: 6

                AButton {
                    icon: "reply"
                    text: "Reply"
                    onClicked: {
                        const m = app.selected;
                        app.compose(m.from === "me" ? m.to ?? "sarah" : m.from, "Re: " + m.subject.replace(/^Re: /, ""));
                    }
                }
                AButton {
                    icon: "archive"
                    name: app.selected?.folder === "archive" ? "Move to inbox" : "Archive message"
                    tip: app.selected?.folder === "archive" ? "Move to inbox" : "Archive"
                    onClicked: app.patch(app.selected.id, {
                        folder: app.selected.folder === "archive" ? "inbox" : "archive"
                    })
                }
                AButton {
                    variant: "danger"
                    icon: "trash-2"
                    name: "Delete message"
                    tip: "Delete"
                    onClicked: Example.set("mail", app.mail.filter(m => m.id !== app.selected.id))
                }
            }
        }
        Item {
            width: 1
            height: 12
        }
        AText {
            visible: !!app.selected
            width: parent.width
            wraps: true
            text: app.selected?.body ?? ""
            line: 21
        }
    }

    AModal {
        id: modal
        open: app.composing
        title: "New message"
        onClosed: app.composing = false
        footer: [
            AButton {
                text: "Discard"
                onClicked: app.discard()
            },
            AButton {
                variant: "accent"
                icon: "send"
                text: "Send"
                onClicked: app.send()
            }
        ]

        Column {
            width: parent.width
            spacing: 8

            Item {
                width: parent.width
                height: 30

                AText {
                    anchors.verticalCenter: parent.verticalCenter
                    text: "To"
                    size: 11
                    muted: true
                }
                Select {
                    x: 56
                    width: parent.width - 56
                    height: 30
                    name: "To"
                    host: app.host
                    options: Demo.PEOPLE.map(p => p.id)
                    labels: Demo.PEOPLE.map(p => p.name)
                    value: app.draft.to
                    onPicked: value => app.edit({
                        to: value
                    })
                }
            }
            AInput {
                id: toField
                width: parent.width
                placeholder: "Subject"
                onEdited: text => app.edit({
                    subject: text
                })
            }
            Rectangle {
                width: parent.width
                height: 120
                color: Theme.surfaceAlt
                border.color: Theme.border
                radius: Theme.radius.control

                ATextArea {
                    anchors.fill: parent
                    anchors.margins: 1
                    size: 12
                    line: 18
                    pad: 8
                    padTop: 6
                    text: app.draft.body
                    placeholder: "Write your message"
                    onEdited: text => app.edit({
                        body: text
                    })
                }
            }
            AText {
                width: parent.width
                wraps: true
                text: "Example mail: it lands in Sent here and goes nowhere else."
                size: 11
                muted: true
            }
        }
    }
}
