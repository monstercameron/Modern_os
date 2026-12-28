pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io

// The desktop's key bindings as Hyprland has them: { keys, text }.
Singleton {
    id: root

    property var list: []

    function load() {
        if (!reader.running)
            reader.running = true;
    }

    Process {
        id: reader
        running: true
        command: ["hyprctl", "binds", "-j"]

        stdout: StdioCollector {
            onStreamFinished: {
                const mods = mask => [[64, "Super"], [4, "Ctrl"], [8, "Alt"], [1, "Shift"]].filter(m => mask & m[0]).map(m => m[1]);
                try {
                    root.list = JSON.parse(this.text).filter(b => b.description.includes("|")).map(b => ({
                                keys: mods(b.modmask).concat(b.key.toUpperCase()).join("+"),
                                text: b.description.split("|")[1]
                            }));
                } catch (error) {
                    console.warn("key bindings:", error);
                }
            }
        }
    }
}
