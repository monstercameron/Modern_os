pragma Singleton

import QtQuick
import Quickshell

// The endless little things, the breathing lights and the live pictures, redraw
// the whole screen each time they move. Without a GPU that takes most of the
// machine, so keep-running.sh says when it is so and they move less often.
Singleton {
    id: root

    readonly property bool software: Quickshell.env("MODERN_SOFTWARE") === "1"

    // One clock for the breathing lights, so that they change on the same frame.
    property real now

    Timer {
        interval: root.software ? 160 : 50
        repeat: true
        running: Ui.startOpen
        triggeredOnStart: true
        onTriggered: root.now = Date.now()
    }

    // 1 down to `low` and back, once in `period` ms.
    function breathe(period, low) {
        return low + (1 - low) * (1 + Math.cos(2 * Math.PI * (now % period) / period)) / 2;
    }
}
