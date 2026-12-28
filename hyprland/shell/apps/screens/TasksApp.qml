pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui
import "../data/demoData.mjs" as Demo

AppFrame {
    id: app

    readonly property var tasks: Example.value("tasks", Demo.TASKS)
    property string filter: "open"
    property string tag: "all"
    property string draft
    property string editing // the task being renamed
    readonly property var tags: ["all"].concat([...new Set(tasks.map(t => t.tag))])
    readonly property var shown: tasks.filter(t => filter === "all" || (filter === "open" ? !t.done : t.done)).filter(t => tag === "all" || t.tag === tag)
    readonly property int done: tasks.filter(t => t.done).length
    readonly property var priorities: ["low", "medium", "high"]

    function save(next) {
        Example.set("tasks", next);
    }

    function change(id, changes) {
        save(tasks.map(t => t.id === id ? Object.assign({}, t, changes) : t));
    }

    function toggle(id) {
        change(id, {
            done: !tasks.find(t => t.id === id).done
        });
    }

    function cycle(task) {
        change(task.id, {
            priority: priorities[(priorities.indexOf(task.priority) + 1) % 3]
        });
    }

    // Past the neighbour on screen: swapping with one the filter hides would
    // look like nothing happened.
    function reorder(id, dir) {
        const other = shown[shown.findIndex(t => t.id === id) + dir];
        if (!other)
            return;
        const next = tasks.slice();
        const i = next.findIndex(t => t.id === id);
        const j = next.findIndex(t => t.id === other.id);
        [next[i], next[j]] = [next[j], next[i]];
        save(next);
    }

    function rename(title) {
        const id = editing;
        editing = "";
        if (id && title.trim())
            change(id, {
                title: title.trim()
            });
    }

    function add(title) {
        if (!title.trim())
            return;
        save([
            {
                id: "t" + Date.now(),
                title: title.trim(),
                done: false,
                priority: "medium",
                due: "Today",
                tag: tag === "all" ? "new" : tag
            }
        ].concat(tasks));
        draft = "";
    }

    function submit() {
        add(draft);
    }

    function ask(t) {
        const q = t.toLowerCase();
        if (q.startsWith("add ")) {
            add(t.slice(4));
            return "Added \"" + t.slice(4) + "\".";
        }
        if (q.includes("due")) {
            const due = tasks.filter(x => !x.done && x.due === "Today");
            return due.length ? "Due today:\n" + due.map(x => "- " + x.title).join("\n") : "Nothing due today.";
        }
        if (q.startsWith("complete")) {
            const n = parseInt(q.replace(/\D+/g, ""), 10);
            const target = shown[n - 1];
            if (target) {
                toggle(target.id);
                return "Completed \"" + target.title + "\".";
            }
            return "There is no task " + n + " in this view.";
        }
        if (q.includes("high")) {
            const hi = tasks.filter(x => x.priority === "high" && !x.done);
            return hi.length ? hi.map(x => "- " + x.title).join("\n") : "No open high-priority tasks.";
        }
        return null;
    }

    title: "Tasks"
    subtitle: (tasks.length - done) + " open · " + done + " done"
    onIntent: data => {
        if (data.action !== "addTask")
            return;
        filter = "open";
        adder.focusIt();
    }
    consoleSpec: ({
            intro: "Tasks console. Add, complete, reprioritise, or ask what is due.",
            suggestions: ["add draggable split ratios", "what's due today?", "complete 1"],
            handler: t => app.ask(t)
        })
    widget: {
        const open = tasks.filter(t => !t.done);
        return {
            open: open.length,
            done: done,
            next: open.slice(0, 8).map(t => ({
                    title: t.title,
                    high: t.priority === "high"
                }))
        };
    }

    toolbar: [
        ASegmented {
            options: ["open", "done", "all"]
            value: app.filter
            onChanged: value => app.filter = value
        }
    ]

    sidebar: Component {
        ASidebar {
            ASection {
                x: 12
                width: parent.width - 24
                text: "Tags"
            }

            Repeater {
                model: app.tags

                ARow {
                    id: row
                    required property string modelData
                    selected: app.tag === modelData
                    name: modelData
                    onClicked: app.tag = modelData

                    Item {
                        width: parent.width
                        height: 18

                        AText {
                            anchors.verticalCenter: parent.verticalCenter
                            text: row.modelData.charAt(0).toUpperCase() + row.modelData.slice(1)
                            size: 12
                        }
                        AText {
                            anchors.right: parent.right
                            anchors.verticalCenter: parent.verticalCenter
                            text: row.modelData === "all" ? app.tasks.length : app.tasks.filter(x => x.tag === row.modelData).length
                            size: 10
                            muted: true
                        }
                    }
                }
            }
        }
    }

    APane {
        anchors.fill: parent

        AStats {
            AStat {
                width: parent.cell
                label: "Open"
                value: app.tasks.length - app.done
            }
            AStat {
                width: parent.cell
                label: "Done"
                value: app.done
            }
            AStat {
                width: parent.cell
                label: "High"
                value: app.tasks.filter(t => !t.done && t.priority === "high").length
            }
        }

        Column {
            width: parent.width

            ASection {
                height: 31
                text: "Progress"
                note: Math.round(app.done / (app.tasks.length || 1) * 100) + "%"
            }
            AMeter {
                value: app.done
                max: app.tasks.length || 1
                tone: "success"
            }
        }

        Item {
            width: parent.width
            height: 32

            AInput {
                id: adder
                width: parent.width - go.width - 8
                text: app.draft
                placeholder: "Add a task and press Enter"
                onEdited: text => app.draft = text
                onAccepted: app.submit()
            }
            AButton {
                id: go
                anchors.right: parent.right
                variant: "accent"
                icon: "plus"
                iconSize: 13
                name: "Add task"
                enabled: app.draft.trim() !== ""
                onClicked: app.submit()
            }
        }

        Column {
            width: parent.width
            spacing: 6

            AEmpty {
                visible: app.shown.length === 0
                title: "Nothing here"
                hint: "Change the filter, or add a task above."
            }

            Repeater {
                model: app.shown

                ACard {
                    id: card
                    required property var modelData
                    required property int index
                    readonly property bool renaming: app.editing === modelData.id

                    width: parent.width

                    HoverHandler {
                        id: over
                    }

                    Item {
                        width: parent.width
                        height: card.renaming ? 48 : 35

                        Rectangle {
                            id: box
                            x: 10
                            anchors.verticalCenter: parent.verticalCenter
                            width: 16
                            height: 16
                            color: card.modelData.done ? Theme.success : "transparent"
                            border.color: card.modelData.done ? Theme.success : Theme.border
                            radius: Theme.radius.control
                            activeFocusOnTab: true
                            Accessible.role: Accessible.CheckBox
                            Accessible.name: card.modelData.done ? "Mark open" : "Mark done"
                            Keys.onSpacePressed: app.toggle(card.modelData.id)

                            Icon {
                                anchors.centerIn: parent
                                visible: card.modelData.done
                                name: "check"
                                size: 11
                                color: "#ffffff"
                            }
                            MouseArea {
                                anchors.fill: parent
                                cursorShape: Qt.PointingHandCursor
                                onClicked: app.toggle(card.modelData.id)
                            }
                        }
                        AText {
                            x: 34
                            anchors.verticalCenter: parent.verticalCenter
                            text: card.index + 1
                            size: 10
                            muted: true
                            mono: true
                        }

                        AText {
                            visible: !card.renaming
                            x: 58
                            anchors.verticalCenter: parent.verticalCenter
                            width: right.x - x - 8
                            text: card.modelData.title
                            size: 12
                            font.strikeout: card.modelData.done
                            opacity: card.modelData.done ? 0.55 : 1
                        }
                        Loader {
                            active: card.renaming
                            x: 58
                            anchors.verticalCenter: parent.verticalCenter
                            width: right.x - x - 8

                            sourceComponent: AInput {
                                text: card.modelData.title
                                Component.onCompleted: {
                                    focusIt();
                                    input.cursorPosition = input.length;
                                }
                                onAccepted: app.rename(text)
                                onEscaped: app.editing = ""

                                Connections {
                                    target: input

                                    function onActiveFocusChanged() {
                                        if (!input.activeFocus && app.editing === card.modelData.id)
                                            app.rename(input.text);
                                    }
                                }
                            }
                        }

                        Row {
                            id: right
                            anchors.right: parent.right
                            anchors.rightMargin: 10
                            anchors.verticalCenter: parent.verticalCenter
                            spacing: 8

                            ATag {
                                anchors.verticalCenter: parent.verticalCenter
                                text: card.modelData.priority
                                tone: card.modelData.priority === "high" ? "danger" : card.modelData.priority === "medium" ? "accent" : "default"
                                activeFocusOnTab: true
                                Accessible.role: Accessible.Button
                                Accessible.name: "Change priority"
                                Keys.onReturnPressed: app.cycle(card.modelData)
                                Keys.onSpacePressed: app.cycle(card.modelData)

                                MouseArea {
                                    anchors.fill: parent
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: app.cycle(card.modelData)
                                }
                            }
                            AText {
                                anchors.verticalCenter: parent.verticalCenter
                                visible: !app.tiny
                                text: card.modelData.due
                                size: 10
                                muted: true
                            }
                            Row {
                                anchors.verticalCenter: parent.verticalCenter
                                spacing: 2
                                opacity: over.hovered ? 1 : 0

                                AIcon {
                                    icon: "pencil"
                                    size: 11
                                    name: "Rename"
                                    onClicked: app.editing = card.modelData.id
                                }
                                AIcon {
                                    icon: "arrow-up"
                                    size: 11
                                    name: "Move up"
                                    enabled: card.index > 0
                                    onClicked: app.reorder(card.modelData.id, -1)
                                }
                                AIcon {
                                    icon: "arrow-down"
                                    size: 11
                                    name: "Move down"
                                    enabled: card.index < app.shown.length - 1
                                    onClicked: app.reorder(card.modelData.id, 1)
                                }
                                AIcon {
                                    icon: "trash-2"
                                    size: 11
                                    name: "Delete"
                                    color: Theme.danger
                                    onClicked: app.save(app.tasks.filter(t => t.id !== card.modelData.id))
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
