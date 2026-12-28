pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Io
import qs.services
import qs.components
import qs.apps
import qs.apps.ui

// Your own files. Rename and New write to the disk; Delete asks first and moves
// to the Trash.
AppFrame {
    id: app

    readonly property string home: Media.home
    property string path: home
    property var entries: []
    property string selected
    property var sheet: null // { kind: "rename" | "preview" | "delete", name }
    property string query
    property string view: "grid"
    property string sort: "name"
    property var roots: [home]
    property string error

    readonly property var shown: {
        // Folders first, always; one pass, since sort is not stable here.
        const list = entries.filter(f => f.name.toLowerCase().includes(query.toLowerCase()));
        list.sort((a, b) => {
            const folders = (b.type === "folder") - (a.type === "folder");
            if (folders)
                return folders;
            if (sort === "size")
                return b.bytes - a.bytes;
            if (sort === "type")
                return a.type.localeCompare(b.type) || a.name.localeCompare(b.name);
            return a.name.localeCompare(b.name);
        });
        return list;
    }
    readonly property var file: entries.find(f => f.name === selected) ?? null
    readonly property string problem: {
        if (sheet?.kind !== "rename")
            return "";
        const name = renameField.text.trim();
        if (!name)
            return "Give it a name.";
        if (name.includes("/"))
            return "A name cannot contain \"/\".";
        if (name !== sheet.name && entries.some(e => e.name === name))
            return "\"" + name + "\" already exists here.";
        return "";
    }
    readonly property var icons: ({
            folder: "folder",
            code: "file-code",
            doc: "file-text",
            image: "image",
            sheet: "table"
        })

    function pretty(p) {
        return p === home ? "~" : p.startsWith(home + "/") ? "~" + p.slice(home.length) : p;
    }

    function full(name) {
        return path.replace(/\/$/, "") + "/" + name;
    }

    function size(f) {
        if (f.type === "folder")
            return "—";
        const b = f.bytes;
        return b < 1024 ? b + " B" : b < 1048576 ? Math.round(b / 1024) + " KB" : b < 1073741824 ? (b / 1048576).toFixed(1) + " MB" : (b / 1073741824).toFixed(1) + " GB";
    }

    function when(f) {
        const age = Date.now() / 1000 - f.time;
        if (age < 60)
            return "just now";
        if (age < 3600)
            return Math.round(age / 60) + " min ago";
        const d = new Date(f.time * 1000);
        const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(f.time * 1000).setHours(0, 0, 0, 0)) / 86400000);
        return days === 0 ? "Today" : days === 1 ? "Yesterday" : days < 7 ? Qt.formatDate(d, "ddd") : Qt.formatDate(d, "d MMM yyyy");
    }

    function load() {
        lister.running = false;
        lister.command = ["python3", Quickshell.shellDir + "/apps/files.py", path];
        lister.running = true;
    }

    function go(next) {
        path = next;
        selected = "";
        query = "";
        filter.text = "";
        entries = [];
        load();
    }

    function act(command, then) {
        worker.then = then ?? "";
        worker.command = command;
        worker.running = true;
    }

    function freeName(stem, ext) {
        let name = stem + ext;
        for (let n = 2; entries.some(e => e.name === name); n++)
            name = stem + " " + n + ext;
        return name;
    }

    function create(type) {
        const name = type === "folder" ? freeName("New folder", "") : freeName("Untitled", ".md");
        filter.text = "";
        query = "";
        // mkdir and a no-clobber redirect both refuse to replace what is there.
        act(type === "folder" ? ["mkdir", "--", full(name)] : ["sh", "-c", "set -C; : > \"$1\"", "sh", full(name)], name);
    }

    function startRename(name) {
        sheet = {
            kind: "rename",
            name: name
        };
        renameField.text = name;
    }

    function rename() {
        if (problem)
            return;
        const from = sheet.name, to = renameField.text.trim();
        sheet = null;
        if (from === to)
            return;
        selected = to;
        act(["mv", "-n", "-T", "--", full(from), full(to)]);
    }

    function trash() {
        const name = sheet.name;
        sheet = null;
        selected = "";
        act(["gio", "trash", "--", full(name)]);
    }

    function openEntry(f) {
        if (f.type === "folder") {
            go(full(f.name));
        } else if (f.type === "code") {
            AppStore.run("code", {
                action: "openRecent",
                path: full(f.name)
            });
        } else {
            selected = f.name;
            sheet = {
                kind: "preview",
                name: f.name
            };
        }
    }

    function ask(t) {
        const q = t.toLowerCase();
        if (/today|recent|changed/.test(q))
            return entries.filter(f => /Today|min|hour|now/.test(when(f))).slice(0, 20).map(f => "- " + f.name + " (" + when(f) + ")").join("\n") || "Nothing in " + pretty(path) + " changed today.";
        if (/largest|biggest/.test(q)) {
            const big = entries.slice().sort((a, b) => b.bytes - a.bytes)[0];
            return big ? big.name + " at " + size(big) + "." : pretty(path) + " is empty.";
        }
        if (/sort/.test(q)) {
            const k = ["name", "size", "type"].find(x => q.includes(x));
            if (k) {
                sort = k;
                return "Sorted by " + k + ".";
            }
        }
        if (/^find /.test(q)) {
            query = q.slice(5);
            filter.text = query;
            return "Filtering by \"" + q.slice(5) + "\".";
        }
        return null;
    }

    Component.onCompleted: {
        rooter.running = true;
        load();
    }

    Process {
        id: rooter
        command: ["sh", "-c", "for d in Desktop Documents Downloads Music Pictures Videos Projects; do [ -d \"$HOME/$d\" ] && echo \"$HOME/$d\"; done; true"]
        stdout: StdioCollector {
            onStreamFinished: app.roots = [app.home].concat(this.text.split("\n").filter(Boolean))
        }
    }
    Process {
        id: lister
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    app.entries = JSON.parse(this.text);
                } catch (error) {
                    app.entries = [];
                }
            }
        }
    }
    Process {
        id: worker
        property string then
        stderr: StdioCollector {
            onStreamFinished: app.error = this.text.trim()
        }
        onExited: code => {
            app.load();
            if (code === 0 && then) {
                app.selected = then;
                app.startRename(then);
            }
        }
    }
    FileView {
        id: preview
        path: app.sheet?.kind === "preview" && app.file && app.file.type !== "image" && app.file.bytes < 200000 ? app.full(app.file.name) : ""
        printErrors: false
    }

    title: "Files"
    subtitle: pretty(path) + " · " + shown.length + " item" + (shown.length === 1 ? "" : "s")
    onIntent: data => {
        if (data.action !== "reveal")
            return;
        go(data.path);
        selected = data.name ?? "";
    }
    consoleSpec: ({
            intro: "Files console. Filter, sort, or ask what changed.",
            suggestions: ["what changed today?", "largest file", "sort by size"],
            handler: t => app.ask(t)
        })
    widget: ({
            path: pretty(path),
            count: shown.length,
            selected: file?.name ?? null,
            names: shown.slice(0, 10).map(f => ({
                        name: f.name,
                        folder: f.type === "folder"
                    }))
        })

    toolbar: [
        AInput {
            id: filter
            width: 96
            height: 28
            placeholder: "Filter"
            onEdited: text => app.query = text
        },
        ASegmented {
            options: ["name", "size", "type"]
            value: app.sort
            onChanged: value => app.sort = value
        },
        AButton {
            compact: true
            variant: "ghost"
            icon: app.view === "grid" ? "list" : "grid-3x3"
            iconSize: 13
            name: app.view === "grid" ? "List view" : "Grid view"
            tip: name
            onClicked: app.view = app.view === "grid" ? "list" : "grid"
        }
    ]

    sidebar: Component {
        ASidebar {
            Repeater {
                model: app.roots

                ARow {
                    id: row
                    required property string modelData
                    selected: app.path === modelData || (modelData !== app.home && app.path.startsWith(modelData + "/"))
                    name: modelData.slice(modelData.lastIndexOf("/") + 1)
                    onClicked: app.go(modelData)

                    Row {
                        spacing: 6

                        Icon {
                            anchors.verticalCenter: parent.verticalCenter
                            name: "folder"
                            size: 12
                            color: Theme.text
                        }
                        AText {
                            text: row.modelData === app.home ? "Home" : row.name
                            size: 12
                        }
                    }
                }
            }

            Column {
                visible: !!app.file
                x: 12
                width: parent.width - 24
                topPadding: 16

                ASection {
                    text: "Details"
                }
                AText {
                    width: parent.width
                    text: app.file?.name ?? ""
                    size: 11
                    font.weight: Font.Medium
                }
                AText {
                    text: app.file ? app.size(app.file) : ""
                    size: 11
                    muted: true
                }
                AText {
                    text: app.file ? app.when(app.file) : ""
                    size: 11
                    muted: true
                }
                ATag {
                    text: app.file?.type ?? ""
                }
            }
        }
    }

    Column {
        id: tools
        width: parent.width

        Flow {
            x: 8
            width: parent.width - 16
            topPadding: 6
            bottomPadding: 6
            spacing: 6

            AButton {
                visible: app.path !== "/"
                text: "Up"
                onClicked: app.go(app.path.slice(0, app.path.lastIndexOf("/")) || "/")
            }
            AButton {
                text: "New folder"
                onClicked: app.create("folder")
            }
            AButton {
                text: "New file"
                onClicked: app.create("file")
            }
            AText {
                visible: !!app.file
                height: 32
                width: Math.min(implicitWidth, 140)
                verticalAlignment: Text.AlignVCenter
                text: app.file?.name ?? ""
                size: 11
                muted: true
            }
            AButton {
                visible: !!app.file
                text: "Open"
                onClicked: app.openEntry(app.file)
            }
            AButton {
                visible: !!app.file
                text: "Rename"
                onClicked: app.startRename(app.file.name)
            }
            AButton {
                visible: !!app.file
                variant: "danger"
                text: "Delete"
                onClicked: app.sheet = {
                    kind: "delete",
                    name: app.file.name
                }
            }
        }
        Rectangle {
            width: parent.width
            height: 1
            color: Theme.border
        }
        AText {
            visible: app.error !== ""
            x: 8
            width: parent.width - 16
            wraps: true
            text: app.error
            size: 11
            color: Theme.dangerInk
        }
        Item {
            visible: app.view === "list" && app.shown.length > 0
            width: parent.width
            height: 28

            Rectangle {
                anchors.fill: parent
                color: Theme.surfaceAlt
            }
            AText {
                x: 12
                anchors.verticalCenter: parent.verticalCenter
                text: "NAME"
                size: 10
                muted: true
                font.letterSpacing: 0.5
            }
            AText {
                anchors.right: parent.right
                anchors.rightMargin: app.tiny ? 12 : 108
                anchors.verticalCenter: parent.verticalCenter
                text: "SIZE"
                size: 10
                muted: true
                font.letterSpacing: 0.5
            }
            AText {
                visible: !app.tiny
                anchors.right: parent.right
                anchors.rightMargin: 12
                anchors.verticalCenter: parent.verticalCenter
                text: "MODIFIED"
                size: 10
                muted: true
                font.letterSpacing: 0.5
            }
        }
    }

    AEmpty {
        anchors.top: tools.bottom
        visible: app.shown.length === 0 && !lister.running
        title: app.query ? "Nothing matches" : "This folder is empty"
        hint: app.query ? "Clear the filter to see everything." : "Make a folder or a file above."
    }

    GridView {
        id: grid
        visible: app.view === "grid"
        anchors.top: tools.bottom
        anchors.topMargin: 8
        anchors.bottom: parent.bottom
        x: 8
        width: parent.width - 10
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        readonly property int fit: Math.max(1, Math.floor(width / 154))
        cellWidth: Math.floor(width / fit)
        cellHeight: 56
        model: app.view === "grid" ? app.shown : []

        delegate: Item {
            id: cell
            required property var modelData
            width: grid.cellWidth
            height: grid.cellHeight

            ACard {
                width: parent.width - 6
                pad: 8
                accent: app.selected === cell.modelData.name
                pressable: true
                name: cell.modelData.name
                onClicked: app.selected = cell.modelData.name
                onDoubleClicked: app.openEntry(cell.modelData)

                Item {
                    width: parent.width
                    height: 32

                    Icon {
                        anchors.verticalCenter: parent.verticalCenter
                        name: app.icons[cell.modelData.type] ?? "file-text"
                        size: 15
                        color: Theme.accent
                    }
                    Column {
                        x: 23
                        width: parent.width - x

                        AText {
                            width: parent.width
                            text: cell.modelData.name
                            size: 12
                        }
                        AText {
                            width: parent.width
                            text: app.size(cell.modelData) + " · " + app.when(cell.modelData)
                            size: 10
                            muted: true
                        }
                    }
                }
            }
        }
    }

    ListView {
        visible: app.view === "list"
        anchors.top: tools.bottom
        anchors.bottom: parent.bottom
        width: parent.width
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        model: app.view === "list" ? app.shown : []

        delegate: ARow {
            id: line
            required property var modelData
            width: ListView.view.width
            selected: app.selected === modelData.name
            name: modelData.name
            onClicked: app.selected = modelData.name
            onDoubleClicked: app.openEntry(modelData)

            Item {
                width: parent.width
                height: 19.5

                Icon {
                    anchors.verticalCenter: parent.verticalCenter
                    name: app.icons[line.modelData.type] ?? "file-text"
                    size: 13
                    color: Theme.accent
                }
                AText {
                    x: 21
                    width: parent.width - x - (app.tiny ? 70 : 170)
                    text: line.modelData.name
                    size: 12
                }
                AText {
                    anchors.right: parent.right
                    anchors.rightMargin: app.tiny ? 0 : 96
                    text: app.size(line.modelData)
                    size: 11
                    muted: true
                }
                AText {
                    visible: !app.tiny
                    anchors.right: parent.right
                    text: app.when(line.modelData)
                    size: 11
                    muted: true
                }
            }
        }
    }

    AModal {
        open: app.sheet?.kind === "rename"
        title: "Rename"
        onClosed: app.sheet = null
        footer: [
            AButton {
                text: "Cancel"
                onClicked: app.sheet = null
            },
            AButton {
                variant: "accent"
                text: "Save"
                enabled: app.problem === ""
                onClicked: app.rename()
            }
        ]

        Column {
            width: parent.width
            spacing: 4

            AInput {
                id: renameField
                width: parent.width
                placeholder: "New name"
                onAccepted: app.rename()
            }
            AText {
                visible: app.problem !== ""
                width: parent.width
                wraps: true
                text: app.problem
                size: 11
                muted: true
            }
        }
    }

    AModal {
        open: app.sheet?.kind === "preview" && !!app.file
        title: app.file?.name ?? ""
        onClosed: app.sheet = null
        footer: [
            AButton {
                text: "Close"
                onClicked: app.sheet = null
            }
        ]

        Column {
            width: parent.width

            Image {
                visible: app.file?.type === "image"
                width: parent.width
                height: visible ? 240 : 0
                fillMode: Image.PreserveAspectFit
                asynchronous: true
                sourceSize.width: 880
                source: visible && app.sheet?.kind === "preview" ? Media.url(app.full(app.file.name)) : ""
            }
            Flickable {
                visible: app.file?.type !== "image" && preview.path !== ""
                width: parent.width
                height: visible ? Math.min(300, body.height) : 0
                contentHeight: body.height
                clip: true

                AText {
                    id: body
                    width: parent.width
                    wraps: true
                    mono: true
                    size: 12
                    text: {
                        const t = preview.path ? preview.text() : "";
                        return t.includes("\u0000") ? "No preview for this kind of file." : t.slice(0, 20000);
                    }
                }
            }
            AText {
                visible: app.file?.type !== "image" && preview.path === ""
                width: parent.width
                wraps: true
                size: 12
                muted: true
                text: "No preview for a file this large."
            }
        }
    }

    AModal {
        open: app.sheet?.kind === "delete"
        title: "Delete"
        onClosed: app.sheet = null
        footer: [
            AButton {
                text: "Cancel"
                onClicked: app.sheet = null
            },
            AButton {
                variant: "danger"
                text: "Move to Trash"
                onClicked: app.trash()
            }
        ]

        AText {
            width: parent.width
            wraps: true
            size: 12
            text: "Move \"" + (app.sheet?.name ?? "") + "\" to the Trash?"
        }
    }
}
