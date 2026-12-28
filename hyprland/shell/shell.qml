//@ pragma UseQApplication
//@ pragma Env QSG_DISTANCEFIELD_ANTIALIASING=gray
// UseQApplication: tray icons need it for their menus.
// Text is smoothed in grey, as the prototype's is: left alone, Qt takes the
// screen's subpixel order and draws coloured fringes.

import QtQml
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Hyprland
import qs.services
import qs.apps
import qs.bar
import qs.start
import qs.overlays
import qs.session

ShellRoot {
    id: shell

    // The desktop in use and how many windows showed on it, at the last look.
    property int lastDesktop: 0
    property var lastShown: []

    Variants {
        model: Quickshell.screens

        Bar {}
    }

    Variants {
        model: Quickshell.screens

        SnapOverlay {}
    }

    Variants {
        model: Quickshell.screens

        TileDrag {}
    }

    Variants {
        model: Quickshell.screens

        FocusTiles {}
    }

    LayoutDialog {}
    AgentOverlay {}

    Variants {
        model: Consoles.openList

        ConsoleDrawer {}
    }
    LazyLoader {
        active: Agent.windowOpen

        AgentWindow {}
    }

    LazyLoader {
        active: Prefs.windowOpen

        SettingsWindow {}
    }

    // The prototype's apps.
    AppWindows {}

    // Kept open all along: a window that mapped during a drag would take the
    // pointer from the start screen.
    PlaceWindow {}

    LayoutNotice {}

    SnapshotDialog {}

    LayerZoom {}

    Instantiator {
        model: Rooms.list

        delegate: SnapshotWindow {}
    }

    Variants {
        model: Quickshell.screens

        HiddenChip {}
    }

    Variants {
        model: Quickshell.screens

        EmptyHint {}
    }

    Start {}
    // Lock, idle, password prompts, power, levels: session/.
    SessionParts {}
    KeyList {}
    AboutDialog {}
    HiddenPicker {}
    ResizeBar {}
    SplitHint {}
    ThemePopover {}
    NotificationPanel {}
    Toast {}
    Launching {}

    // The last session comes back, and this one is kept.
    readonly property bool sessionKept: Session.ready

    // An empty desktop shows the start screen, as the prototype's does; a new
    // window or a desktop with windows on it puts it away.
    Connections {
        target: Desktop

        function onUpdated() {
            const desktop = Desktop.workspace;
            // Not the stand-in of something being placed: the focus view counts it.
            const shown = Desktop.windows.filter(w => w.workspace.id === desktop && w.address !== Desktop.mark).map(w => w.address);
            if (desktop !== shell.lastDesktop) {
                // Nothing comes up over a window that is being carried there.
                if (shown.length === 0 && !Frames.drag)
                    Ui.openStart();
                else
                    Ui.closeStart();
            } else if (shown.length === 0 && shell.lastShown.length > 0 && !Frames.drag) {
                Ui.openStart();
            } else if (shown.some(a => !shell.lastShown.includes(a))) {
                if (!Ui.keepStart)
                    Ui.closeStart();
                else if (Ui.startOpen)
                    Ui.behind = shown.filter(a => !shell.lastShown.includes(a)).pop();
            }
            shell.lastDesktop = desktop;
            shell.lastShown = shown;
        }
    }

    // Once the start screen has let go of the keyboard, what was opened behind
    // it takes it.
    Timer {
        id: takeUp
        interval: 80
        onTriggered: {
            const window = Desktop.windows.find(w => w.address === Ui.behind);
            Ui.behind = "";
            if (window && window.workspace.id === Desktop.workspace)
                Desktop.act("raise", window.address);
        }
    }

    Connections {
        target: Ui

        function onStartOpenChanged() {
            if (!Ui.startOpen && Ui.behind)
                takeUp.restart();
        }
    }

    // Keys reach the shell through these; hyprland.lua binds them.
    GlobalShortcut {
        appid: "modern"
        name: "start"
        description: "Start screen"
        onPressed: Ui.toggleStart()
    }

    Connections {
        target: Ui

        function onRegionChanged() {
            Desktop.lua("modern.chrome_keys(" + (Ui.region === "desktop") + ")");
        }
    }

    function cycleRegion(step) {
        const desktop = Desktop.workspace;
        const chip = !Ui.startOpen && !FocusView.views[desktop] && Desktop.hidden.some(w => Desktop.home(w) === desktop);
        Ui.cycle(step, chip);
    }

    GlobalShortcut {
        appid: "modern"
        name: "taskmgr"
        description: "Task Manager"
        onPressed: AppStore.open("taskmgr")
    }

    GlobalShortcut {
        appid: "modern"
        name: "region"
        description: "Taskbar, then desktop"
        onPressed: shell.cycleRegion(1)
    }

    GlobalShortcut {
        appid: "modern"
        name: "regionback"
        description: "Taskbar, then desktop, backwards"
        onPressed: shell.cycleRegion(-1)
    }

    GlobalShortcut {
        appid: "modern"
        name: "keys"
        description: "Key list"
        onPressed: Ui.toggleKeys()
    }

    GlobalShortcut {
        appid: "modern"
        name: "up"
        description: "Up a layer"
        onPressed: Rooms.up()
    }

    GlobalShortcut {
        appid: "modern"
        name: "agent"
        description: "Desktop agent"
        onPressed: Agent.openWindow()
    }

    GlobalShortcut {
        appid: "modern"
        name: "console"
        description: "App console"
        onPressed: Consoles.toggle(Desktop.activeAddress)
    }

    GlobalShortcut {
        appid: "modern"
        name: "save"
        description: "Save layout"
        onPressed: Ui.askSave()
    }

    GlobalShortcut {
        appid: "modern"
        name: "reset"
        description: "Reset every setting"
        onPressed: Prefs.reset()
    }

    GlobalShortcut {
        appid: "modern"
        name: "hidden"
        description: "Pick a hidden window"
        onPressed: Ui.toggleHidden()
    }

    // The same for scripts: quickshell ipc -p <this folder> call shell start
    IpcHandler {
        target: "shell"

        function start(): void {
            Ui.toggleStart();
        }

        function settings(section: string): void {
            Prefs.open(section);
        }

        function keys(): void {
            Ui.toggleKeys();
        }

        function hidden(): void {
            Ui.toggleHidden();
        }

        function app(id: string): void {
            AppStore.open(id);
        }

        function closeApps(): void {
            AppStore.closeAll();
        }

        // Close the apps and put their example data back, for scripted checks.
        function resetApps(): void {
            AppStore.closeAll();
            Example.reset();
        }
    }
}
