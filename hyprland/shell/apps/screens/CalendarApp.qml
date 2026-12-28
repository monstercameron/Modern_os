pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui
import "../data/demoData.mjs" as Demo

AppFrame {
    id: app

    property int day: 0
    readonly property var events: Example.value("events", Demo.EVENTS)
    property bool adding: false
    property string newTitle
    property string newStart: "10:00"
    property string newEnd: "11:00"
    property var selected: null
    readonly property var labels: ["Today", "Tomorrow", "Wednesday"]
    readonly property var forDay: events.filter(e => (e.day ?? 0) === day)
    readonly property var hours: {
        const starts = forDay.map(e => parseInt(e.start, 10)).filter(Number.isFinite);
        const first = Math.min(8, ...starts);
        return Array.from({
            length: Math.max(18, ...starts) - first + 1
        }, (_, i) => first + i);
    }

    function create(title, start, end) {
        Example.set("events", events.concat([
            {
                id: "e" + Date.now(),
                title: title,
                start: start,
                end: end,
                day: day,
                people: [],
                tone: "default"
            }
        ]));
    }

    function startAdding() {
        adding = true;
    }

    function add() {
        if (!newTitle.trim())
            return;
        create(newTitle, newStart, newEnd);
        adding = false;
        newTitle = "";
        titleField.text = "";
        newStart = "10:00";
        newEnd = "11:00";
    }

    function names(list) {
        return list.map(p => Demo.personById(p).name);
    }

    function ask(t) {
        const q = t.toLowerCase();
        if (/^add /.test(q)) {
            const at = q.match(/at\s+(\d{1,2})/);
            const hour = at ? String(at[1]).padStart(2, "0") + ":00" : "10:00";
            const title = t.slice(4).replace(/\s+at\s+\d{1,2}.*$/i, "").trim() || "New event";
            create(title, hour, String(Number(hour.slice(0, 2)) + 1).padStart(2, "0") + ":00");
            return "Added \"" + title + "\" at " + hour + ".";
        }
        if (q.includes("next"))
            return forDay.length ? forDay[0].title + " at " + forDay[0].start : "Nothing scheduled.";
        if (q.includes("free"))
            return "Booked: " + (forDay.map(e => e.start + "–" + e.end).join(", ") || "nothing") + ". The rest of the day is open.";
        if (q.includes("who")) {
            const found = names([...new Set(forDay.flatMap(e => e.people))]);
            return found.length ? found.join(", ") : "No attendees listed.";
        }
        return null;
    }

    title: "Calendar"
    subtitle: labels[day] + " · " + forDay.length + " events"
    onIntent: data => {
        if (data.action === "addEvent")
            startAdding();
    }
    consoleSpec: ({
            intro: "Calendar console. Ask what is next, when you are free, or add an event.",
            suggestions: ["what's next?", "when am I free?", "add lunch at 12"],
            handler: t => app.ask(t)
        })
    widget: ({
            label: labels[day],
            events: forDay.slice().sort((a, b) => a.start.localeCompare(b.start)).map(e => ({
                        start: e.start,
                        end: e.end,
                        title: e.title
                    }))
        })

    toolbar: [
        Row {
            spacing: 4

            AButton {
                compact: true
                variant: "ghost"
                icon: "chevron-left"
                iconSize: 13
                name: "Previous day"
                enabled: app.day > 0
                onClicked: app.day--
            }
            AText {
                anchors.verticalCenter: parent.verticalCenter
                leftPadding: 4
                rightPadding: 4
                text: app.labels[app.day]
                size: 12
            }
            AButton {
                compact: true
                variant: "ghost"
                icon: "chevron-right"
                iconSize: 13
                name: "Next day"
                enabled: app.day < 2
                onClicked: app.day++
            }
        },
        AButton {
            compact: true
            variant: "accent"
            icon: "plus"
            name: "Add event"
            onClicked: app.startAdding()
        }
    ]

    APane {
        id: timeline
        anchors.fill: parent
        gap: 0

        Repeater {
            model: app.hours

            Item {
                id: hour
                required property int modelData
                readonly property var at: app.forDay.filter(e => parseInt(e.start, 10) === modelData)

                width: parent.width
                height: Math.max(38, at.length ? slots.height + 9 : 0)

                Rectangle {
                    width: parent.width
                    height: 1
                    color: Theme.border
                }
                AText {
                    y: 5
                    text: String(hour.modelData).padStart(2, "0") + ":00"
                    size: 10
                    muted: true
                    mono: true
                }

                Column {
                    id: slots
                    x: 48
                    y: 5
                    width: parent.width - x
                    spacing: 4

                    Repeater {
                        model: hour.at

                        Rectangle {
                            id: block
                            required property var modelData
                            readonly property bool strong: modelData.tone === "accent"
                            readonly property color ink: strong ? Theme.accentText : Theme.text

                            width: parent.width
                            height: inside.height + 8
                            color: strong ? Theme.accent : Theme.surfaceAlt
                            radius: Theme.radius.control
                            activeFocusOnTab: true
                            Accessible.role: Accessible.Button
                            Accessible.name: modelData.title
                            Keys.onReturnPressed: app.selected = modelData
                            Keys.onSpacePressed: app.selected = modelData

                            Rectangle {
                                width: 3
                                height: parent.height
                                color: Theme.accent
                            }

                            Column {
                                id: inside
                                x: 11
                                y: 4
                                width: parent.width - 19

                                AText {
                                    width: parent.width
                                    text: block.modelData.title
                                    size: 12
                                    color: block.ink
                                    font.weight: Font.Medium
                                }
                                Row {
                                    spacing: 8

                                    AText {
                                        text: block.modelData.start + "–" + block.modelData.end
                                        size: 10
                                        color: block.ink
                                    }
                                    Row {
                                        anchors.verticalCenter: parent.verticalCenter
                                        spacing: -4

                                        Repeater {
                                            model: block.modelData.people

                                            Avatar {
                                                required property string modelData
                                                person: Demo.personById(modelData)
                                                size: 14
                                            }
                                        }
                                    }
                                }
                            }

                            MouseArea {
                                anchors.fill: parent
                                cursorShape: Qt.PointingHandCursor
                                onClicked: app.selected = block.modelData
                            }
                        }
                    }
                }
            }
        }
    }

    // The sheets cover the timeline, as the prototype's do, not the whole window.
    Item {
        y: -timeline.contentY
        width: timeline.width
        height: timeline.contentHeight

        AModal {
            open: app.adding
            title: "New event"
            onClosed: app.adding = false
            footer: [
                AButton {
                    text: "Cancel"
                    onClicked: app.adding = false
                },
                AButton {
                    variant: "accent"
                    text: "Add"
                    enabled: app.newTitle.trim() !== ""
                    onClicked: app.add()
                }
            ]

            Column {
                width: parent.width
                spacing: 8

                AInput {
                    id: titleField
                    width: parent.width
                    placeholder: "What is it?"
                    onEdited: text => app.newTitle = text
                }
                Row {
                    width: parent.width
                    spacing: 8

                    ATimeInput {
                        width: (parent.width - 8) / 2
                        name: "Start"
                        value: app.newStart
                        onEdited: value => app.newStart = value
                    }
                    ATimeInput {
                        width: (parent.width - 8) / 2
                        name: "End"
                        value: app.newEnd
                        onEdited: value => app.newEnd = value
                    }
                }
            }
        }

        AModal {
            open: !!app.selected
            title: app.selected?.title ?? ""
            onClosed: app.selected = null
            footer: [
                AButton {
                    variant: "danger"
                    text: "Delete"
                    onClicked: {
                        Example.set("events", app.events.filter(e => e.id !== app.selected.id));
                        app.selected = null;
                    }
                },
                AButton {
                    text: "Close"
                    onClicked: app.selected = null
                }
            ]

            Column {
                width: parent.width
                spacing: 4

                AText {
                    text: app.selected ? app.selected.start + " – " + app.selected.end : ""
                    size: 12
                }
                AText {
                    width: parent.width
                    wraps: true
                    text: !app.selected ? "" : app.selected.people.length ? app.names(app.selected.people).join(", ") : "No attendees"
                    size: 12
                    muted: true
                }
            }
        }
    }
}
