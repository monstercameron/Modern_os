pragma ComponentBehavior: Bound

import QtQuick
import Quickshell.Io
import qs.services
import qs.components
import qs.apps
import qs.apps.ui

// The machine's own load and the windows that are open.
AppFrame {
    id: app

    property var cpu: Array(48).fill(0)
    property var mem: Array(48).fill(0)
    property bool paused: false
    property real usedMb: 0
    property var before: null
    readonly property var windows: Desktop.windows.filter(w => w.address !== Desktop.mark)
    readonly property int nowCpu: cpu[47]
    readonly property int nowMem: mem[47]

    function sample() {
        stat.reload();
        memory.reload();
        const parts = stat.text().split("\n")[0].trim().split(/\s+/).slice(1).map(Number);
        const idle = parts[3] + parts[4];
        const total = parts.slice(0, 8).reduce((a, b) => a + b, 0);
        const busy = before && total > before.total ? Math.round(100 * (1 - (idle - before.idle) / (total - before.total))) : 0;
        before = {
            idle: idle,
            total: total
        };
        const read = key => Number(memory.text().match(new RegExp("^" + key + ":\\s+(\\d+)", "m"))?.[1] ?? 0);
        const all = read("MemTotal"), used = all - read("MemAvailable");
        usedMb = used / 1024;
        cpu = cpu.slice(1).concat([Math.max(0, Math.min(100, busy))]);
        mem = mem.slice(1).concat([all ? Math.round(used / all * 100) : 0]);
    }

    function appName(w) {
        return AppStore.appOf(w)?.name ?? (w.title || w.class);
    }

    function ask(t) {
        const q = t.toLowerCase();
        if (/pause|freeze/.test(q)) {
            paused = true;
            return "Sampling paused.";
        }
        if (/resume|start/.test(q)) {
            paused = false;
            return "Sampling resumed.";
        }
        if (/running|window/.test(q))
            return windows.length ? windows.map(w => "- " + appName(w) + " (workspace " + w.workspace.id + (w.floating ? ", floating" : "") + (w.workspace.id < 0 ? ", minimized" : "") + ")").join("\n") : "No windows open.";
        if (/cpu|load|memory/.test(q))
            return "CPU " + nowCpu + "%, memory " + nowMem + "%, " + windows.length + " windows.";
        return null;
    }

    FileView {
        id: stat
        path: "/proc/stat"
        blockLoading: true
    }
    FileView {
        id: memory
        path: "/proc/meminfo"
        blockLoading: true
    }
    Timer {
        interval: 850
        repeat: true
        running: !app.paused
        triggeredOnStart: true
        onTriggered: app.sample()
    }

    title: "Activity Monitor"
    subtitle: windows.length + " windows · CPU " + nowCpu + "%" + (paused ? " · paused" : "")
    consoleSpec: ({
            intro: "Activity console. Ask about load, or what is running.",
            suggestions: ["what is running?", "cpu", "pause sampling"],
            handler: t => app.ask(t)
        })
    widget: ({
            cpu: nowCpu,
            mem: nowMem,
            windows: windows.length,
            samples: cpu.slice(-24),
            paused: paused
        })

    toolbar: [
        AButton {
            compact: true
            active: app.paused
            icon: app.paused ? "play" : "pause"
            text: app.paused ? "Resume" : "Pause"
            onClicked: app.paused = !app.paused
        }
    ]

    APane {
        anchors.fill: parent

        AStats {
            AStat {
                width: parent.cell
                label: "CPU"
                value: app.nowCpu + "%"
                hint: "peak " + Math.max(...app.cpu) + "%"
            }
            AStat {
                width: parent.cell
                label: "Memory"
                value: app.nowMem + "%"
                hint: Math.round(app.usedMb) + " MB"
            }
            AStat {
                width: parent.cell
                label: "Windows"
                value: app.windows.length
                hint: app.windows.filter(w => w.floating).length + " floating"
            }
        }

        ACard {
            width: parent.width
            pad: 12

            Column {
                width: parent.width

                ASection {
                    text: "CPU"
                    note: "48 samples"
                }
                ASparkline {
                    height: 48
                    values: app.cpu
                    tone: app.nowCpu > 70 ? "danger" : "accent"
                }
            }
        }

        ACard {
            width: parent.width
            pad: 12

            Column {
                width: parent.width

                ASection {
                    text: "Memory"
                }
                ASparkline {
                    height: 38
                    values: app.mem
                    tone: "success"
                }
            }
        }

        ACard {
            width: parent.width
            pad: 12

            Column {
                width: parent.width

                ASection {
                    text: "Open windows"
                }
                AText {
                    visible: app.windows.length === 0
                    text: "Nothing running."
                    size: 12
                    muted: true
                }
                Repeater {
                    model: app.windows

                    Item {
                        id: line
                        required property var modelData
                        width: parent.width
                        height: 27

                        AText {
                            anchors.verticalCenter: parent.verticalCenter
                            width: parent.width - tags.width - 8
                            text: app.appName(line.modelData)
                            size: 12
                        }
                        Row {
                            id: tags
                            anchors.right: parent.right
                            anchors.verticalCenter: parent.verticalCenter
                            spacing: 8

                            AText {
                                anchors.verticalCenter: parent.verticalCenter
                                visible: !app.tiny
                                text: line.modelData.address.slice(-8)
                                size: 10
                                mono: true
                                muted: true
                            }
                            ATag {
                                text: line.modelData.workspace.id < 0 ? "hidden" : "ws " + line.modelData.workspace.id
                            }
                            ATag {
                                tone: line.modelData.floating ? "accent" : "default"
                                text: line.modelData.floating ? "floating" : "tiled"
                            }
                        }
                    }
                }
            }
        }
    }
}
