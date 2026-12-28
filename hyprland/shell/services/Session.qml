pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io

// The desktop comes back as it was after a restart (the prototype's
// features/session): which apps were on which desktop, how they were tiled and
// any focus view. What the apps were showing is theirs to keep.
Singleton {
    id: root

    readonly property string instance: Quickshell.env("HYPRLAND_INSTANCE_SIGNATURE") ?? ""
    // Whether the last session has been dealt with: nothing is saved before it.
    property bool ready: false
    property var kept: null
    property string written: ""
    property real since: 0 // when the oldest change not yet saved was seen

    function begin() {
        if (ready || !Desktop.loaded)
            return;
        ready = true;
        // Only into a desktop with nothing on it: a restarted shell has its windows.
        if (kept?.desktops && kept.instance !== instance && !Desktop.windows.length)
            Layouts.restoreSession(kept.desktops, kept.current ?? 1);
        else
            touch();
    }

    // Saved once things have settled: a shell that is being shut down with its
    // apps is gone before that, and keeps what was there.
    function touch() {
        if (!ready)
            return;
        since = since || Date.now();
        if (Date.now() - since < 10000)
            save.restart();
        else
            write();
    }

    function write() {
        if (!ready)
            return;
        if (Layouts.restoringSession) {
            save.restart();
            return;
        }
        since = 0;
        save.stop();
        const desktops = {};
        for (let n = 1; n <= 9; n++) {
            const desktop = Layouts.capture(n);
            if (desktop)
                desktops[n] = desktop;
        }
        const text = JSON.stringify({
            instance: instance,
            current: Desktop.workspace <= 9 ? Desktop.workspace : 1,
            desktops: desktops
        }) + "\n";
        if (text === written)
            return;
        written = text;
        file.setText(text);
    }

    // Settings' "Clear Saved Session": every window closes and the shell starts
    // over.
    function clear() {
        ready = false;
        save.stop();
        file.setText("{}\n");
        for (const window of Desktop.windows)
            Desktop.act("close", window.address);
        restart.start();
    }

    Timer {
        id: save
        interval: 1500
        onTriggered: root.write()
    }

    Timer {
        id: restart
        interval: 800
        onTriggered: Quickshell.reload(false)
    }

    Connections {
        target: Desktop

        function onUpdated() {
            if (root.ready)
                root.touch();
            else if (!restart.running)
                root.begin();
        }
    }

    Connections {
        target: FocusView

        function onViewsChanged() {
            root.touch();
        }
    }

    FileView {
        id: file
        path: Apps.stateDir + "/session.json"
        blockLoading: true
        atomicWrites: true
        printErrors: false
    }

    Component.onCompleted: {
        try {
            kept = JSON.parse(file.text());
        } catch (error) {
            kept = null;
        }
        begin();
    }
}
