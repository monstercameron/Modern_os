pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io

// Whatever you can change in an app's sample content. It outlives the window,
// is shared by two windows of an app and is saved; Settings puts it back.
Singleton {
    id: root

    property var data: load()
    signal wasReset

    function load() {
        try {
            return JSON.parse(file.text()) ?? {};
        } catch (error) {
            return {};
        }
    }

    function value(key, seed) {
        const found = data[key];
        return found === undefined ? seed : found;
    }

    function set(key, next) {
        const all = Object.assign({}, data);
        all[key] = next;
        data = all;
        saving.restart();
    }

    function reset() {
        data = {};
        saving.restart();
        wasReset();
    }

    Timer {
        id: saving
        interval: 300
        onTriggered: file.setText(JSON.stringify(root.data))
    }

    FileView {
        id: file
        path: Quickshell.statePath("example.json")
        blockLoading: true
        printErrors: false
    }
}
