pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io

// Processor, memory, disk and the network route, read from the kernel.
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

    readonly property string script: "head -n1 /proc/stat; grep -E '^(MemTotal|MemAvailable):' /proc/meminfo;"
        + " df -kP / | tail -n1 | awk '{print \"Disk:\", $2, $4}'; awk '{print \"Uptime:\", $1}' /proc/uptime;"
        + " i=$(awk '$2==\"00000000\"{print $1; exit}' /proc/net/route);"
        + " [ -n \"$i\" ] && { [ -d \"/sys/class/net/$i/wireless\" ] && echo \"Net: wifi $i\" || echo \"Net: wired $i\";"
        // The connection's name, where NetworkManager runs: usually the Wi-Fi network.
        + " n=$(nmcli -g GENERAL.CONNECTION device show \"$i\" 2>/dev/null) && echo \"Name: $n\"; }; true"

    function apply(text) {
        const values = {};
        let route = ["", ""];
        let name = "";
        for (const line of text.split("\n")) {
            if (line.startsWith("Name: ")) {
                name = line.slice(6).trim();
                continue;
            }
            const parts = line.trim().split(/\s+/);
            if (parts[0] === "cpu") {
                const times = parts.slice(1, 9).map(Number);
                const idle = times[3] + times[4];
                const total = times.reduce((sum, n) => sum + n, 0);
                if (previous && total > previous.total)
                    cpu = 1 - (idle - previous.idle) / (total - previous.total);
                previous = {
                    idle: idle,
                    total: total
                };
            } else if (parts[0] === "Net:") {
                route = [parts[1], parts[2]];
            } else if (parts[0] === "Disk:") {
                diskFree = Number(parts[2]) / 1048576;
                disk = 1 - Number(parts[2]) / Number(parts[1]);
            } else {
                values[parts[0]] = Number(parts[1]);
            }
        }
        memoryTotal = values["MemTotal:"] / 1048576;
        memoryUsed = (values["MemTotal:"] - values["MemAvailable:"]) / 1048576;
        memory = memoryTotal > 0 ? memoryUsed / memoryTotal : 0;
        uptime = values["Uptime:"] ?? 0;
        link = route[0];
        iface = route[1];
        connection = name;
    }

    Process {
        id: query
        command: ["sh", "-c", root.script]
        stdout: StdioCollector {
            onStreamFinished: root.apply(text)
        }
    }

    Timer {
        interval: 2000
        running: true
        repeat: true
        triggeredOnStart: true
        onTriggered: query.running = true
    }
}
