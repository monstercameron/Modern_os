pragma Singleton

import QtQuick
import Quickshell

// Which of the shell's surfaces is up. One at a time.
Singleton {
    id: root

    property bool startOpen: false
    property bool keysOpen: false
    property bool hiddenOpen: false
    property bool panelOpen: false // notifications and quick settings
    property bool themeOpen: false
    property bool agentOpen: false
    property string about // the window whose About box is up
    // Where Super+F6 has put the keyboard: "", "bar", "desktop" or "chip".
    property string region
    onStartOpenChanged: if (startOpen) region = "" // the start screen takes the keyboard

    function cycle(step, chip) {
        const ring = chip ? ["bar", "desktop", "chip"] : ["bar", "desktop"];
        let at = ring.indexOf(region);
        if (at < 0)
            at = step > 0 ? -1 : 0;
        region = ring[((at + step) % ring.length + ring.length) % ring.length];
    }
    readonly property bool doNotDisturb: Prefs.doNotDisturb
    // The snapshot dialog: { kind: "add" } or { kind: "rename", roomId }.
    property var snapshotAsk: null
    signal saveAsked
    // Something was opened from `from`, a rectangle on the screen.
    signal launched(var tile, var from, var slot)

    function askSave() {
        closePopovers();
        saveAsked();
    }
    // Set by a Ctrl-launch: the window that follows must not shut the start screen.
    property bool keepStart: false
    // The newest window opened behind the start screen. The prototype has it
    // focused already; the keyboard is the start screen's until it goes.
    property string behind: ""

    function closePopovers() {
        panelOpen = false;
        themeOpen = false;
        agentOpen = false;
    }

    function togglePanel() {
        const open = !panelOpen;
        closePopovers();
        panelOpen = open;
    }

    function toggleTheme() {
        const open = !themeOpen;
        closePopovers();
        themeOpen = open;
    }

    function toggleAgent() {
        const open = !agentOpen;
        closePopovers();
        agentOpen = open;
    }

    // The start screen is on the monitor in use: the others show their own
    // desktops as if it were shut.
    function startOn(monitor) {
        return startOpen && !!monitor && monitor.name === Desktop.focusedMonitor?.name;
    }

    function openStart() {
        closePopovers();
        keysOpen = false;
        hiddenOpen = false;
        startOpen = true;
    }

    function closeStart() {
        startOpen = false;
        keepStart = false;
    }

    function toggleStart() {
        if (startOpen)
            closeStart();
        else
            openStart();
    }

    // Super held alone for a moment (the prototype's 900ms) shows the key list
    // until it is let go.
    property bool keysHeld: false

    property Timer keysHold: Timer {
        interval: 900
        onTriggered: root.keysHeld = true
    }

    function holdKeys(down) {
        if (down) {
            keysHold.restart();
        } else {
            keysHold.stop();
            keysHeld = false;
        }
    }

    function toggleKeys() {
        hiddenOpen = false;
        keysOpen = !keysOpen;
    }

    function toggleHidden() {
        keysOpen = false;
        hiddenOpen = !hiddenOpen;
    }
}
