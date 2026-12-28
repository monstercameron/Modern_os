pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Hyprland

// Windows, desktops and monitors as Hyprland reports them, and the actions the
// shell asks of it. Actions live in hyprland.lua so keys and buttons agree.
Singleton {
    id: root

    property var windows: []
    property var monitors: []
    property var spaces: [] // the workspaces, each with the monitor it is on
    property string activeAddress: ""
    property string submap: ""
    property string mark: ""
    property bool loaded: false
    property bool stale: false

    readonly property var focusedMonitor: monitors.find(m => m.focused) ?? monitors[0] ?? null
    readonly property int workspace: focusedMonitor ? focusedMonitor.activeWorkspace.id : 1

    // The screen a monitor is on. A plain loop: `screens.find` goes missing when
    // a binding runs a second time.
    function screenNamed(name) {
        const screens = Quickshell.screens;
        for (let i = 0; i < screens.length; i++)
            if (screens[i].name === name)
                return screens[i];
        return screens[0];
    }
    readonly property var activeWindow: windows.find(w => w.address === activeAddress) ?? null
    // The latest hidden first: a hidden window cannot take focus.
    readonly property var hidden: windows.filter(w => isHidden(w)).sort((a, b) => a.focusHistoryID - b.focusHistoryID)

    signal updated

    function isHidden(window) {
        return window.workspace.name.startsWith("special:hidden-");
    }

    // The desktop a window belongs to, hidden, held in a drag, or neither.
    function home(window) {
        const name = window.workspace.name;
        return isHidden(window) || name.startsWith("special:held-") ? Number(name.split("-").pop()) : window.workspace.id;
    }

    // A desktop's windows, hidden ones included, in the order they were opened.
    function windowsOn(desktop) {
        return windows.filter(w => home(w) === desktop).sort((a, b) => String(a.stableId).localeCompare(String(b.stableId)));
    }

    // Where a desktop is shown; one that does not exist yet opens on the
    // monitor in use.
    function monitorOf(desktop) {
        const space = spaces.find(s => s.id === desktop);
        return (space && monitors.find(m => m.id === space.monitorID)) ?? focusedMonitor;
    }

    function monitorFor(screenName) {
        return monitors.find(m => m.name === screenName) ?? focusedMonitor;
    }

    function lua(code) {
        Quickshell.execDetached(["hyprctl", "eval", code]);
    }

    function dispatch(dispatcher) {
        lua("hl.dispatch(" + dispatcher + ")");
    }

    // Run one of the window actions of hyprland.lua on the window at `address`.
    function act(name, address) {
        lua("modern." + name + "(" + (address ? "'" + address + "'" : "") + ")");
    }

    function send(desktop, address) {
        lua("modern.send(" + desktop + ", '" + address + "')");
    }

    function goTo(desktop) {
        dispatch("hl.dsp.focus({ workspace = " + desktop + " })");
    }

    // Brings a window to the user, wherever it is. Unlike the taskbar's press,
    // it never puts the window away.
    function show(window) {
        if (isHidden(window)) {
            act("unhide", window.address);
            return;
        }
        if (home(window) !== workspace)
            goTo(home(window));
        act("raise", window.address);
    }

    function launch(command, inTerminal) {
        Quickshell.execDetached(inTerminal ? ["foot"].concat(command) : command);
    }

    function refresh() {
        if (query.running)
            stale = true;
        else
            query.running = true;
    }

    function apply(text) {
        let state;
        try {
            state = JSON.parse(text);
        } catch (error) {
            console.warn("could not read Hyprland's state:", error);
            return;
        }
        const mapped = state.clients.filter(w => w.mapped);
        // The stand-in of something being placed is a window to the focus view only.
        mark = mapped.find(w => w.class === "org.quickshell" && w.title === "modern-placing")?.address ?? "";
        windows = FocusView.adopt(Placer.inView ? mapped : mapped.filter(w => w.address !== mark));
        monitors = state.monitors;
        spaces = state.spaces;
        activeAddress = state.active.address ?? "";
        loaded = true;
        updated();
    }

    Process {
        id: query
        command: ["sh", "-c", "printf '{\"clients\":'; hyprctl -j clients; printf ',\"active\":'; hyprctl -j activewindow;"
            + " printf ',\"monitors\":'; hyprctl -j monitors;"
            + " printf ',\"spaces\":'; hyprctl -j workspaces; printf '}'"]
        stdout: StdioCollector {
            onStreamFinished: root.apply(text)
        }
        onExited: {
            if (root.stale) {
                root.stale = false;
                debounce.start();
            }
        }
    }

    Timer {
        id: debounce
        interval: 30
        onTriggered: root.refresh()
    }

    Connections {
        target: Hyprland

        function onRawEvent(event) {
            if (event.name === "submap")
                root.submap = event.data;
            debounce.start();
        }
    }

    Component.onCompleted: refresh()
}
