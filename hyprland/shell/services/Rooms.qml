pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Hyprland

// Snapshots: a desktop held inside a tile on another one (the prototype's
// features/snapshots and kernel/rooms). The inside is a workspace of its own,
// numbered from 101; the tile is a window of the shell (overlays/SnapshotWindow).
Singleton {
    id: root

    readonly property int first: 101
    readonly property int deepest: 6
    // { roomId, name, origin (saved layout id), parent (workspace of the tile) }
    readonly property alias list: model
    property int revision: 0
    // The crossing under way, for overlays/LayerZoom: { roomId, from, to, deeper, key }.
    property var zoom: null
    property int zooms: 0

    readonly property string store: Quickshell.env("XDG_RUNTIME_DIR") + "/modern-rooms-" + Quickshell.env("HYPRLAND_INSTANCE_SIGNATURE") + ".json"

    ListModel {
        id: model
    }

    function isRoom(workspace) {
        return workspace >= first;
    }

    function indexOf(roomId) {
        for (let i = 0; i < model.count; i++)
            if (model.get(i).roomId === roomId)
                return i;
        return -1;
    }

    function entryOf(roomId) {
        const i = indexOf(roomId);
        return i < 0 ? null : model.get(i);
    }

    // The tile's own window.
    function windowOf(roomId) {
        const entry = entryOf(roomId);
        return entry ? Desktop.windows.find(w => w.class === "org.quickshell" && w.title === entry.name) ?? null : null;
    }

    function tileAt(address) {
        const window = Desktop.windows.find(w => w.address === address);
        if (window?.class !== "org.quickshell")
            return null;
        for (let i = 0; i < model.count; i++)
            if (model.get(i).name === window.title)
                return model.get(i);
        return null;
    }

    // The tiles gone through to reach `workspace`, outermost first.
    function path(workspace) {
        const out = [];
        const seen = {};
        let at = workspace;
        while (isRoom(at) && !seen[at]) {
            seen[at] = true;
            const entry = entryOf(at);
            if (!entry)
                break;
            out.unshift({
                roomId: at,
                name: entry.name,
                origin: entry.origin
            });
            const window = windowOf(at);
            at = window ? Desktop.home(window) : entry.parent;
        }
        return out;
    }

    // The real desktop a workspace is under.
    function home(workspace) {
        if (!isRoom(workspace))
            return workspace;
        const top = path(workspace)[0];
        if (!top)
            return 1;
        const window = windowOf(top.roomId);
        return window ? Desktop.home(window) : entryOf(top.roomId).parent;
    }

    function placeName(workspace) {
        return isRoom(workspace) ? "“" + (entryOf(workspace)?.name ?? "a snapshot") + "”" : "workspace " + workspace;
    }

    // What a snapshot holds, in the order opened.
    function inside(roomId) {
        return Desktop.windows.filter(w => w.workspace.id === roomId && !w.workspace.name.startsWith("special:"));
    }

    // Where the picture sits in a tile window of this frame: under its header,
    // ten in from the sides, the shape of the screen.
    function picture(window, aspect) {
        const w = window.size[0] - 20;
        const h = window.size[1] - 40 - 20;
        const width = Math.max(1, Math.min(w, h * aspect));
        const height = width / aspect;
        return Qt.rect(window.at[0] + 10 + (w - width) / 2, window.at[1] + 40 + 10 + (h - height) / 2, width, height);
    }

    // Sets up the zoom for overlays/LayerZoom, which goes to `target` once it
    // has pictures of both desktops. False when there is to be no zoom.
    function cross(roomId, deeper, target) {
        const window = windowOf(roomId);
        if (!window || !Desktop.focusedMonitor || Theme.motion.level !== "full" || !Theme.allows("windowTransitions"))
            return false;
        const a = Layouts.area();
        const small = picture(window, a.w / a.h);
        const whole = Qt.rect(a.x, a.y, a.w, a.h);
        zoom = {
            roomId: roomId,
            outside: Desktop.home(window),
            target: target,
            from: deeper ? small : whole,
            to: deeper ? whole : small,
            deeper: deeper,
            key: ++zooms
        };
        return true;
    }

    function enter(roomId) {
        if (!cross(roomId, true, roomId))
            Desktop.goTo(roomId);
    }

    // Up one layer, or all the way up to `to`.
    function up(to) {
        const layers = path(Desktop.workspace);
        if (!layers.length)
            return;
        const target = to ?? (layers.length > 1 ? layers[layers.length - 2].roomId : home(Desktop.workspace));
        const at = isRoom(target) ? layers.findIndex(l => l.roomId === target) + 1 : 0;
        if (!layers[at] || !cross(layers[at].roomId, false, target))
            Desktop.goTo(target);
    }

    function freeName(base) {
        const taken = [];
        for (let i = 0; i < model.count; i++)
            taken.push(model.get(i).name);
        let name = base;
        for (let n = 2; taken.includes(name); n++)
            name = base + " " + n;
        return name;
    }

    // Why a saved layout (null for an empty snapshot) cannot go here, or "",
    // in the prototype's words and order.
    function refusal(entry, workspace) {
        const layers = path(workspace);
        const deep = "Snapshots only go " + deepest + " deep.";
        if (layers.length >= deepest)
            return deep;
        if (!entry)
            return "";
        const around = layers.map(l => l.origin);
        if (around.includes(entry.id))
            return "“" + entry.name + "” can’t go inside itself.";
        const held = Layouts.origins(entry.desktop);
        const origin = around.find(o => held[o]);
        if (origin)
            return "“" + entry.name + "” holds “" + (Layouts.byId(origin)?.name ?? "this snapshot") + "”, so it can’t go inside it.";
        return layers.length + Layouts.depthOf(entry.desktop) >= deepest ? deep : "";
    }

    // ---- letting go on a tile ---------------------------------------------
    // hyprland.lua has to know which windows are tiles to take one dropped on
    // their middle, and which of the others each cannot take.
    property string told: ""

    function heightOf(roomId, depth) {
        let most = 0;
        for (let i = 0; i < model.count && (depth ?? 0) < deepest; i++) {
            const entry = model.get(i);
            const window = windowOf(entry.roomId);
            if (window && Desktop.home(window) === roomId)
                most = Math.max(most, heightOf(entry.roomId, (depth ?? 0) + 1));
        }
        return 1 + most;
    }

    function originsOf(roomId, out, depth) {
        const own = entryOf(roomId);
        if (own?.origin)
            out[own.origin] = true;
        for (let i = 0; i < model.count && (depth ?? 0) < deepest; i++) {
            const window = windowOf(model.get(i).roomId);
            if (window && Desktop.home(window) === roomId)
                originsOf(model.get(i).roomId, out, (depth ?? 0) + 1);
        }
        return out;
    }

    function describe() {
        const tiles = [];
        for (let i = 0; i < model.count; i++) {
            const entry = model.get(i);
            const window = windowOf(entry.roomId);
            if (!window)
                continue;
            const around = path(entry.roomId);
            const refuses = [];
            for (let j = 0; j < model.count; j++) {
                const other = model.get(j);
                const moved = windowOf(other.roomId);
                if (!moved || i === j)
                    continue;
                const held = originsOf(other.roomId, {});
                if (around.some(l => l.roomId === other.roomId || held[l.origin]) || around.length + heightOf(other.roomId) > deepest)
                    refuses.push("['" + moved.address + "']=true");
            }
            tiles.push("['" + window.address + "']={ room = " + entry.roomId + ", name = [==[" + entry.name + "]==], refuses = {" + refuses.join(",") + "} }");
        }
        const next = "modern.holds({" + tiles.join(",") + "})";
        if (next === told)
            return;
        told = next;
        Desktop.lua(next);
    }

    Connections {
        target: Desktop

        function onUpdated() {
            root.describe();
        }
    }

    Connections {
        target: Hyprland

        function onRawEvent(event) {
            // A reloaded config has forgotten.
            if (event.name === "configreloaded") {
                root.told = "";
                root.describe();
            }
        }
    }

    // A tile on the desktop on screen: a copy of a saved layout, or an empty one.
    function add(layoutId) {
        const entry = layoutId ? Layouts.byId(layoutId) : null;
        const why = refusal(entry, Desktop.workspace);
        if (why) {
            Layouts.say(why);
            return;
        }
        const roomId = create(entry ? entry.name : "Snapshot", entry ? entry.id : "", Desktop.workspace);
        // Put there by hand, the tile is the window in use, as any new one is.
        fresh = roomId;
        if (entry)
            Layouts.fill(entry, roomId);
    }

    property int fresh: 0 // the tile just added, until its window takes focus

    // The tile and its empty inside, on the desktop `parent`.
    function create(name, origin, parent) {
        let roomId = first;
        while (indexOf(roomId) >= 0 || Desktop.windows.some(w => w.workspace.id === roomId))
            roomId++;
        model.append({
            roomId: roomId,
            name: freeName(name || "Snapshot"),
            origin: origin || "",
            parent: parent
        });
        changed();
        return roomId;
    }

    function rename(roomId, name) {
        const i = indexOf(roomId);
        if (i < 0 || !name.trim() || name.trim() === model.get(i).name)
            return;
        model.setProperty(i, "name", freeName(name.trim().slice(0, Layouts.maxName)));
        changed();
    }

    // The tile is closed: what was in it closes too, as in the prototype.
    function remove(roomId) {
        const i = indexOf(roomId);
        if (i < 0)
            return;
        for (const window of Desktop.windows.filter(w => Desktop.home(w) === roomId)) {
            const nested = tileAt(window.address);
            if (nested)
                remove(nested.roomId);
            else
                Desktop.act("close", window.address);
        }
        if (Desktop.workspace === roomId)
            up();
        model.remove(indexOf(roomId));
        changed();
    }

    function changed() {
        revision++;
        const out = [];
        for (let i = 0; i < model.count; i++) {
            const e = model.get(i);
            out.push({
                roomId: e.roomId,
                name: e.name,
                origin: e.origin,
                parent: e.parent
            });
        }
        file.setText(JSON.stringify(out));
    }

    // Each tile's desktop is remembered, to put it back there after a restart.
    property bool settled: false

    Connections {
        target: Desktop

        function onUpdated() {
            if (!root.settled)
                return;
            let moved = false;
            for (let i = 0; i < model.count; i++) {
                const window = root.windowOf(model.get(i).roomId);
                if (window && !window.workspace.name.startsWith("special:") && model.get(i).parent !== window.workspace.id) {
                    model.setProperty(i, "parent", window.workspace.id);
                    moved = true;
                }
            }
            if (moved)
                root.changed();
        }
    }

    Timer {
        interval: 1200
        running: true
        onTriggered: {
            for (let i = 0; i < model.count; i++) {
                const window = root.windowOf(model.get(i).roomId);
                if (window && window.workspace.id !== model.get(i).parent)
                    Desktop.send(model.get(i).parent, window.address);
            }
            root.settled = true;
        }
    }

    FileView {
        id: file
        path: root.store
        blockLoading: true
        atomicWrites: true
        printErrors: false
    }

    Component.onCompleted: {
        const text = file.text();
        if (!text)
            return;
        try {
            for (const entry of JSON.parse(text))
                model.append(entry);
        } catch (error) {
            console.warn("snapshot state is not valid JSON:", error);
        }
    }
}
