pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Hyprland

// What Settings keeps besides the theme, and the Settings window itself.
Singleton {
    id: root

    readonly property var defaults: ({
            showLabels: true,
            compactMode: false,
            notifications: true,
            showPreviews: true,
            doNotDisturb: false,
            demoNotifications: false,
            focusFollowsMouse: true,
            idleDim: 240,
            idleLock: 300,
            idleOff: 360,
            section: "Personalization"
        })
    property var saved: load()

    readonly property bool showLabels: saved.showLabels
    readonly property bool compactMode: saved.compactMode
    readonly property bool notifications: saved.notifications
    readonly property bool showPreviews: saved.showPreviews
    readonly property bool doNotDisturb: saved.doNotDisturb
    readonly property bool demoNotifications: saved.demoNotifications
    readonly property bool focusFollowsMouse: saved.focusFollowsMouse
    readonly property string section: saved.section

    property bool windowOpen: false

    function load() {
        let kept = {};
        try {
            kept = JSON.parse(file.text());
        } catch (error) {}
        return Object.assign({}, defaults, kept);
    }

    function set(key, value) {
        const next = Object.assign({}, saved);
        next[key] = value;
        saved = next;
        file.setText(JSON.stringify(next, null, 2) + "\n");
    }

    function put(all) {
        saved = Object.assign({}, defaults, all);
        file.setText(JSON.stringify(saved, null, 2) + "\n");
    }

    // Opens Settings, on `section` if one is named, or brings it forward. A new
    // window starts on the first page a new one has in the prototype.
    function open(section) {
        const window = Desktop.windows.find(w => w.class === "org.quickshell" && w.title === "Settings");
        if (section || !window)
            set("section", section || defaults.section);
        Ui.closePopovers();
        Ui.closeStart();
        if (window) {
            Desktop.show(window);
            return;
        }
        windowOpen = true;
    }

    // Everything back as it was first, theme and start screen included.
    function reset() {
        put({
            section: section
        });
        Theme.resetTheme();
        Apps.reset();
    }

    function follow() {
        Desktop.lua("if modern.follow then modern.follow(" + focusFollowsMouse + ") end");
    }

    onFocusFollowsMouseChanged: follow()
    Component.onCompleted: follow()

    FileView {
        id: file
        path: Quickshell.statePath("prefs.json")
        blockLoading: true
        atomicWrites: true
        printErrors: false
    }

    Connections {
        target: Hyprland

        function onRawEvent(event) {
            if (event.name === "configreloaded")
                root.follow();
        }
    }
}
