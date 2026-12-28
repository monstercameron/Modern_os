pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Io
import qs.services
import qs.components
import qs.apps
import qs.apps.ui

// The machine's own volumes. Verify reads through one; it repairs nothing.
AppFrame {
    id: app

    property var volumes: [
        {
            name: "System",
            mount: "/",
            total: 0,
            used: 0,
            free: 0,
            fs: ""
        }
    ]
    property string selected: "System"
    property int scan: -1
    property int bad: 0
    property var sizes: ({}) // mount -> { apps, documents, media } in bytes
    readonly property var vol: volumes.find(v => v.name === selected) ?? volumes[0]
    readonly property bool scanning: scan >= 0 && scan < 100

    readonly property var breakdown: {
        const s = sizes[vol.mount];
        const used = vol.used || 1;
        const apps = s?.apps ?? 0, documents = s?.documents ?? 0, media = s?.media ?? 0;
        return [
            {
                label: "Apps",
                bytes: apps,
                pct: apps / used,
                tone: Theme.accent
            },
            {
                label: "Documents",
                bytes: documents,
                pct: documents / used,
                tone: Theme.success
            },
            {
                label: "Media",
                bytes: media,
                pct: media / used,
                tone: Theme.danger
            },
            {
                label: "System",
                bytes: Math.max(0, used - apps - documents - media),
                pct: Math.max(0, used - apps - documents - media) / used,
                tone: Theme.textMuted
            }
        ];
    }

    function gb(bytes) {
        const g = bytes / 1e9;
        return (g < 10 ? g.toFixed(1) : Math.round(g)) + " GB";
    }

    function measure() {
        if (sizes[vol.mount] || sizer.running || !vol.total)
            return;
        sizer.mount = vol.mount;
        sizer.running = true;
    }

    function runScan() {
        if (scanning)
            return;
        scan = 0;
        bad = 0;
        verifier.command = ["python3", Quickshell.shellDir + "/apps/verify.py", vol.mount];
        verifier.running = true;
    }

    function choose(name) {
        selected = name;
        verifier.running = false;
        scan = -1;
        measure();
    }

    function ask(t) {
        const q = t.toLowerCase();
        if (/verify|scan|check/.test(q)) {
            runScan();
            return "Verifying " + vol.name + "…";
        }
        if (/free/.test(q))
            return volumes.map(v => v.name + ": " + gb(v.free) + " free of " + gb(v.total)).join("\n");
        if (/full/.test(q)) {
            const worst = volumes.slice().sort((a, b) => b.used / b.total - a.used / a.total)[0];
            return worst.name + " is " + Math.round(worst.used / worst.total * 100) + "% full.";
        }
        const hit = volumes.find(v => q.includes(v.name.toLowerCase()));
        if (hit) {
            choose(hit.name);
            return hit.name + ": " + gb(hit.used) + " used of " + gb(hit.total) + " (" + hit.fs + ").";
        }
        return null;
    }

    Process {
        running: true
        command: ["df", "-PT", "-B1", "-x", "tmpfs", "-x", "devtmpfs", "-x", "efivarfs", "-x", "overlay", "-x", "9p", "-x", "squashfs"]
        stdout: StdioCollector {
            onStreamFinished: {
                const seen = new Set();
                const out = [];
                for (const line of this.text.split("\n").slice(1).filter(Boolean)) {
                    const f = line.split(/\s+/);
                    const mount = f.slice(6).join(" ");
                    if (seen.has(f[0]))
                        continue;
                    seen.add(f[0]);
                    out.push({
                        name: mount === "/" ? "System" : mount.slice(mount.lastIndexOf("/") + 1),
                        mount: mount,
                        fs: f[1],
                        total: Number(f[2]),
                        used: Number(f[3]),
                        free: Number(f[4])
                    });
                }
                if (out.length) {
                    app.volumes = out.sort((a, b) => (b.mount === "/") - (a.mount === "/"));
                    if (!out.some(v => v.name === app.selected))
                        app.selected = out[0].name;
                    app.measure();
                }
            }
        }
    }
    Process {
        id: sizer
        property string mount
        command: ["sh", "-c", "s() { nice timeout 40 du -scxB1 \"$@\" 2>/dev/null | tail -n1 | cut -f1; }; m=$1; if [ \"$m\" = / ]; then echo apps $(s /usr /opt); else echo apps 0; fi; on() { for d in \"$@\"; do [ -d \"$d\" ] && [ \"$(stat -c %d \"$d\")\" = \"$(stat -c %d \"$m\")\" ] && echo \"$d\"; done; }; d=$(on \"$HOME/Documents\" \"$HOME/Desktop\" \"$HOME/Downloads\"); echo documents $([ -n \"$d\" ] && s $d || echo 0); d=$(on \"$HOME/Music\" \"$HOME/Pictures\" \"$HOME/Videos\"); echo media $([ -n \"$d\" ] && s $d || echo 0)", "sh", mount]
        stdout: StdioCollector {
            onStreamFinished: {
                const found = {};
                for (const line of this.text.split("\n").filter(Boolean)) {
                    const [key, bytes] = line.split(" ");
                    found[key] = Number(bytes) || 0;
                }
                const next = Object.assign({}, app.sizes);
                next[sizer.mount] = found;
                app.sizes = next;
                Qt.callLater(app.measure);
            }
        }
    }
    Process {
        id: verifier
        stdout: SplitParser {
            onRead: line => {
                if (line.startsWith("done")) {
                    app.bad = Number(line.split(" ")[1]);
                    app.scan = 100;
                } else {
                    app.scan = Number(line);
                }
            }
        }
    }

    title: "Disk Utility"
    subtitle: volumes.length + " volume" + (volumes.length === 1 ? "" : "s") + " · " + vol.name + " selected"
    consoleSpec: ({
            intro: "Disk console. Ask about space, or run a verify.",
            suggestions: ["how much free space?", "which volume is fullest?", "verify"],
            handler: t => app.ask(t)
        })
    widget: ({
            name: vol.name,
            total: Math.round(vol.total / 1e9),
            used: Math.round(vol.used / 1e9),
            scan: scan < 0 ? null : scan,
            parts: breakdown.map((b, i) => ({
                        width: b.pct * (vol.used / (vol.total || 1)) * 100,
                        shade: 1 - i * 0.22
                    }))
        })

    toolbar: [
        AButton {
            compact: true
            primary: true
            variant: "accent"
            text: app.scanning ? "Scanning " + app.scan + "%" : "Verify"
            enabled: !app.scanning
            onClicked: app.runScan()
        }
    ]

    sidebar: Component {
        ASidebar {
            Repeater {
                model: app.volumes

                ARow {
                    id: row
                    required property var modelData
                    selected: modelData.name === app.selected
                    name: modelData.name
                    onClicked: app.choose(modelData.name)

                    Column {
                        width: parent.width

                        AText {
                            width: parent.width
                            text: row.modelData.name
                            size: 12
                        }
                        AText {
                            text: app.gb(row.modelData.total) + " · " + row.modelData.fs
                            line: 19.5
                            size: 10
                            muted: true
                        }
                        Item {
                            width: 1
                            height: 4
                        }
                        AMeter {
                            value: row.modelData.used
                            max: row.modelData.total || 1
                            tone: row.modelData.used / (row.modelData.total || 1) > 0.8 ? "danger" : "accent"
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
                label: "Capacity"
                value: app.gb(app.vol.total)
            }
            AStat {
                width: parent.cell
                label: "Used"
                value: app.gb(app.vol.used)
                hint: Math.round(app.vol.used / (app.vol.total || 1) * 100) + "%"
            }
            AStat {
                width: parent.cell
                label: "Free"
                value: app.gb(app.vol.free)
            }
        }

        ACard {
            width: parent.width
            pad: 12

            Column {
                width: parent.width

                ASection {
                    text: app.vol.name + " — what is on it"
                }
                Rectangle {
                    width: parent.width
                    height: 12
                    color: Theme.surfaceAlt
                    radius: Theme.radius.control
                    clip: true

                    Row {
                        Repeater {
                            model: app.breakdown

                            Rectangle {
                                required property var modelData
                                width: parent.parent.width * modelData.pct * (app.vol.used / (app.vol.total || 1))
                                height: 12
                                color: modelData.tone
                            }
                        }
                    }
                }
                Item {
                    width: 1
                    height: 8
                }
                Flow {
                    width: parent.width
                    spacing: 16

                    Repeater {
                        model: app.breakdown

                        Row {
                            id: part
                            required property var modelData
                            spacing: 6

                            Rectangle {
                                anchors.verticalCenter: parent.verticalCenter
                                width: 8
                                height: 8
                                color: part.modelData.tone
                            }
                            AText {
                                text: part.modelData.label
                                size: 11
                            }
                            AText {
                                text: app.sizes[app.vol.mount] ? app.gb(part.modelData.bytes) : "…"
                                size: 11
                                muted: true
                            }
                        }
                    }
                }
            }
        }

        ACard {
            visible: app.scan >= 0
            width: parent.width
            pad: 12

            Column {
                width: parent.width

                ASection {
                    text: app.scan >= 100 ? "Verification complete" : "Verifying"
                }
                AMeter {
                    value: app.scan
                    tone: app.scan >= 100 ? "success" : "accent"
                }
                Item {
                    width: 1
                    height: 4
                }
                AText {
                    width: parent.width
                    wraps: true
                    size: 11
                    muted: true
                    text: app.scan < 100 ? "Checking structures… " + app.scan + "%" : app.bad ? app.bad + " entries could not be read." : "No errors found on this volume."
                }
            }
        }
    }
}
