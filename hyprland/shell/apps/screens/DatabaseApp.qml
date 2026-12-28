pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui

AppFrame {
    id: app

    // The desktop's own state, read only: its open windows and theme presets.
    readonly property var tables: ({
            windows: {
                columns: ["id", "app_id", "workspace", "floating", "width", "height"],
                rows: Desktop.windows.filter(w => w.address !== Desktop.mark).map(w => [w.address.slice(-6), appName(w), w.workspace.id, w.floating, w.size[0], w.size[1]])
            },
            themes: {
                columns: ["name", "mode", "radius", "border", "shadow"],
                rows: Theme.order.map(key => Theme.presets[key]).map(t => [t.name, t.mode, t.radius ?? 0, t.borderWidth ?? 1, t.shadow ?? "medium"])
            }
        })
    property string table: "windows"
    property string sql: "SELECT * FROM windows;"
    property var result: null
    property int runs: 0
    property string sortColumn
    property bool ascending: true
    property string selectedKey

    readonly property var shown: tables[table]
    readonly property var rows: {
        const i = shown.columns.indexOf(sortColumn);
        return i < 0 ? shown.rows : shown.rows.slice().sort((a, b) => (a[i] > b[i] ? 1 : -1) * (ascending ? 1 : -1));
    }
    readonly property var selectedRow: shown.rows.find(r => String(r[0]) === selectedKey) ?? null

    function appName(w) {
        return AppStore.appOf(w)?.id ?? (w.class === "org.quickshell" ? w.title.toLowerCase() : w.class);
    }

    function choose(name) {
        table = name;
        sortColumn = "";
        selectedKey = "";
    }

    function run(query) {
        runs++;
        const name = /from\s+(\w+)/i.exec(query)?.[1];
        if (name && tables[name]) {
            choose(name);
            const count = tables[name].rows.length;
            result = {
                ok: true,
                name: name,
                rows: count,
                filtered: /\b(where|limit|order|group)\b/i.test(query)
            };
            return count + " rows from " + name + ".";
        }
        result = {
            ok: false,
            message: "No table named \"" + (name || "?") + "\". Try: " + Object.keys(tables).join(", ") + "."
        };
        return "No table named \"" + (name || "?") + "\".";
    }

    function sortBy(c) {
        ascending = sortColumn === c ? !ascending : true;
        sortColumn = c;
    }

    title: "Database"
    subtitle: Object.keys(tables).length + " tables · " + rows.length + " rows in " + table
    consoleSpec: ({
            intro: "Database console. Run a SELECT or list the schema.",
            suggestions: ["select * from themes", "list tables"],
            handler: t => {
                if (/list|tables|schema/i.test(t))
                    return Object.keys(app.tables).map(n => n + "(" + app.tables[n].columns.join(", ") + ")").join("\n");
                if (/select/i.test(t)) {
                    app.sql = t;
                    return app.run(t);
                }
                return null;
            }
        })
    widget: ({
            table: table,
            rows: rows.length,
            first: rows.slice(0, 6).map(r => r.slice(0, 2).join(" · ")),
            error: result && !result.ok ? result.message : null
        })

    sidebar: Component {
        ASidebar {
            Repeater {
                model: ["windows", "themes"]

                ARow {
                    id: row
                    required property string modelData
                    selected: modelData === app.table
                    name: modelData
                    onClicked: app.choose(modelData)

                    Column {
                        AText {
                            text: row.modelData
                            line: 19.5
                            size: 12
                            mono: true
                        }
                        AText {
                            text: app.tables[row.modelData].rows.length + " rows · " + app.tables[row.modelData].columns.length + " cols"
                            size: 10
                            muted: true
                        }
                    }
                }
            }

            Column {
                visible: !!app.selectedRow
                x: 12
                width: parent.width - 24
                topPadding: 16

                ASection {
                    text: "Row"
                }
                Repeater {
                    model: app.selectedRow ? app.shown.columns : []

                    Item {
                        id: pair
                        required property string modelData
                        required property int index
                        width: parent.width
                        height: 16.5

                        AText {
                            width: 64
                            text: pair.modelData
                            size: 11
                            mono: true
                            muted: true
                        }
                        AText {
                            x: 72
                            width: parent.width - 72
                            text: String(app.selectedRow?.[pair.index] ?? "")
                            size: 11
                        }
                    }
                }
            }
        }
    }

    APane {
        anchors.fill: parent

        Item {
            width: parent.width
            height: 32

            AInput {
                width: parent.width - go.width - 8
                mono: true
                placeholder: "SQL"
                Component.onCompleted: text = app.sql
                onEdited: text => app.sql = text
                onAccepted: app.run(app.sql)

                Connections {
                    target: app

                    function onSqlChanged() {
                        if (parent.text !== app.sql)
                            parent.text = app.sql;
                    }
                }
            }
            AButton {
                id: go
                anchors.right: parent.right
                variant: "accent"
                text: "Run"
                onClicked: app.run(app.sql)
            }
        }

        ACard {
            visible: !!app.result && !app.result.ok
            width: parent.width
            pad: 8
            border.color: Theme.danger

            AText {
                width: parent.width
                wraps: true
                text: app.result?.message ?? ""
                size: 12
                color: Theme.dangerInk
            }
        }

        AText {
            visible: !!app.result?.ok
            width: parent.width
            wraps: true
            size: 12
            text: app.result?.ok ? "Query " + app.runs + ": " + app.result.rows + " rows from " + app.result.name + "." + (app.result.filtered ? " This demo shows the whole table; filters and ordering are ignored." : "") : ""
        }

        ACard {
            width: parent.width

            Flickable {
                id: sheet
                width: parent.width
                height: 30 + app.rows.length * 31
                contentWidth: Math.max(width, grid.total)
                clip: true
                boundsBehavior: Flickable.StopAtBounds

                Item {
                    id: grid
                    // Columns as wide as their longest cell, the spare shared.
                    readonly property var natural: app.shown.columns.map((c, i) => Math.ceil(Math.max(c.length + 2, ...app.rows.map(r => String(r[i]).length)) * measure.advanceWidth) + 16)
                    readonly property real total: natural.reduce((a, b) => a + b, 0)
                    readonly property real extra: Math.max(0, sheet.width - total)
                    readonly property var widths: natural.map(w => w + extra * w / total)

                    width: sheet.contentWidth
                    height: sheet.height

                    TextMetrics {
                        id: measure
                        font.family: AppStore.mono
                        font.pixelSize: 12
                        text: "0"
                    }

                    Rectangle {
                        width: parent.width
                        height: 30
                        color: Theme.surfaceAlt
                    }
                    Row {
                        Repeater {
                            model: app.shown.columns

                            Item {
                                id: head
                                required property string modelData
                                required property int index
                                width: grid.widths[index] ?? 0
                                height: 30
                                activeFocusOnTab: true
                                Accessible.role: Accessible.ColumnHeader
                                Accessible.name: modelData
                                Keys.onReturnPressed: app.sortBy(modelData)
                                Keys.onSpacePressed: app.sortBy(modelData)

                                // the demo's button is just the words
                                Rectangle {
                                    x: 8
                                    anchors.verticalCenter: parent.verticalCenter
                                    width: label.width
                                    height: 18
                                    visible: over.containsMouse
                                    color: Theme.alpha(Theme.text, 0.09)
                                }
                                Row {
                                    id: label
                                    x: 8
                                    anchors.verticalCenter: parent.verticalCenter
                                    spacing: 4

                                    AText {
                                        text: head.modelData
                                        size: 12
                                        mono: true
                                        font.weight: Font.Medium
                                    }
                                    Icon {
                                        anchors.verticalCenter: parent.verticalCenter
                                        visible: app.sortColumn === head.modelData
                                        name: "arrow-up-down"
                                        size: 9
                                        color: Theme.accent
                                    }
                                }
                                MouseArea {
                                    id: over
                                    anchors.fill: parent
                                    hoverEnabled: true
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: app.sortBy(head.modelData)
                                }
                            }
                        }
                    }

                    Column {
                        y: 30

                        Repeater {
                            model: app.rows

                            Rectangle {
                                id: line
                                required property var modelData
                                width: grid.width
                                height: 31
                                color: app.selectedKey === String(modelData[0]) ? Theme.accentSoft : "transparent"
                                activeFocusOnTab: true
                                Keys.onReturnPressed: app.selectedKey = String(modelData[0])
                                Keys.onSpacePressed: app.selectedKey = String(modelData[0])

                                Rectangle {
                                    width: parent.width
                                    height: 1
                                    color: Theme.border
                                }
                                Row {
                                    y: 1

                                    Repeater {
                                        model: line.modelData

                                        AText {
                                            required property var modelData
                                            required property int index
                                            width: grid.widths[index] ?? 0
                                            height: 30
                                            leftPadding: 8
                                            verticalAlignment: Text.AlignVCenter
                                            text: String(modelData)
                                            size: 12
                                            mono: true
                                        }
                                    }
                                }
                                MouseArea {
                                    anchors.fill: parent
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: app.selectedKey = String(line.modelData[0])
                                }
                            }
                        }
                    }
                }
            }
        }

        AText {
            text: "Click a column to sort, a row to inspect it."
            line: 19.5
            size: 11
            muted: true
        }
    }
}
