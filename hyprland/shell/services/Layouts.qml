pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io
import qs.apps

// Arrangements saved by name (the prototype's features/layouts): which apps were
// where on a desktop. Opening one reuses the windows already there, starts the
// apps that are missing and puts each back in its place.
Singleton {
    id: root

    property var saved: []
    readonly property int maxName: 40
    // Snapshots inside snapshots, as far as the prototype goes (kernel/rooms).
    readonly property int nest: 6
    // Insides of snapshot tiles still to be filled.
    property var queue: []

    // The name dialog: { mode: "save" | "rename", id, name, desktop }.
    property var asking: null
    // What just happened, with a way back where there is one: { text, undo, key }.
    property var notice: null
    property int told: 0
    // A layout on its way up, waiting for its apps.
    property var opening: null
    property var restoring: [] // focus views to go back into, once tiled
    // The desktop to be left on when the last session is back, else null.
    property var session: null
    readonly property bool restoringSession: session !== null

    // Apps with their own header get no title bar (plugin/modern.hpp, `merged`).
    readonly property var ownHeader: /^(org\.gnome\.|org\.mozilla\.|org\.quickshell|firefox|chromium|google-chrome|brave)/

    function byId(id) {
        return saved.find(e => e.id === id) ?? null;
    }

    function appOf(window) {
        if (window.class === "org.quickshell" && Rooms.tileAt(window.address))
            return "snapshot";
        return Apps.shellApp(window) || (DesktopEntries.heuristicLookup(window.class)?.id ?? window.class);
    }

    // A snapshot tile goes by its own name; an app window by its app's.
    function lookOf(entry) {
        return entry.snapshot ? {
            name: entry.snapshot.name,
            glyph: "layers",
            color: "emerald"
        } : Apps.lookOfClass(entry.cls);
    }

    function titleOf(entry) {
        return lookOf(entry).name;
    }

    // The saved layouts a saved desktop holds copies of, however deep.
    function origins(desktop, found, depth) {
        const out = found ?? {};
        if ((depth ?? 0) <= nest)
            for (const w of desktop?.windows ?? [])
                if (w.snapshot) {
                    if (w.snapshot.origin)
                        out[w.snapshot.origin] = true;
                    origins(w.snapshot.desktop, out, (depth ?? 0) + 1);
                }
        return out;
    }

    // How many snapshots deep a saved desktop goes.
    function depthOf(desktop, depth) {
        if ((depth ?? 0) > nest)
            return 0;
        return (desktop?.windows ?? []).reduce((most, w) => w.snapshot ? Math.max(most, 1 + depthOf(w.snapshot.desktop, (depth ?? 0) + 1)) : most, 0);
    }

    // ---- what a layout holds ----------------------------------------------

    // The room below the bar, in layout pixels: on the monitor that shows
    // `desktop`, or the one in use.
    function area(desktop) {
        const m = desktop === undefined ? Desktop.focusedMonitor : Desktop.monitorOf(desktop);
        const r = m.reserved ?? [0, Theme.size.bar, 0, 0];
        return {
            x: m.x + r[0],
            y: m.y + r[1],
            w: m.width / m.scale - r[0] - r[2],
            h: m.height / m.scale - r[1] - r[3]
        };
    }

    function capture(desktop, depth) {
        const level = depth ?? 0;
        const windows = Desktop.windowsOn(desktop).filter(w => w.class && (w.class !== "org.quickshell" || !!Apps.shellApp(w) || (level < nest && !!Rooms.tileAt(w.address))));
        if (!windows.length || !Desktop.focusedMonitor)
            return null;
        const a = area(desktop);
        const edge = Theme.look.borderWidth;
        // In the focus view the windows are not where the tiling had them: they
        // go back side by side, in the view's order, and it takes them again.
        const order = FocusView.views[desktop]?.order ?? [];
        return {
            screen: {
                w: a.w,
                h: a.h
            },
            windows: windows.map(window => {
                const bar = ownHeader.test(window.class) ? 0 : Theme.size.bar;
                // A window behind another in a stack says which is in front.
                const front = window.grouped?.length > 1 && window.visible === false
                    ? windows.find(o => window.grouped.includes(o.address) && o.visible !== false) : null;
                const tile = window.class === "org.quickshell" ? Rooms.tileAt(window.address) : null;
                const seat = order.indexOf(window.address);
                const box = seat < 0 ? {
                    x: (window.at[0] - edge - a.x) / a.w,
                    y: (window.at[1] - edge - bar - a.y) / a.h,
                    w: (window.size[0] + 2 * edge) / a.w,
                    h: (window.size[1] + 2 * edge + bar) / a.h
                } : {
                    x: seat / order.length,
                    y: 0,
                    w: 1 / order.length,
                    h: 1
                };
                return {
                    key: window.address,
                    app: appOf(window),
                    cls: tile ? "snapshot" : Apps.shellApp(window) || window.class,
                    snapshot: tile ? {
                        name: tile.name,
                        origin: tile.origin,
                        desktop: capture(tile.roomId, level + 1) ?? {
                            screen: {
                                w: a.w,
                                h: a.h
                            },
                            windows: []
                        }
                    } : undefined,
                    x: box.x,
                    y: box.y,
                    w: box.w,
                    h: box.h,
                    floating: !!window.floating,
                    // Dropped behind the tiles: the session keeps that.
                    below: !!window.floating && (window.tags ?? []).indexOf("below") >= 0,
                    hidden: Desktop.isHidden(window),
                    stack: front ? front.address : ""
                };
            }),
            view: FocusView.views[desktop] ?? null
        };
    }

    // Each window on show as fractions of the desktop, floating ones last.
    function shapes(desktop) {
        const within = n => Math.min(1, Math.max(0, n));
        return desktop.windows.filter(w => !w.hidden && !w.stack).sort((a, b) => a.floating - b.floating).map(w => ({
                    look: lookOf(w),
                    floating: w.floating,
                    count: 1 + desktop.windows.filter(o => o.stack === w.key).length,
                    x: within(w.x),
                    y: within(w.y),
                    w: within(w.x + w.w) - within(w.x),
                    h: within(w.y + w.h) - within(w.y)
                }));
    }

    // "3 windows: Foot ×2, Calculator · focus view"
    function describe(desktop) {
        const counts = new Map();
        for (const window of desktop.windows)
            counts.set(titleOf(window), (counts.get(titleOf(window)) ?? 0) + 1);
        const names = [...counts.keys()].map(t => counts.get(t) > 1 ? t + " ×" + counts.get(t) : t).join(", ");
        const n = desktop.windows.length;
        return n + (n === 1 ? " window: " : " windows: ") + names + (desktop.view ? " · focus view" : "");
    }

    // ---- names -------------------------------------------------------------

    function clean(name) {
        return String(name ?? "").replace(/\s+/g, " ").trim().slice(0, maxName).trim();
    }

    function uniqueName(name, except) {
        const base = clean(name) || "Layout";
        const taken = saved.filter(e => e.id !== except).map(e => e.name.toLowerCase());
        if (!taken.includes(base.toLowerCase()))
            return base;
        for (let n = 2; ; n++) {
            const tail = " " + n;
            const next = base.slice(0, maxName - tail.length).trim() + tail;
            if (!taken.includes(next.toLowerCase()))
                return next;
        }
    }

    // From the apps in it: "Foot + Notes", "Music + 3 more".
    function suggestName(desktop) {
        const apps = [...new Set(desktop.windows.map(w => titleOf(w)))];
        const both = apps.slice(0, 2).join(" + ");
        const name = apps.length === 1 ? apps[0] : apps.length === 2 && both.length <= maxName - 4 ? both : apps[0] + " + " + (apps.length - 1) + " more";
        return uniqueName(name);
    }

    // ---- saving, renaming, deleting ----------------------------------------

    function commit(next) {
        saved = next;
        file.setText(JSON.stringify(next, null, 2) + "\n");
    }

    function say(text, undo) {
        notice = {
            text: text,
            undo: undo ?? null,
            key: ++told
        };
    }

    // Ask for a name, then save the desktop as it is now.
    function askSave() {
        const desktop = capture(Desktop.workspace);
        if (!desktop) {
            say("Nothing to save: this workspace has no windows.");
            return;
        }
        asking = {
            mode: "save",
            name: suggestName(desktop),
            desktop: desktop
        };
    }

    function askRename(id) {
        const entry = byId(id);
        if (entry)
            asking = {
                mode: "rename",
                id: id,
                name: entry.name
            };
    }

    function submit(name) {
        const request = asking;
        if (!request || !clean(name))
            return;
        asking = null;
        if (request.mode === "rename") {
            change(request.id, {
                name: uniqueName(name, request.id)
            });
            return;
        }
        const now = Date.now();
        const entry = {
            id: now.toString(36) + "-" + Math.random().toString(36).slice(2, 7),
            name: uniqueName(name),
            createdAt: now,
            updatedAt: now,
            desktop: request.desktop
        };
        commit(saved.concat([entry]));
        say("Saved “" + entry.name + "”. It is on the start screen.");
    }

    function change(id, patch) {
        const was = byId(id);
        if (was)
            commit(saved.map(e => e.id === id ? Object.assign({}, e, patch, {
                    updatedAt: Date.now()
                }) : e));
        return was;
    }

    function putBack(entry, index) {
        if (byId(entry.id)) {
            commit(saved.map(e => e.id === entry.id ? entry : e));
            return;
        }
        const next = saved.slice();
        next.splice(Math.min(index ?? next.length, next.length), 0, entry);
        commit(next);
    }

    function update(id) {
        const desktop = capture(Desktop.workspace);
        if (!desktop) {
            say("Nothing to save: this workspace has no windows.");
            return;
        }
        const was = change(id, {
            desktop: desktop
        });
        if (was)
            say("Updated “" + was.name + "” from " + Rooms.placeName(Desktop.workspace) + ".", () => putBack(was));
    }

    function remove(id) {
        const index = saved.findIndex(e => e.id === id);
        if (index < 0)
            return;
        const entry = saved[index];
        commit(saved.filter(e => e.id !== id));
        say("Deleted “" + entry.name + "”.", () => putBack(entry, index));
    }

    // ---- one layout inside another ----------------------------------------

    // Why `source` cannot be put in `target`, short enough for a menu, or "".
    function embedNote(target, source) {
        if (origins(source.desktop)[target.id])
            return "Is inside this layout";
        if (target.desktop.windows.some(w => w.snapshot?.origin === source.id))
            return "Already in it";
        return 1 + depthOf(source.desktop) > nest ? "Would nest too deep" : "";
    }

    // A copy of `source` as a snapshot tile, first in `target`'s order: on the
    // leading side of its first tile (the prototype's kernel/embed.js).
    function embed(sourceId, targetId) {
        const source = byId(sourceId);
        const target = byId(targetId);
        if (!source || !target || embedNote(target, source))
            return;
        const screen = target.desktop.screen;
        const windows = target.desktop.windows.map(w => Object.assign({}, w));
        const tile = {
            key: "snapshot-" + Date.now().toString(36),
            app: "snapshot",
            cls: "snapshot",
            floating: false,
            hidden: false,
            stack: "",
            x: 0,
            y: 0,
            w: 1,
            h: 1,
            snapshot: {
                name: source.name,
                origin: source.id,
                desktop: source.desktop
            }
        };
        const first = windows.filter(w => !w.floating && !w.hidden && !w.stack).sort((a, b) => a.x - b.x || a.y - b.y)[0];
        if (first) {
            const tall = first.h * screen.h > first.w * screen.w;
            tile.x = first.x;
            tile.y = first.y;
            tile.w = tall ? first.w : first.w / 2;
            tile.h = tall ? first.h / 2 : first.h;
            for (const w of windows) {
                if (w !== first && w.stack !== first.key)
                    continue;
                if (tall) {
                    w.h /= 2;
                    w.y += w.h;
                } else {
                    w.w /= 2;
                    w.x += w.w;
                }
            }
        }
        let view = null;
        if (target.desktop.view) {
            // In focus view the new tile takes the middle.
            view = JSON.parse(JSON.stringify(target.desktop.view));
            const swap = node => node.type === "leaf" ? (node.id === view.at ? {
                    type: "leaf",
                    id: tile.key
                } : node) : Object.assign({}, node, {
                    a: swap(node.a),
                    b: swap(node.b)
                });
            view.centre = swap(view.centre);
            view.order = [tile.key].concat(view.order);
            view.at = tile.key;
        }
        const was = change(targetId, {
            desktop: {
                screen: screen,
                windows: [tile].concat(windows),
                view: view
            }
        });
        if (was)
            say("Put “" + source.name + "” in “" + target.name + "”.", () => putBack(was));
    }

    // ---- opening -----------------------------------------------------------

    // A desktop already holding just these apps, else an empty one, the one on
    // screen first either way. Zero when every one is in use.
    function choose(windows) {
        const order = [Desktop.workspace].concat([1, 2, 3, 4, 5, 6, 7, 8, 9].filter(n => n !== Desktop.workspace)).filter(n => n <= 9);
        const list = apps => apps.sort().join("\n");
        const wanted = list(windows.map(w => w.app));
        return order.find(n => list(Desktop.windowsOn(n).map(w => appOf(w))) === wanted) ?? order.find(n => Desktop.windowsOn(n).length === 0) ?? 0;
    }

    function start(wanted, o) {
        if (wanted.snapshot) {
            const roomId = Rooms.create(wanted.snapshot.name, wanted.snapshot.origin, o.target);
            o.rooms[wanted.key] = roomId;
            queue = queue.concat([
                {
                    roomId: roomId,
                    desktop: wanted.snapshot.desktop
                }
            ]);
            return;
        }
        if (wanted.app === "modern:settings") {
            Prefs.open(Prefs.section);
            return;
        }
        if (wanted.app === "modern:agent") {
            Agent.openWindow();
            return;
        }
        if (wanted.app.startsWith("modern:")) {
            AppStore.open(wanted.app.slice(7));
            return;
        }
        const entry = DesktopEntries.byId(wanted.app) ?? DesktopEntries.heuristicLookup(wanted.cls);
        if (entry)
            Desktop.launch([...entry.command], entry.runInTerminal);
    }

    // Whether this window can stand for that saved one.
    function fits(window, wanted) {
        if (!wanted.snapshot)
            return appOf(window) === wanted.app;
        const tile = window.class === "org.quickshell" ? Rooms.tileAt(window.address) : null;
        return !!tile && tile.name === wanted.snapshot.name && tile.origin === wanted.snapshot.origin;
    }

    function open(id) {
        const entry = byId(id);
        if (!entry || opening)
            return;
        const target = choose(entry.desktop.windows);
        if (!target) {
            say("Every workspace is in use. Empty one to open this layout.");
            return;
        }
        bring(entry, target, false);
    }

    // A snapshot's inside: the same, out of sight and taking nothing from
    // elsewhere.
    function fill(entry, roomId) {
        if (opening)
            queue = queue.concat([
                {
                    roomId: roomId,
                    desktop: entry.desktop
                }
            ]);
        else
            bring(entry, roomId, true);
    }

    // The desktops of the last session, the one that was in view last.
    function restoreSession(desktops, current) {
        const wanted = Object.keys(desktops).map(Number).filter(n => desktops[n]?.windows?.length).sort((a, b) => (a === current) - (b === current) || a - b);
        if (!wanted.length)
            return;
        session = current;
        queue = queue.concat(wanted.map(n => ({
                    roomId: n,
                    desktop: desktops[n],
                    resumed: true
                })));
        fillNext();
    }

    function fillNext() {
        const next = queue[0];
        if (!next && !opening && session !== null) {
            Desktop.goTo(session);
            session = null;
        }
        if (!next || opening)
            return;
        queue = queue.slice(1);
        if (next.desktop.windows.length)
            bring(next, next.roomId, true);
        else
            fillNext();
    }

    function bring(entry, target, apart) {
        const pairs = {};
        const claimed = {};
        for (const wanted of entry.desktop.windows) {
            const here = Desktop.windowsOn(target).find(w => !claimed[w.address] && fits(w, wanted));
            if (here) {
                pairs[wanted.key] = here.address;
                claimed[here.address] = true;
            }
        }
        const before = {};
        for (const window of Desktop.windows)
            before[window.address] = true;
        opening = {
            entry: entry,
            target: target,
            apart: apart,
            from: Desktop.workspace,
            pairs: pairs,
            claimed: claimed,
            before: before,
            moved: [],
            rooms: {},
            since: Date.now(),
            started: false
        };
        if (!apart)
            Desktop.goTo(target);
        watch.restart();
    }

    function advance() {
        const o = opening;
        if (!o)
            return;
        const windows = o.entry.desktop.windows;
        // New windows land where the pointer is: get there before starting any.
        if (!o.started) {
            o.started = true;
            for (const wanted of windows)
                if (!o.pairs[wanted.key])
                    start(wanted, o);
            return;
        }
        const age = Date.now() - o.since;
        for (const wanted of windows) {
            if (o.pairs[wanted.key])
                continue;
            let found = wanted.snapshot ? Rooms.windowOf(o.rooms[wanted.key])
                : Desktop.windows.find(w => !o.before[w.address] && !o.claimed[w.address] && appOf(w) === wanted.app);
            // An app that keeps to one window starts no other: bring that one.
            if (!found && !wanted.snapshot && !o.apart && age > 4000) {
                found = Desktop.windows.find(w => !o.claimed[w.address] && appOf(w) === wanted.app);
                if (found && Desktop.home(found) !== o.target)
                    o.moved.push(titleOf(wanted));
            }
            if (found) {
                o.pairs[wanted.key] = found.address;
                o.claimed[found.address] = true;
            }
        }
        if (age < 10000 && windows.some(w => !o.pairs[w.key]))
            return;
        watch.stop();
        opening = null;
        finish(o);
    }

    function finish(o) {
        const a = area(o.target);
        const windows = o.entry.desktop.windows;
        const entries = [];
        const view = o.entry.desktop.view;
        for (const wanted of windows) {
            const address = o.pairs[wanted.key];
            if (!address)
                continue;
            // "b" floats behind the tiles; a saved layout opens in front, as the prototype's does.
            const kind = wanted.hidden ? "h" : !wanted.floating ? "t" : wanted.below && o.entry.resumed ? "b" : "f";
            const front = wanted.stack ? o.pairs[wanted.stack] ?? "" : "";
            const box = [a.x + wanted.x * a.w, a.y + wanted.y * a.h, wanted.w * a.w, wanted.h * a.h].map(Math.round);
            entries.push("{'" + address + "','" + kind + "'," + box.join(",") + ",'" + front + "'}");
        }
        Desktop.lua("modern.layout_apply(" + o.target + ", {" + entries.join(",") + "})");
        if (view) {
            restoring = restoring.concat([
                {
                    target: o.target,
                    view: renamed(view, o.pairs)
                }
            ]);
            restore.restart();
        }
        const told = [];
        if (o.target !== o.from && !o.apart)
            told.push("Opened “" + o.entry.name + "” on workspace " + o.target + ".");
        if (o.moved.length)
            told.push("Moved " + [...new Set(o.moved)].join(", ") + " here.");
        const missing = [...new Set(windows.filter(w => !o.pairs[w.key]).map(w => titleOf(w)))];
        if (missing.length)
            told.push("Left out " + missing.join(", ") + ": no window opened.");
        if (told.length)
            say(told.join(" "));
        fillNext();
    }

    // A saved focus view, its windows now the ones opened for it.
    function renamed(view, pairs) {
        const id = key => pairs[key] ?? key;
        const tree = node => {
            if (!node)
                return node;
            if (node.type !== "leaf")
                return Object.assign({}, node, {
                    a: tree(node.a),
                    b: tree(node.b)
                });
            const out = Object.assign({}, node, {
                id: id(node.id)
            });
            if (node.stack)
                out.stack = node.stack.map(id);
            return out;
        };
        const out = Object.assign({}, view, {
            order: view.order.map(id),
            at: id(view.at),
            centre: tree(view.centre)
        });
        if (view.sides) {
            out.sides = {};
            for (const key in view.sides)
                out.sides[id(key)] = view.sides[key];
        }
        return out;
    }

    Connections {
        target: Ui

        function onSaveAsked() {
            root.askSave();
        }
    }

    Timer {
        id: watch
        interval: 200
        repeat: true
        onTriggered: root.advance()
    }

    // The tiling has to be in place before the view takes it apart.
    Timer {
        id: restore
        interval: 700
        onTriggered: {
            for (const one of root.restoring)
                FocusView.restore(one.target, one.view);
            root.restoring = [];
        }
    }

    FileView {
        id: file
        path: Apps.stateDir + "/layouts.json"
        blockLoading: true
        atomicWrites: true
        printErrors: false
    }

    Component.onCompleted: {
        const text = file.text();
        if (!text)
            return;
        try {
            saved = JSON.parse(text).filter(e => e?.id && e.name && e.desktop?.windows?.length);
        } catch (error) {
            console.warn("saved layouts are not valid JSON:", error);
        }
    }
}
