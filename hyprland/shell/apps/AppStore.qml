pragma Singleton

import QtQuick
import Quickshell
import qs.services

// The prototype's own apps: the registry, the windows that are open, the quick
// actions waiting for them and what each publishes for its console and its
// small face.
Singleton {
    // The demo's font-mono stack resolves to this; the shell's own mono differs.
    readonly property string mono: "Liberation Mono"

    id: root

    // In the prototype's order. Settings and Agent are the shell's own windows.
    readonly property var apps: [
        app("terminal", "Terminal", "terminal", "zinc", "1x1"),
        app("browser", "Browser", "globe", "sky", "2x1"),
        app("settings", "Settings", "settings", "neutral", "1x1", true),
        app("text", "Text", "file-text", "amber", "1x2"),
        app("voice", "Voice", "mic", "rose", "1x1", true),
        app("music", "Music", "music", "purple", "2x1", true),
        app("video", "Video", "video", "teal", "1x1"),
        app("files", "Files", "folder", "indigo", "1x2"),
        app("messages", "Messages", "message-square", "cyan", "1x1", true),
        app("email", "Email", "mail", "red", "1x1"),
        app("calendar", "Calendar", "calendar", "blue", "1x1", true),
        app("notes", "Notes", "sticky-note", "yellow", "1x1"),
        app("tasks", "Tasks", "square-check-big", "green", "1x1", true),
        app("calculator", "Calculator", "calculator", "gray", "1x1"),
        app("pdf", "PDF", "file-type", "crimson", "1x1"),
        app("photos", "Photos", "image", "pink", "2x1", true),
        app("camera", "Camera", "camera", "slate", "1x1", true),
        app("recorder", "Recorder", "mic", "orange", "1x1"),
        app("podcast", "Podcast", "podcast", "violet", "1x1", true),
        app("activity", "Activity Monitor", "activity", "green", "1x1", true),
        app("taskmgr", "Task Manager", "activity", "slate", "1x1", true),
        app("disk", "Disk Utility", "hard-drive", "steel", "1x1", true),
        app("weather", "Weather", "cloud", "sky", "1x1", true),
        app("maps", "Maps", "map-pin", "lime", "2x1"),
        app("chat", "Chat", "message-circle", "periwinkle", "1x1", true),
        app("videocall", "Video Call", "video", "magenta", "1x1"),
        app("contacts", "Contacts", "users", "fuchsia", "1x1", true),
        app("code", "Code", "code", "coal", "2x2"),
        app("database", "Database", "database", "cyan", "1x1"),
        app("drawing", "Drawing", "brush", "rose", "1x1"),
        app("presentation", "Slides", "presentation", "amber", "1x1"),
        app("clock", "Clock", "clock", "stone", "1x1", true),
        app("news", "News", "newspaper", "cyan", "2x1", true),
        app("tileconfig", "Tile Config", "blocks", "iris", "2x2", true),
        app("agent", "Agent", "sparkles", "fuchsia", "2x1", true),
        app("about", "About", "info", "slate", "1x1")
    ]

    // { appId, title, init }: one per open window.
    property alias instances: list
    // How many are open, so that bindings can follow the model.
    property int revision: 0
    property var intents: ({})
    // By window title: { appId, intro, suggestions, handler } and { data, actions }.
    property var consoles: ({})
    property var widgets: ({})

    signal intentPosted(string appId)

    ListModel {
        id: list
        dynamicRoles: true
    }

    function app(id, name, glyph, color, size, single) {
        return {
            id: id,
            name: name,
            glyph: glyph,
            color: color,
            size: size,
            single: !!single
        };
    }

    function byId(id) {
        return apps.find(a => a.id === id) ?? null;
    }

    // The title of the n-th window of an app: the same words on screen, told
    // apart by marks that take no room.
    function titleFor(info, n) {
        return info.name + "\u200b".repeat(n);
    }

    // The app a window belongs to, or null.
    function appOf(window) {
        if (!window || window.class !== "org.quickshell")
            return null;
        root.revision;
        for (let i = 0; i < list.count; i++)
            if (list.get(i).title === window.title)
                return byId(list.get(i).appId);
        return null;
    }

    function instancesOf(appId) {
        const out = [];
        for (let i = 0; i < list.count; i++)
            if (list.get(i).appId === appId)
                out.push(list.get(i).title);
        return out;
    }

    function windowTitled(title) {
        return Desktop.windows.find(w => w.class === "org.quickshell" && w.title === title) ?? null;
    }

    // Shows the app: a new window, or for a single one (and for a quick action)
    // the window it already has.
    function open(appId, intent, init) {
        const info = byId(appId);
        if (!info)
            return;
        Ui.closePopovers();
        if (appId === "settings") {
            Prefs.open();
            return;
        }
        if (appId === "agent") {
            Agent.openWindow();
            return;
        }
        if (intent) {
            const next = Object.assign({}, intents);
            next[appId] = intent;
            intents = next;
        }
        const open = instancesOf(appId);
        if (open.length && (info.single || intent)) {
            const window = windowTitled(open[open.length - 1]);
            if (window) {
                Ui.closeStart();
                Desktop.show(window);
            }
            intentPosted(appId);
            return;
        }
        if (open.length >= 10)
            return;
        let n = 0;
        while (open.includes(titleFor(info, n)))
            n++;
        list.append({
            appId: appId,
            title: titleFor(info, n),
            init: init ?? ({})
        });
        revision++;
    }

    // A tile's quick action, delivered to the app it belongs to.
    function run(appId, intent) {
        const to = appId === "contacts" && intent.action === "message" ? "messages" : appId;
        open(to, intent);
    }

    // The waiting quick action of an app, taken once.
    function take(appId) {
        const found = intents[appId];
        if (found) {
            const next = Object.assign({}, intents);
            delete next[appId];
            intents = next;
        }
        return found ?? null;
    }

    // The small faces on screen in the focus view, by window title.
    readonly property var faces: ({})

    function pressFace(title, x, y) {
        const face = faces[title];
        return !!face && face.usable && face.press(x, y);
    }

    function closed(title) {
        for (let i = 0; i < list.count; i++) {
            if (list.get(i).title === title) {
                list.remove(i);
                revision++;
                break;
            }
        }
        publish("consoles", title, null);
        publish("widgets", title, null);
    }

    function closeAll() {
        list.clear();
        consoles = ({});
        widgets = ({});
        revision++;
    }

    function publish(kind, title, value) {
        const next = Object.assign({}, root[kind]);
        if (value)
            next[title] = value;
        else if (title in next)
            delete next[title];
        else
            return;
        root[kind] = next;
    }

    function consoleFor(window) {
        return window && window.class === "org.quickshell" ? consoles[window.title] ?? null : null;
    }
}
