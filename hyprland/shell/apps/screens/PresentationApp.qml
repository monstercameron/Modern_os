pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui

AppFrame {
    id: app

    readonly property var slides: [
        {
            title: "Modern OS",
            body: "A desktop that runs in a browser tab",
            notes: "Open on the live demo."
        },
        {
            title: "The bet",
            body: "The system is the product.\nApps are tenants on shared services.",
            notes: "Kernel, event bus, theme engine, keymap."
        },
        {
            title: "Tiling",
            body: "Dwindle BSP.\nFirst window owns the viewport.\nEach new window halves the last.",
            notes: "Floating is a per-window flag."
        },
        {
            title: "Theming",
            body: "Colours, shape, depth and motion.\nOne token set, one write.",
            notes: "Seven presets ship."
        },
        {
            title: "Input",
            body: "One keymap, scoped bindings.\nCtrl+Shift, because Super never arrives.",
            notes: "Windows takes Meta+digit first."
        }
    ]
    property int at: 0
    property bool presenting: false
    property bool showNotes: true

    function go(n) {
        at = Math.max(0, Math.min(slides.length - 1, n));
    }

    function ask(t) {
        const q = t.toLowerCase();
        if (/outline|list/.test(q))
            return slides.map((s, n) => (n + 1) + ". " + s.title).join("\n");
        if (/present/.test(q)) {
            presenting = true;
            return "Presenting.";
        }
        if (/exit|stop/.test(q)) {
            presenting = false;
            return "Exited presenting.";
        }
        const n = parseInt(q.replace(/\D+/g, ""), 10);
        if (n >= 1 && n <= slides.length) {
            go(n - 1);
            return "Slide " + n + ": " + slides[n - 1].title;
        }
        return null;
    }

    title: "Slides"
    subtitle: (at + 1) + " of " + slides.length + (presenting ? " · presenting" : "")
    consoleSpec: ({
            intro: "Slides console. Jump to a slide, list the deck, or present.",
            suggestions: ["go to 3", "outline", "present"],
            handler: t => app.ask(t)
        })
    widget: ({
            title: slides[at].title,
            body: slides[at].body,
            index: at + 1,
            total: slides.length
        })
    widgetActions: ({
            next: () => app.go((app.at + 1) % app.slides.length)
        })

    toolbar: [
        Row {
            spacing: 4

            AButton {
                compact: true
                variant: "ghost"
                icon: "chevron-left"
                iconSize: 13
                name: "Previous slide"
                enabled: app.at > 0
                onClicked: app.go(app.at - 1)
            }
            AButton {
                compact: true
                variant: "ghost"
                icon: "chevron-right"
                iconSize: 13
                name: "Next slide"
                enabled: app.at < app.slides.length - 1
                onClicked: app.go(app.at + 1)
            }
        },
        AButton {
            compact: true
            primary: true
            active: app.presenting
            icon: app.presenting ? "maximize-2" : "play"
            text: app.presenting ? "Exit" : "Present"
            onClicked: app.presenting = !app.presenting
        }
    ]

    sidebar: presenting ? null : deck

    Component {
        id: deck

        ASidebar {
            Repeater {
                model: app.slides

                ARow {
                    id: row
                    required property var modelData
                    required property int index
                    selected: index === app.at
                    name: modelData.title
                    onClicked: app.go(index)

                    Row {
                        spacing: 8

                        AText {
                            anchors.verticalCenter: parent.verticalCenter
                            text: row.index + 1
                            size: 10
                            muted: true
                            mono: true
                        }
                        AText {
                            text: row.modelData.title
                            size: 11
                        }
                    }
                }
            }
        }
    }

    Item {
        anchors.fill: parent
        anchors.margins: 16

        Rectangle {
            width: parent.width
            height: parent.height - below.height - 12
            color: cardMouse.containsMouse ? Qt.tint(Theme.surface, Theme.alpha(Theme.text, 0.027)) : app.presenting ? Theme.background : Theme.surfaceAlt
            border.color: Theme.border
            radius: Theme.radius.window
            clip: true
            activeFocusOnTab: true
            Accessible.role: Accessible.Button
            Accessible.name: "Click for the next slide"
            Keys.onReturnPressed: app.go((app.at + 1) % app.slides.length)
            Keys.onSpacePressed: app.go((app.at + 1) % app.slides.length)

            Column {
                x: 25
                width: parent.width - 50
                anchors.verticalCenter: parent.verticalCenter

                AText {
                    width: parent.width
                    wraps: true
                    text: app.slides[app.at].title
                    size: app.presenting ? 24 : 20
                    line: app.presenting ? 32 : 28
                    font.weight: Font.DemiBold
                }
                Item {
                    width: 1
                    height: 12
                }
                AText {
                    width: parent.width
                    wraps: true
                    text: app.slides[app.at].body
                    line: 21
                    muted: true
                }
            }

            MouseArea {
                id: cardMouse
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: app.go((app.at + 1) % app.slides.length)
            }
        }

        Column {
            id: below
            anchors.bottom: parent.bottom
            width: parent.width
            spacing: 12

            Item {
                width: parent.width
                height: 18

                Row {
                    id: bars
                    anchors.verticalCenter: parent.verticalCenter
                    width: parent.width - notes.width - 8
                    spacing: 4

                    Repeater {
                        model: app.slides.length

                        Rectangle {
                            id: bar
                            required property int index
                            width: (bars.width - (app.slides.length - 1) * 4) / app.slides.length
                            height: 4
                            color: index === app.at ? Theme.accent : Theme.border

                            MouseArea {
                                anchors.fill: parent
                                anchors.margins: -4
                                cursorShape: Qt.PointingHandCursor
                                onClicked: app.go(bar.index)
                            }
                        }
                    }
                }
                AToggle {
                    id: notes
                    anchors.right: parent.right
                    label: "Notes"
                    name: "Presenter notes"
                    checked: app.showNotes
                    onToggled: on => app.showNotes = on
                }
            }

            ACard {
                visible: app.showNotes
                width: parent.width
                pad: 10

                Column {
                    width: parent.width

                    AText {
                        text: "PRESENTER NOTE"
                        size: 10
                        muted: true
                        font.letterSpacing: 0.5
                    }
                    Item {
                        width: 1
                        height: 4
                    }
                    AText {
                        width: parent.width
                        wraps: true
                        text: app.slides[app.at].notes
                        size: 12
                    }
                }
            }
        }
    }
}
