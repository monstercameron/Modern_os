pragma ComponentBehavior: Bound

import QtQuick
import Quickshell.Io
import qs.services
import qs.components
import qs.apps
import qs.apps.ui
import "../data/codeFiles.mjs" as Sample

AppFrame {
    id: app

    property string file: "bsp.js"
    property int line: 0
    // A file of your own, opened from Files: shown, never written.
    property string path
    readonly property var names: Object.keys(Sample.CODE_FILES)
    readonly property string text: path ? own.text().slice(0, 200000) : Sample.CODE_FILES[file]
    readonly property var lines: text.replace(/\n$/, "").split("\n")
    readonly property string shownName: path ? path.slice(path.lastIndexOf("/") + 1) : file

    function open(name) {
        path = "";
        file = name;
        line = 0;
    }

    function choose(n) {
        line = Math.max(1, Math.min(lines.length, n));
        list.positionViewAtIndex(line - 1, ListView.Contain);
    }

    function ask(t) {
        const q = t.toLowerCase();
        // As the prototype: a name with a capital never matches.
        const hit = names.find(f => q.includes(f.split(".")[0]));
        if (hit) {
            open(hit);
            return "Opened " + hit + ".";
        }
        if (/line \d/.test(q)) {
            const n = parseInt(q.replace(/\D+/g, ""), 10);
            line = n;
            return "Line " + n + ": " + (lines[n - 1] || "(past the end)");
        }
        if (/count/.test(q))
            return names.map(f => f + ": " + Sample.CODE_FILES[f].split("\n").length + " lines").join("\n");
        return null;
    }

    FileView {
        id: own
        path: app.path
        printErrors: false
    }

    Component.onCompleted: {
        if (win.init?.path)
            path = win.init.path;
    }

    title: "Code"
    subtitle: shownName + " · " + lines.length + " lines" + (line ? " · line " + line : "")
    onIntent: data => {
        if (data.action !== "openRecent")
            return;
        if (data.path) {
            path = data.path;
            line = 0;
        } else if (names.includes(data.file)) {
            open(data.file);
        }
    }
    consoleSpec: ({
            intro: "Code console. Open a file, count lines, or jump to one.",
            suggestions: ["open reducer.js", "line count", "go to line 3"],
            handler: t => app.ask(t)
        })
    widget: ({
            file: shownName,
            selected: line || null,
            lines: lines.slice(0, 200)
        })

    sidebar: Component {
        ASidebar {
            Repeater {
                model: app.names

                ARow {
                    id: row
                    required property string modelData
                    selected: !app.path && modelData === app.file
                    name: modelData
                    onClicked: app.open(modelData)

                    Column {
                        Row {
                            spacing: 6

                            Icon {
                                anchors.verticalCenter: parent.verticalCenter
                                name: "file-code"
                                size: 11
                                color: Theme.text
                            }
                            AText {
                                text: row.modelData
                                size: 12
                                mono: true
                            }
                        }
                        AText {
                            x: 16
                            text: Sample.CODE_FILES[row.modelData].split("\n").length + " lines"
                            size: 10
                            muted: true
                        }
                    }
                }
            }
        }
    }

    ListView {
        id: list
        x: 12
        y: 12
        width: parent.width - 24
        height: parent.height - 24
        model: app.lines
        clip: true
        // Long lines run on and scroll sideways, as the demo's do.
        property real longest: 0
        contentWidth: Math.max(width, longest)
        flickableDirection: Flickable.HorizontalAndVerticalFlick
        onModelChanged: {
            longest = 0;
            contentX = 0;
        }
        boundsBehavior: Flickable.StopAtBounds
        activeFocusOnTab: true
        Accessible.name: app.shownName + ". Up and down arrows choose a line"
        property bool byMouse: false
        onActiveFocusChanged: if (!activeFocus)
            byMouse = false
        Keys.onUpPressed: {
            byMouse = false;
            app.choose(app.line ? app.line - 1 : 1);
        }
        Keys.onDownPressed: {
            byMouse = false;
            app.choose(app.line ? app.line + 1 : 1);
        }

        delegate: Rectangle {
            id: row
            required property string modelData
            required property int index

            width: list.width
            height: code.height
            color: app.line === index + 1 ? Theme.accentSoft : "transparent"

            AText {
                width: 24
                horizontalAlignment: Text.AlignRight
                text: row.index + 1
                size: 12
                line: 19.5
                mono: true
                muted: true
            }
            AText {
                id: code
                x: 36
                elide: Text.ElideNone
                text: row.modelData || " "
                Component.onCompleted: list.longest = Math.max(list.longest, 36 + implicitWidth)
                size: 12
                line: 19.5
                mono: true
                color: /^\s*\/\//.test(row.modelData) ? Theme.textMuted : Theme.text
            }
            MouseArea {
                anchors.fill: parent
                cursorShape: Qt.PointingHandCursor
                onClicked: {
                    app.line = row.index + 1;
                    list.byMouse = true;
                    list.forceActiveFocus();
                }
            }
        }
    }

    // the demo's ring round the code once a key has been used in it
    Rectangle {
        width: parent.width
        height: Math.min(parent.height, list.contentHeight + 24)
        visible: list.activeFocus && !list.byMouse
        color: "transparent"
        border.color: Theme.focusRing
        border.width: 2
    }
}
