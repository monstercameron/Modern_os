pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Services.Notifications
import qs.apps
import "../apps/data/demoFeed.mjs" as Demo

// What programs have told the user: the history the panel shows, the pop-up
// that is up, and the count each app's tile wears. Real notifications, and the
// prototype's made-up ones while Settings has them on.
Singleton {
    id: root

    readonly property int limit: 50
    // Newest first: { key, app, appId, glyph, icon, title, message, at, unread, ref }
    property var history: []
    // The one popping up, or null.
    property var toast: null
    // The pointer is on the pop-up: it stays.
    property bool held: false
    property var collapsed: ({})
    property int made: 0

    readonly property int unread: history.filter(n => n.unread).length
    // Unread per app, by tile id.
    readonly property var badges: history.reduce((out, n) => {
        if (n.unread && n.appId)
            out[n.appId] = (out[n.appId] ?? 0) + 1;
        return out;
    }, Object.assign({}, Prefs.demoNotifications ? seeded : {}))
    // The demo starts with two unread in Mail and in Messages.
    property var seeded: ({
            "modern:email": 2,
            "modern:messages": 2
        })
    property string lastDemo
    // Grouped by app, groups ordered by their newest member.
    readonly property var groups: {
        const byApp = new Map();
        for (const n of history) {
            if (!byApp.has(n.app))
                byApp.set(n.app, []);
            byApp.get(n.app).push(n);
        }
        return [...byApp.entries()].map(([app, items]) => ({
                    app: app,
                    items: items
                }));
    }

    function plain(text) {
        return String(text ?? "").replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&apos;/g, "'").replace(/&amp;/g, "&");
    }

    function describe(n) {
        const named = n.desktopEntry || n.appName || "";
        // Senders name themselves by id, window class or just their title.
        const wanted = named.toLowerCase();
        // One of the shell's own apps has no desktop entry to be found by.
        const byName = named ? Apps.appTiles.find(t => t.name.toLowerCase() === wanted) : null;
        const entry = named ? DesktopEntries.heuristicLookup(named) ?? byName?.entry ?? null : null;
        const app = n.appName || entry?.name || "Notifications";
        const tile = (entry ? Apps.tiles.find(t => t.entry?.id === entry.id) : null) ?? byName ?? null;
        const own = n.appIcon ? (n.appIcon.startsWith("/") || n.appIcon.includes("://") ? n.appIcon : Quickshell.iconPath(n.appIcon, true)) : "";
        return {
            app: app,
            appId: tile?.id ?? "",
            glyph: tile?.glyph ?? "",
            icon: own || Apps.iconPath(entry),
            title: plain(n.summary) || app,
            message: plain(n.body)
        };
    }

    function add(n) {
        const found = history.find(h => h.ref === n);
        const item = Object.assign(describe(n), {
            key: found?.key ?? ++made,
            at: Date.now(),
            unread: true,
            ref: n
        });
        history = [item].concat(history.filter(h => h.key !== item.key)).slice(0, limit);
        const quiet = Ui.doNotDisturb || Ui.panelOpen || n.urgency === NotificationUrgency.Low;
        // Words are not swapped out from under someone reaching for them.
        if (!quiet && !(held && toast))
            toast = item;
    }

    // A made-up one, from a sender of the demo's.
    function demo(sender, title, message) {
        if (!Prefs.demoNotifications)
            return;
        const appId = Demo.DEMO[sender][0];
        const info = AppStore.byId(appId);
        const item = {
            key: ++made,
            app: sender,
            appId: "modern:" + appId,
            glyph: info?.glyph ?? "",
            icon: "",
            title: title,
            message: message,
            at: Date.now(),
            unread: true,
            ref: null
        };
        history = [item].concat(history).slice(0, limit);
        if (!Ui.doNotDisturb && !Ui.panelOpen && !(held && toast))
            toast = item;
    }

    // One every 15 seconds, from a different app each time.
    Timer {
        interval: 15000
        repeat: true
        running: Prefs.demoNotifications
        onTriggered: {
            const names = Object.keys(Demo.DEMO).filter(n => n !== root.lastDemo);
            const sender = names[Math.floor(Math.random() * names.length)];
            const lines = Demo.DEMO[sender][1];
            const line = lines[Math.floor(Math.random() * lines.length)];
            root.lastDemo = sender;
            root.demo(sender, line[0], line[1]);
        }
    }

    // A tile's own feed reporting mail or a message.
    Connections {
        target: Feeds

        function onNotified(appId, note) {
            if (appId === "email")
                root.demo("Email", note.headline, note.sub);
            else
                root.demo("Messages", note.headline, note.sub);
        }
    }

    Connections {
        target: Prefs

        // Switched off, the made-up ones go.
        function onDemoNotificationsChanged() {
            if (Prefs.demoNotifications)
                return;
            root.history = root.history.filter(h => h.ref);
            if (root.toast && !root.toast.ref)
                root.toast = null;
        }
    }

    function drop(key) {
        const item = history.find(h => h.key === key);
        history = history.filter(h => h.key !== key);
        if (toast?.key === key)
            toast = null;
        item?.ref?.dismiss();
    }

    function dropApp(app) {
        for (const item of history.filter(h => h.app === app))
            drop(item.key);
    }

    function clear() {
        for (const item of history.slice())
            drop(item.key);
    }

    function read(match) {
        if (!history.some(h => h.unread && match(h)))
            return;
        history = history.map(h => h.unread && match(h) ? Object.assign({}, h, {
                unread: false
            }) : h);
    }

    function markRead(key) {
        read(h => h.key === key);
    }

    function markAll() {
        read(() => true);
    }

    // Everything one tile's app had to say has been read.
    function readApp(appId) {
        const rest = Object.assign({}, seeded);
        delete rest[appId];
        seeded = rest;
        read(h => h.appId === appId);
    }

    function fold(app) {
        const next = Object.assign({}, collapsed);
        next[app] = !next[app];
        collapsed = next;
    }

    // Does what the notification offers, or brings its app up.
    function open(item) {
        markRead(item.key);
        toast = null;
        const action = [...(item.ref?.actions ?? [])].find(a => a.identifier === "default");
        if (action) {
            action.invoke();
            Ui.closePopovers();
            return;
        }
        const tile = Apps.tiles.find(t => t.id === item.appId);
        if (!tile)
            return;
        Ui.closePopovers();
        const window = Apps.windowsOf(tile.id)[0];
        if (window) {
            Ui.closeStart();
            Desktop.act(Desktop.isHidden(window) ? "unhide" : "raise", window.address);
        } else {
            Apps.launch(tile);
        }
    }

    // Going to an app reads what it had to say.
    Connections {
        target: Desktop

        function onActiveAddressChanged() {
            const window = Desktop.activeWindow;
            if (!window)
                return;
            const own = AppStore.appOf(window);
            const id = own ? "modern:" + own.id : DesktopEntries.heuristicLookup(window.class)?.id;
            if (id)
                root.readApp(id);
        }
    }

    Connections {
        target: Ui

        function onPanelOpenChanged() {
            if (Ui.panelOpen)
                root.toast = null;
        }

        function onDoNotDisturbChanged() {
            if (Ui.doNotDisturb)
                root.toast = null;
        }
    }

    Timer {
        interval: 6000
        running: !!root.toast && !root.held
        onTriggered: root.toast = null
    }

    onToastChanged: if (!toast)
        held = false

    NotificationServer {
        keepOnReload: true
        actionsSupported: true
        bodySupported: true
        imageSupported: true
        persistenceSupported: true

        onNotification: n => {
            // Settings can turn them off altogether.
            if (!Prefs.notifications)
                return;
            n.tracked = true;
            root.add(n);
            // The sender taking it back takes it off the list.
            n.closed.connect(reason => {
                if (reason === NotificationCloseReason.CloseRequested) {
                    root.history = root.history.filter(h => h.ref !== n);
                    if (root.toast?.ref === n)
                        root.toast = null;
                }
            });
        }
    }
}
