pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io

// Processor, memory, disk and the network route. The kernel's own files are read
// in place; a program is started only for what they cannot say.
Singleton {
    id: root

    property real cpu: 0
    property real memory: 0
    property real memoryUsed: 0
    property real memoryTotal: 0
    property real disk: 0
    property real diskFree: 0
    property real uptime: 0
    // "", "wired" or "wifi", and the interface carrying the default route.
    property string link: ""
    property string iface: ""
    property string connection: ""

    property var previous: null

    onIfaceChanged: {
        connection = "";
        if (iface)
            name.running = true;
    }

    FileView {
        id: processor
        path: "/proc/stat"
        onLoaded: {
            const times = text().split("\n")[0].trim().split(/\s+/).slice(1, 9).map(Number);
            const idle = times[3] + times[4];
            const total = times.reduce((sum, n) => sum + n, 0);
            if (root.previous && total > root.previous.total)
                root.cpu = 1 - (idle - root.previous.idle) / (total - root.previous.total);
            root.previous = {
                idle: idle,
                total: total
            };
        }
    }

    FileView {
        id: meminfo
        path: "/proc/meminfo"
        onLoaded: {
            const kib = key => Number(text().match(new RegExp("^" + key + ":\\s+(\\d+)", "m"))?.[1] ?? 0);
            const total = kib("MemTotal");
            const used = total - kib("MemAvailable");
            root.memoryTotal = total / 1048576;
            root.memoryUsed = used / 1048576;
            root.memory = total > 0 ? used / total : 0;
        }
    }

    FileView {
        id: clock
        path: "/proc/uptime"
        onLoaded: root.uptime = Number(text().split(" ")[0])
    }

    FileView {
        id: routes
        path: "/proc/net/route"
        onLoaded: {
            const carried = text().split("\n").map(line => line.split(/\s+/)).find(field => field[1] === "00000000");
            const via = carried?.[0] ?? "";
            if (via)
                radios.reload();
            root.link = !via ? "" : radios.text().includes(via + ":") ? "wifi" : "wired";
            root.iface = via;
        }
    }

    // The wireless interfaces; absent where there is no radio at all.
    FileView {
        id: radios
        path: "/proc/net/wireless"
        blockLoading: true
        printErrors: false
    }

    Timer {
        interval: 2000
        running: true
        repeat: true
        onTriggered: {
            processor.reload();
            meminfo.reload();
            clock.reload();
            routes.reload();
        }
    }

    Process {
        id: room
        command: ["df", "-kP", "/"]
        stdout: StdioCollector {
            onStreamFinished: {
                const field = text.trim().split("\n").pop().split(/\s+/);
                root.diskFree = Number(field[3]) / 1048576;
                root.disk = 1 - Number(field[3]) / Number(field[1]);
            }
        }
    }

    // The connection's name, where NetworkManager runs: usually the Wi-Fi network.
    Process {
        id: name
        command: ["nmcli", "-g", "GENERAL.CONNECTION", "device", "show", root.iface]
        stdout: StdioCollector {
            onStreamFinished: root.connection = text.trim()
        }
    }

    Timer {
        interval: 60000
        running: true
        repeat: true
        triggeredOnStart: true
        onTriggered: {
            room.running = true;
            if (root.iface)
                name.running = true;
        }
    }
}
