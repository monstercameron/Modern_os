pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Io
import qs.services
import qs.components
import qs.apps
import qs.apps.ui

// Every window, with what its program really uses. Closing asks first.
AppFrame {
    id: app

    property var usage: ({}) // pid -> { memory, cpu, ticks, at }
    property string sortBy: "name"
    property string sortOrder: "asc"
    property var doomed: null
    readonly property var windows: Desktop.windows.filter(w => w.address !== Desktop.mark)
    readonly property var processes: windows.map(w => ({
                windowId: w.address.slice(-8),
                address: w.address,
                pid: w.pid,
                appName: AppStore.appOf(w)?.name ?? (w.title || w.class),
                appId: AppStore.appOf(w)?.id ?? (w.class === "org.quickshell" ? w.title.toLowerCase() : w.class),
                status: Desktop.isHidden(w) ? "Minimized" : w.address === app.focused ? "Active" : "Running",
                // the prototype's apps live in the shell's one process: there
                // is no per-app figure to give
                shared: w.pid === Quickshell.processId,
                memory: w.pid === Quickshell.processId ? -1 : usage[w.pid]?.memory ?? 0,
                cpu: w.pid === Quickshell.processId ? -1 : usage[w.pid]?.cpu ?? 0
            }))
    readonly property var sorted: processes.slice().sort((a, b) => {
        const v = sortBy === "name" ? a.appName.localeCompare(b.appName) : a[sortBy] - b[sortBy];
        return sortOrder === "asc" ? v : -v;
    })
    // Programs with several windows count once.
    readonly property var pids: [...new Set(windows.map(w => w.pid))]
    readonly property int totalMemory: pids.reduce((sum, p) => sum + (usage[p]?.memory ?? 0), 0)
    readonly property int totalCpu: Math.min(100, pids.reduce((sum, p) => sum + (usage[p]?.cpu ?? 0), 0))

    // As in the prototype, a row reads Active once its window is given the
    // focus while this is open: before that they all just run, and its own
    // arrival does not count.
    property string focused: ""
    property bool arrived: false

    function own(address) {
        return windows.some(w => w.address === address && w.class === "org.quickshell" && w.title === "Task Manager");
    }

    Component.onCompleted: arrived = own(Desktop.activeAddress)

    Connections {
        target: Desktop

        function onActiveAddressChanged() {
            if (app.arrived || !app.own(Desktop.activeAddress))
                app.focused = Desktop.activeAddress;
            app.arrived = true;
        }
    }

    function handleSort(column) {
        if (sortBy === column) {
            sortOrder = sortOrder === "asc" ? "desc" : "asc";
        } else {
            sortBy = column;
            sortOrder = "asc";
        }
    }

    function focusWindow(address) {
        const w = Desktop.windows.find(x => x.address === address);
        if (w)
            Desktop.show(w);
    }

    function ask(t) {
        const q = t.toLowerCase();
        if (/^close /.test(q)) {
            const name = q.slice(6).trim();
            const hit = processes.find(p => p.appId.toLowerCase().includes(name) || p.appName.toLowerCase().includes(name));
            if (!hit)
                return "Nothing open matches \"" + name + "\".";
            doomed = hit;
            return "Close " + hit.appName + "? Confirm it in the window.";
        }
        if (/running|list|window/.test(q))
            return processes.length ? windows.map(w => w.address.slice(-8) + "  " + (AppStore.appOf(w)?.name ?? w.title) + " — workspace " + w.workspace.id + (w.floating ? ", floating" : "")).join("\n") : "Nothing is running.";
        if (/busiest|most/.test(q)) {
            const counts = {};
            for (const w of windows)
                counts[w.workspace.id] = (counts[w.workspace.id] ?? 0) + 1;
            const top = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
            return top ? "Workspace " + top + " has the most, with " + counts[top] + " windows." : "No windows open.";
        }
        return null;
    }

    Process {
        id: reader
        command: ["python3", Quickshell.shellDir + "/apps/procs.py"].concat(app.pids.map(String))
        stdout: StdioCollector {
            onStreamFinished: {
                const next = {};
                const now = Date.now();
                for (const line of this.text.split("\n").filter(Boolean)) {
                    const [pid, memory, ticks] = line.split(" ").map(Number);
                    const was = app.usage[pid];
                    next[pid] = {
                        memory: memory,
                        ticks: ticks,
                        at: now,
                        cpu: was && now > was.at ? Math.max(0, Math.round((ticks - was.ticks) / ((now - was.at) / 1000))) : 0
                    };
                }
                app.usage = next;
            }
        }
    }
    Timer {
        interval: 2000
        repeat: true
        running: true
        triggeredOnStart: true
        onTriggered: reader.running = true
    }

    FontMetrics {
        id: nameFont
        font.family: Theme.font
        font.pixelSize: 14
        font.weight: Font.Medium
    }
    FontMetrics {
        id: idFont
        font.family: AppStore.mono
        font.pixelSize: 14
    }

    // Column widths of a narrow table, as a browser lays one out: every column
    // gets what its longest word needs, and the room left is shared by how much
    // more each would like. Past that the table scrolls.
    function fit(room) {
        const widest = words => Math.ceil(Math.max(0, ...words.map(w => nameFont.advanceWidth(w))));
        const names = processes.map(p => p.appName);
        const id = Math.ceil(Math.max(56, ...processes.map(p => idFont.advanceWidth(p.windowId))));
        const min = [widest(names.join(" ").split(" ").concat("Name")), id, 80, 80, 66, 92].map(w => w + 32);
        const max = [widest(names.concat("App Name")), id, 80, 80, 66, 92].map(w => w + 32);
        const sum = list => list.reduce((a, b) => a + b, 0);
        if (sum(max) <= room)
            return max.map(w => w * room / sum(max));
        const spare = Math.max(0, room - sum(min)) / Math.max(1, sum(max) - sum(min));
        return min.map((w, i) => w + (max[i] - w) * spare);
    }

    title: "Task Manager"
    subtitle: processes.length + " process" + (processes.length !== 1 ? "es" : "") + " running"
    consoleSpec: ({
            intro: "Task Manager console. List windows, or close one by name.",
            suggestions: ["what is running?", "close notes", "busiest workspace"],
            handler: t => app.ask(t)
        })
    widget: {
        const top = processes.filter(p => !p.shared).reduce((best, p) => !best || p.memory > best.memory ? p : best, null);
        return {
            count: processes.length,
            memory: totalMemory,
            cpu: totalCpu,
            top: top ? {
                name: top.appName,
                memory: top.memory
            } : null
        };
    }

    toolbar: [
        Row {
            height: 28
            spacing: 8

            Icon {
                anchors.verticalCenter: parent.verticalCenter
                name: "hard-drive"
                size: 16
                color: Theme.text
            }
            AText {
                anchors.verticalCenter: parent.verticalCenter
                text: app.totalMemory + " MB"
                size: 12
            }
        },
        Row {
            height: 28
            spacing: 8
            leftPadding: 4
            rightPadding: 4

            Icon {
                anchors.verticalCenter: parent.verticalCenter
                name: "cpu"
                size: 16
                color: Theme.text
            }
            AText {
                anchors.verticalCenter: parent.verticalCenter
                text: app.totalCpu + "%"
                size: 12
            }
        }
    ]

    APane {
        anchors.fill: parent
        gap: 0

        Item {
            width: parent.width
            height: 128

            Row {
                id: cards
                x: 16
                y: 16
                width: parent.width - 32
                spacing: 16

                Repeater {
                    model: [
                        {
                            icon: "activity",
                            tint: "#2b7fff",
                            label: "Processes",
                            value: String(app.processes.length),
                            bar: -1
                        },
                        {
                            icon: "hard-drive",
                            tint: "#00c950",
                            label: "Memory",
                            value: app.totalMemory + " MB",
                            bar: app.totalMemory / 2048
                        },
                        {
                            icon: "cpu",
                            tint: "#ad46ff",
                            label: "CPU",
                            value: app.totalCpu + "%",
                            bar: app.totalCpu / 100
                        }
                    ]

                    Rectangle {
                        id: card
                        required property var modelData
                        width: (cards.width - 32) / 3
                        height: 96
                        color: "transparent"
                        border.color: Theme.text
                        radius: 10

                        Icon {
                            x: 13
                            y: 13
                            name: card.modelData.icon
                            size: 16
                            color: card.modelData.tint
                        }
                        AText {
                            x: 37
                            y: 13
                            text: card.modelData.label
                            size: 12
                            line: 16
                            muted: true
                            font.weight: Font.Medium
                        }
                        AText {
                            x: 13
                            y: 37
                            text: card.modelData.value
                            size: 24
                            line: 32
                            font.weight: Font.Bold
                        }
                        Rectangle {
                            visible: card.modelData.bar >= 0
                            x: 13
                            y: 77
                            width: parent.width - 26
                            height: 6
                            radius: 3
                            color: Theme.surfaceAlt

                            Rectangle {
                                width: parent.width * Math.max(0, Math.min(1, card.modelData.bar))
                                height: 6
                                radius: 3
                                color: card.modelData.tint
                            }
                        }
                    }
                }
            }
        }
        Rectangle {
            width: parent.width
            height: 1
            color: Theme.text
        }

        AEmpty {
            visible: app.processes.length === 0
            title: "No processes running"
            hint: "Open some apps to see them here"
        }

        Flickable {
            id: table
            visible: app.processes.length > 0
            width: parent.width
            height: head0 + rows.height
            contentWidth: Math.max(width, widths.reduce((a, b) => a + b, 0))
            clip: true
            boundsBehavior: Flickable.StopAtBounds

            readonly property var widths: width >= 760 ? [0.18, 0.163, 0.17, 0.17, 0.16, 0.157].map(f => f * width) : app.fit(width)
            // Two lines of heading once "App Name" no longer fits on one.
            readonly property int head0: widths[0] - 32 < 66 ? 56 : 40

            function at(i) {
                return widths.slice(0, i).reduce((a, b) => a + b, 0);
            }

            Rectangle {
                width: table.contentWidth
                height: table.head0
                color: Theme.surfaceAlt
            }
            Repeater {
                model: [["App Name", "name", false], ["Window ID", "", false], ["Memory", "memory", true], ["CPU", "cpu", true], ["Status", "", false], ["Actions", "", true]]

                Item {
                    id: head
                    required property var modelData
                    required property int index
                    x: table.at(index) + 16
                    width: table.widths[index] - 32
                    height: table.head0
                    activeFocusOnTab: modelData[1] !== ""
                    Keys.onReturnPressed: if (modelData[1])
                        app.handleSort(modelData[1])
                    Keys.onSpacePressed: if (modelData[1])
                        app.handleSort(modelData[1])

                    // slate-200 under the pointer, as the prototype has it
                    Rectangle {
                        x: -16
                        width: parent.width + 32
                        height: table.head0
                        visible: hover.containsMouse
                        color: "#e2e8f0"
                    }
                    AText {
                        x: head.modelData[2] ? parent.width - width : 0
                        width: Math.min(implicitWidth, parent.width)
                        wraps: true
                        anchors.verticalCenter: parent.verticalCenter
                        text: head.modelData[0] + (app.sortBy === head.modelData[1] ? (app.sortOrder === "asc" ? " ↑" : " ↓") : "")
                        size: 12
                        muted: true
                        font.weight: Font.Medium
                    }
                    MouseArea {
                        id: hover
                        hoverEnabled: true
                        anchors.fill: parent
                        anchors.leftMargin: -16
                        anchors.rightMargin: -16
                        enabled: head.modelData[1] !== ""
                        cursorShape: enabled ? Qt.PointingHandCursor : Qt.ArrowCursor
                        onClicked: app.handleSort(head.modelData[1])
                    }
                }
            }

            Column {
                id: rows
                y: table.head0

                Repeater {
                    model: app.processes.length

                    Item {
                        id: line
                        required property int index
                        readonly property var p: app.sorted[index] ?? app.sorted[0]

                        width: table.contentWidth
                        height: Math.max(61, who.height + 25)

                        HoverHandler {
                            id: over
                        }
                        Rectangle {
                            anchors.fill: parent
                            visible: over.hovered
                            color: Theme.surfaceAlt
                        }
                        Rectangle {
                            anchors.bottom: parent.bottom
                            width: parent.width
                            height: 1
                            color: Theme.text
                        }

                        Column {
                            id: who
                            x: 16
                            anchors.verticalCenter: parent.verticalCenter
                            width: table.widths[0] - 32

                            AText {
                                width: parent.width
                                text: line.p?.appName ?? ""
                                wraps: true
                                size: 14
                                line: 20
                                font.weight: Font.Medium
                            }
                            AText {
                                width: parent.width
                                text: line.p?.appId ?? ""
                                size: 12
                                line: 16
                                muted: true
                            }
                        }
                        AText {
                            x: table.at(1) + 16
                            anchors.verticalCenter: parent.verticalCenter
                            text: line.p?.windowId ?? ""
                            size: 14
                            mono: true
                            muted: true
                        }
                        Repeater {
                            model: [
                                {
                                    column: 2,
                                    text: line.p?.shared ? "shared" : (line.p?.memory ?? 0) + " MB",
                                    part: (line.p?.memory ?? 0) / 350,
                                    tint: "#00c950"
                                },
                                {
                                    column: 3,
                                    text: line.p?.shared ? "shared" : (line.p?.cpu ?? 0) + "%",
                                    part: (line.p?.cpu ?? 0) / 100,
                                    tint: "#ad46ff"
                                }
                            ]

                            Item {
                                id: metric
                                required property var modelData
                                x: table.at(modelData.column) + 16
                                width: table.widths[modelData.column] - 32
                                height: line.height

                                AText {
                                    anchors.right: parent.right
                                    y: (line.height - 35) / 2
                                    text: metric.modelData.text
                                    size: 14
                                    line: 20
                                    font.weight: Font.Medium
                                }
                                Rectangle {
                                    anchors.right: parent.right
                                    y: (line.height - 35) / 2 + 24
                                    width: 80
                                    visible: !line.p?.shared
                                    height: 4
                                    radius: 2
                                    color: Theme.surfaceAlt

                                    Rectangle {
                                        width: parent.width * Math.min(1, metric.modelData.part)
                                        height: 4
                                        radius: 2
                                        color: metric.modelData.tint
                                    }
                                }
                            }
                        }
                        Rectangle {
                            readonly property var look: line.p?.status === "Active" ? ["#dbeafe", "#1447e6"] : line.p?.status === "Minimized" ? ["#f1f5f9", "#45556c"] : ["#dcfce7", "#008236"]
                            x: table.at(4) + 16
                            anchors.verticalCenter: parent.verticalCenter
                            width: state.implicitWidth + 16
                            height: 24
                            radius: 12
                            color: look[0]

                            AText {
                                id: state
                                anchors.centerIn: parent
                                text: line.p?.status ?? ""
                                size: 12
                                color: parent.look[1]
                                font.weight: Font.Medium
                            }
                        }
                        Row {
                            anchors.right: parent.right
                            anchors.rightMargin: 16
                            anchors.verticalCenter: parent.verticalCenter
                            spacing: 4

                            AIcon {
                                pad: 6
                                size: 16
                                icon: "maximize-2"
                                color: Theme.textMuted
                                hoverFill: "#e2e8f0"
                                name: "Focus " + (line.p?.appName ?? "")
                                enabled: line.p?.address !== Desktop.activeAddress
                                onClicked: app.focusWindow(line.p.address)
                            }
                            AIcon {
                                pad: 6
                                size: 16
                                icon: "minimize-2"
                                color: Theme.textMuted
                                hoverFill: "#e2e8f0"
                                name: "Minimize " + (line.p?.appName ?? "")
                                onClicked: Desktop.act("hide", line.p.address)
                            }
                            AIcon {
                                pad: 6
                                size: 16
                                icon: "x"
                                color: "#e7000b"
                                hoverFill: "#ffe2e2"
                                name: "Close " + (line.p?.appName ?? "")
                                onClicked: app.doomed = line.p
                            }
                        }
                    }
                }
            }
        }

        AText {
            visible: app.processes.some(p => p.shared)
            width: parent.width
            wraps: true
            leftPadding: 16
            rightPadding: 16
            topPadding: 8
            size: 12
            muted: true
            text: "Shared: these apps run inside the shell's own process, so their memory and CPU can't be told apart. The totals above count that process once."
        }
    }

    AModal {
        open: !!app.doomed
        title: "Close window"
        onClosed: app.doomed = null
        footer: [
            AButton {
                text: "Cancel"
                onClicked: app.doomed = null
            },
            AButton {
                variant: "danger"
                text: "Close"
                onClicked: {
                    Desktop.act("close", app.doomed.address);
                    app.doomed = null;
                }
            }
        ]

        AText {
            width: parent.width
            wraps: true
            size: 12
            text: "Close " + (app.doomed?.appName ?? "") + "? Anything unsaved in it may be lost."
        }
    }
}
