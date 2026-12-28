pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui
import "../data/demoData.mjs" as Demo
import "../ui/ADocs.mjs" as Docs

AppFrame {
    id: app

    readonly property var notes: Example.value("notes", Demo.NOTES)
    property string selected: notes[0]?.id ?? ""
    property string mode: "write"
    property string query
    readonly property var list: notes.filter(n => (n.title + n.body).toLowerCase().includes(query.toLowerCase()))
    readonly property var note: notes.find(n => n.id === selected) ?? null

    function create() {
        const n = {
            id: "n" + Date.now(),
            title: "Untitled",
            updated: "just now",
            tag: "new",
            body: "# Untitled\n\n"
        };
        Example.set("notes", [n].concat(notes));
        selected = n.id;
        mode = "write";
    }

    function destroyNote(id) {
        const rest = notes.filter(n => n.id !== id);
        selected = rest[0]?.id ?? "";
        Example.set("notes", rest);
    }

    function update(changes) {
        Example.set("notes", notes.map(n => n.id === selected ? Object.assign({}, n, changes, {
                updated: "just now"
            }) : n));
    }

    function ask(t) {
        const q = t.toLowerCase();
        if (q.startsWith("search ")) {
            const term = q.slice(7);
            query = term;
            const hits = notes.filter(n => (n.title + n.body).toLowerCase().includes(term));
            return hits.length ? hits.map(n => "- " + n.title + " (" + n.tag + ")").join("\n") : "Nothing matches \"" + term + "\".";
        }
        if (q.startsWith("append ") && note) {
            update({
                body: note.body + "\n" + t.slice(7)
            });
            return "Appended.";
        }
        if (q.includes("summar") && note)
            return "\"" + note.title + "\" — " + note.body.split("\n").filter(l => l && !l.startsWith("#")).slice(0, 2).join(" ");
        return null;
    }

    title: "Notes"
    subtitle: note ? note.title + " · " + note.body.split(/\s+/).filter(Boolean).length + " words" : notes.length + " notes"
    onIntent: data => {
        if (data.action === "newNote")
            create();
    }
    consoleSpec: ({
            intro: "Notes console. Search, summarise, or append a line.",
            suggestions: ["search tiling", "summarise this note", "append - check gaps"],
            handler: t => app.ask(t)
        })
    widget: note ? Object.assign({
        note: true
    }, Docs.forFace(note.body, note.title)) : ({
            note: false
        })

    toolbar: [
        ASegmented {
            options: [
                {
                    value: "write",
                    label: "Write"
                },
                {
                    value: "preview",
                    label: "Preview"
                }
            ]
            value: app.mode
            onChanged: value => app.mode = value
        },
        AButton {
            compact: true
            primary: true
            icon: "plus"
            name: "New note"
            onClicked: app.create()
        },
        AButton {
            compact: true
            visible: !!app.note
            variant: "danger"
            icon: "trash-2"
            name: "Delete note"
            tip: "Delete note"
            onClicked: app.destroyNote(app.note.id)
        }
    ]

    sidebar: Component {
        ASidebar {
            Item {
                width: parent.width
                height: 40

                AInput {
                    x: 8
                    width: parent.width - 16
                    placeholder: "Search notes"
                    Component.onCompleted: text = app.query
                    onEdited: text => app.query = text
                }
            }

            Repeater {
                // By id, so that typing in a note does not rebuild the list.
                model: app.list.length

                ARow {
                    id: row
                    required property int index
                    readonly property var n: app.list[index]
                    selected: n?.id === app.selected
                    name: n?.title ?? ""
                    onClicked: app.selected = n.id

                    Column {
                        width: parent.width

                        AText {
                            width: parent.width
                            text: row.n?.title ?? ""
                            size: 12
                            font.weight: Font.Medium
                        }
                        AText {
                            width: parent.width
                            text: (row.n?.updated ?? "") + " · " + (row.n?.tag ?? "")
                            size: 10
                            muted: true
                        }
                    }
                }
            }

            AText {
                x: 12
                visible: app.list.length === 0
                topPadding: 8
                text: "No matches."
                size: 11
                muted: true
            }
        }
    }

    AEmpty {
        anchors.fill: parent
        visible: !app.note
        title: "No note selected"
        hint: "Pick one from the list, or create a new note."
    }

    Item {
        anchors.fill: parent
        visible: !!app.note

        Rectangle {
            width: parent.width
            height: 40
            color: Theme.surfaceAlt
        }

        TextInput {
            id: heading
            AFocusRing {}
            x: 12
            y: 12
            width: parent.width - 24
            height: 24
            color: Theme.text
            selectionColor: "#0041ab"
            selectedTextColor: "white"
            font.family: Theme.font
            font.pixelSize: 16
            font.weight: Font.DemiBold
            selectByMouse: true
            clip: true
            activeFocusOnTab: true
            Accessible.name: "Note title"
            onTextEdited: app.update({
                title: text
            })

            Binding on text {
                value: app.note?.title ?? ""
            }
        }

        ATextArea {
            visible: app.mode === "write"
            y: 40
            width: parent.width
            height: parent.height - y
            mono: true
            pad: 12
            padTop: 0
            line: 21
            text: app.note?.body ?? ""
            onEdited: text => {
                if (app.note && text !== app.note.body)
                    app.update({
                        body: text
                    });
            }
        }

        APane {
            visible: app.mode === "preview"
            y: 40
            width: parent.width
            height: parent.height - y
            pad: 0

            AMarkdown {
                x: 12
                width: parent.width - 24
                source: app.note?.body ?? ""
            }
        }
    }
}
