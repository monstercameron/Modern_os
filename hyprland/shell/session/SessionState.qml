pragma Singleton

import QtQuick
import Quickshell
import qs.services

// What the session parts share with the rest of the shell.
Singleton {
    id: root

    property bool powerOpen: false
    // Videos of your own that are playing: they keep the screen awake.
    property int watching: 0

    // Seconds without input; 0 is never.
    readonly property int dimAfter: Prefs.saved.idleDim ?? 240
    readonly property int lockAfter: Prefs.saved.idleLock ?? 300
    readonly property int offAfter: Prefs.saved.idleOff ?? 360

    function script(name, args) {
        Quickshell.execDetached([Quickshell.shellDir + "/session/" + name].concat(args ?? []));
    }

    function lock() {
        Ui.closePopovers();
        powerOpen = false;
        script("lock.sh");
    }

    function power() {
        Ui.closePopovers();
        Ui.closeStart();
        powerOpen = !powerOpen;
    }
}
