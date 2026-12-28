pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui
import "../data/demoData.mjs" as Demo

AppFrame {
    id: app

    property var selected: Demo.NEWS[0]
    property string tag: "All"
    readonly property var saved: Example.value("news.saved", [])
    readonly property var read: Example.value("news.read", [Demo.NEWS[0].id])
    readonly property var tags: ["All"].concat([...new Set(Demo.NEWS.map(n => n.tag))])
    readonly property var list: tag === "All" ? Demo.NEWS : Demo.NEWS.filter(n => n.tag === tag)
    readonly property int unread: Demo.NEWS.length - read.length

    function open(n) {
        selected = n;
        if (!read.includes(n.id))
            Example.set("news.read", read.concat([n.id]));
    }

    function save(id, on) {
        const kept = saved.filter(x => x !== id);
        Example.set("news.saved", on ? kept.concat([id]) : kept);
    }

    function ask(t) {
        const q = t.toLowerCase();
        if (/save|bookmark/.test(q)) {
            save(selected.id, true);
            return "Saved \"" + selected.title + "\".";
        }
        if (/summar/.test(q))
            return selected.title + " — " + selected.source + ", " + selected.time + " ago. Filed under " + selected.tag + ".";
        const hitTag = tags.find(x => q.includes(x.toLowerCase()));
        if (hitTag) {
            tag = hitTag;
            return "Showing " + hitTag + ".";
        }
        const hits = Demo.NEWS.filter(n => n.title.toLowerCase().includes(q.replace(/[^a-z ]/g, "").trim()));
        if (hits.length && q.length > 4)
            return hits.map(n => "- " + n.title + " (" + n.source + ")").join("\n");
        return null;
    }

    title: "News"
    subtitle: list.length + " stories · " + unread + " unread"
    consoleSpec: ({
            intro: "News console. Filter by topic, save a story, or summarise.",
            suggestions: ["anything about design?", "summarise", "save this"],
            handler: t => app.ask(t)
        })
    widget: ({
            title: selected.title,
            source: selected.source,
            time: selected.time,
            unread: unread
        })

    toolbar: [
        ASegmented {
            options: app.tags
            value: app.tag
            onChanged: value => app.tag = value
        }
    ]

    sidebar: Component {
        ASidebar {
            Repeater {
                model: app.list

                ARow {
                    id: row
                    required property var modelData
                    selected: modelData.id === app.selected.id
                    name: modelData.title
                    onClicked: app.open(modelData)

                    Column {
                        width: parent.width

                        AText {
                            width: parent.width
                            text: row.modelData.title
                            size: 12
                            font.weight: app.read.includes(row.modelData.id) ? Font.Normal : Font.DemiBold
                        }
                        Row {
                            spacing: 6
                            height: Math.max(15, mark.visible ? mark.height : 0)

                            AText {
                                anchors.verticalCenter: parent.verticalCenter
                                text: row.modelData.source + " · " + row.modelData.time
                                size: 10
                                muted: true
                            }
                            ATag {
                                id: mark
                                visible: app.saved.includes(row.modelData.id)
                                tone: "accent"
                                text: "saved"
                            }
                        }
                    }
                }
            }
        }
    }

    APane {
        anchors.fill: parent
        pad: 16
        gap: 0

        Item {
            width: Math.min(640, parent.width)
            height: 32

            ATag {
                anchors.verticalCenter: parent.verticalCenter
                tone: "accent"
                text: app.selected.tag
            }
            AButton {
                anchors.right: parent.right
                active: app.saved.includes(app.selected.id)
                text: active ? "Saved" : "Save"
                onClicked: app.save(app.selected.id, !active)
            }
        }
        Item {
            width: 1
            height: 8
        }
        AText {
            width: Math.min(640, parent.width)
            wraps: true
            text: app.selected.title
            size: 16
            font.weight: Font.DemiBold
        }
        Item {
            width: 1
            height: 4
        }
        AText {
            text: app.selected.source + " · " + app.selected.time + " ago"
            size: 12
            muted: true
        }
        Item {
            width: 1
            height: 12
        }
        AText {
            width: Math.min(640, parent.width)
            wraps: true
            line: 21
            text: "A sample article body. The demo apps carry enough real structure to judge layout, density and theming without pretending to be a live feed — nothing here talks to a network."
        }
        Item {
            width: 1
            height: 12
        }
        AText {
            width: Math.min(640, parent.width)
            wraps: true
            line: 21
            muted: true
            text: "Reading this in a tiled quarter-window is the point: the layout responds to the window rather than the screen, so the same article stays legible at any size."
        }
    }
}
