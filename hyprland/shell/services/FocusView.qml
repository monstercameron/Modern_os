pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Hyprland
import "../focus/kernel.mjs" as K
import qs.apps

// The focus view. Which window goes where is worked out by the prototype's own
// rules (focus/kernel.mjs); hyprland.lua moves the windows, and
// overlays/FocusTiles.qml draws the ring.
Singleton {
    id: root

    property var views: ({}) // desktop -> { order, centre, at, sides }
    property var memory: ({}) // a view left, for the next time
    property var managed: ({}) // address -> "c", "s" or "r": windows the view has placed
    property var byHand: ({}) // address -> true: floated by hand on a viewed desktop
    property var bars: ({}) // address -> title bar height, as the plugin says

    // What is drawn on the desktop in use.
    property var places: ({}) // address -> { index, box, slot, shared }, screen-local
    property var ring: [] // the small tiles' windows, in ring order
    // The same for the desktops on show on the monitors not in use:
    // desktop -> { places, ring, stacks, dividers }.
    property var beside: ({})
    property var stacks: ({}) // address -> how many share its slot
    property var dividers: [] // of a shared middle
    property var from: ({}) // address -> where it showed before the last change
    property var tried: ({}) // address -> the small tiles' places as a drag has them

    // A tile in hand: { id, d, aim, show, own } or null.
    property var drag: null

    // The small tile the keyboard is on, or none: Super+F6 to the desktop, then
    // Tab on past the focused window's controls.
    property string keyed: ""

    readonly property int desktop: Desktop.workspace
    readonly property bool on: !!views[desktop]
    readonly property var monitor: Desktop.focusedMonitor

    property var prev: null // the state as it was last followed
    property var sent: ({}) // desktop -> the last command sent
    property string said: "" // everything the view said last time round
    property var asked: ({}) // desktop -> the slot focus was last asked for
    property string pending: "" // focus asked for and not yet reported
    // address -> where a small window is shown, on every desktop in the view:
    // its own geometry is larger and says nothing about where it is seen.
    property var rings: ({})
    property string gone: ""    // a stand-in that has given up its seat

    // The compositor draws the ring's windows themselves, scaled into their
    // slots (the patched Hyprland). Otherwise they wait out of sight and the
    // ring shows pictures of them.
    readonly property bool scaled: shownFile.text().trim() === "1"

    FileView {
        id: shownFile
        path: Quickshell.env("XDG_RUNTIME_DIR") + "/modern-presents-" + Quickshell.env("HYPRLAND_INSTANCE_SIGNATURE")
        blockLoading: true
        watchChanges: true
        printErrors: false
        onFileChanged: reload()
    }

    readonly property string store: Quickshell.env("XDG_RUNTIME_DIR") + "/modern-focus-" + Quickshell.env("HYPRLAND_INSTANCE_SIGNATURE") + ".json"

    FileView {
        id: file
        path: root.store
        blockLoading: true
        atomicWrites: true
        printErrors: false
    }

    Component.onCompleted: {
        tellFaced();
        const text = file.text();
        if (!text)
            return;
        try {
            const kept = JSON.parse(text);
            views = kept.views ?? {};
            memory = kept.memory ?? {};
            managed = kept.managed ?? {};
            byHand = kept.byHand ?? {};
            bars = kept.bars ?? {};
        } catch (error) {
            console.warn("focus view state is not valid JSON:", error);
        }
    }

    function persist() {
        file.setText(JSON.stringify({
            views: views,
            memory: memory,
            managed: managed,
            byHand: byHand,
            bars: bars
        }));
    }

    // Hyprland holds the ring on a special workspace and floats the middle; to
    // the rest of the shell they are tiles of their desktop.
    function adopt(clients) {
        for (const window of clients) {
            const name = window.workspace.name;
            if (name.startsWith("special:focus-")) {
                const id = Number(name.slice(14));
                window.inRing = true;
                window.workspace = {
                    id: id,
                    name: String(id)
                };
            }
            window.rawFloating = window.floating;
            const seat = managed[window.address];
            if (seat)
                window.floating = false;
        }
        return clients;
    }

    function isRing(address) {
        return managed[address] === "r";
    }

    // Small windows whose app draws a summary face. It covers the whole window,
    // as the prototype's does, so the compositor keeps no console strip there.
    readonly property string faced: scaled ? Object.keys(managed).filter(address => managed[address] === "r" && !!AppStore.widgets[Desktop.windows.find(w => w.address === address)?.title]).sort().map(address => "'" + address + "'").join(",") : ""
    onFacedChanged: tellFaced()

    function tellFaced() {
        Desktop.lua("if modern.faced then modern.faced({" + faced + "}) end");
        // Their surfaces take the room over, so the view places them again.
        sent = {};
        Qt.callLater(sync);
    }

    // ---- the prototype's state, as things stand --------------------------

    // A desktop's tiles as slots, a stack being one, with its shown window first.
    function slotsOn(id, windows) {
        const slots = [];
        const taken = {};
        const list = Desktop.windows.filter(w => w.workspace.id === id && !w.workspace.name.startsWith("special:") && w.address !== gone).sort((a, b) => String(a.stableId).localeCompare(String(b.stableId)));
        const screen = Desktop.monitorOf(id);
        for (const window of list) {
            const border = Theme.look.borderWidth;
            const bar = bars[window.address] ?? Theme.size.bar;
            const members = window.grouped?.length > 1 ? window.grouped : [window.address];
            const tile = !byHand[window.address] && (members.some(a => managed[a]) || !window.rawFloating);
            windows.push({
                id: window.address,
                ws: id,
                z: -window.focusHistoryID,
                b: {
                    x: window.at[0] - screen.x - border,
                    y: window.at[1] - screen.y - border - bar,
                    w: window.size[0] + 2 * border,
                    h: window.size[1] + 2 * border + bar
                },
                floating: !tile,
                m: false,
                sn: window.fullscreen ? "FULL" : "NONE"
            });
            if (!tile || taken[window.address])
                continue;
            // Hyprland calls only a stack's front window visible, and none of them while the
            // desktop is off screen: then it is the one last focused.
            const stacked = list.filter(w => members.indexOf(w.address) >= 0);
            const shown = stacked.find(w => w.visible) ?? stacked.sort((a, b) => a.focusHistoryID - b.focusHistoryID)[0] ?? window;
            members.forEach(a => taken[a] = true);
            slots.push([shown.address].concat(members.filter(a => a !== shown.address)));
        }
        return slots;
    }

    function viewportOf(screen) {
        return {
            w: Math.round(screen.width / screen.scale),
            h: Math.round(screen.height / screen.scale)
        };
    }

    function snapshot(activeId) {
        const windows = [];
        const layouts = {};
        const wanted = Object.keys(views).map(Number);
        if (wanted.indexOf(desktop) < 0)
            wanted.push(desktop);
        for (const id of wanted)
            layouts[id] = K.treeOf(slotsOn(id, windows));
        return {
            env: {
                viewport: viewportOf(monitor),
                gap: Theme.look.windowGap
            },
            windows: windows,
            layouts: layouts,
            workspaces: {
                current: desktop
            },
            focusViews: views,
            focusMemory: memory,
            activeId: activeId,
            launcherOpen: Ui.startOpen
        };
    }

    // The view's geometry. A window can only be pictured as far as the screen
    // reaches, so a ring window is then laid out no larger than it, in its own
    // shape. One the compositor draws keeps its size.
    function fitted(place, env) {
        if (!place.index || scaled)
            return place;
        const k = Math.min(1, env.viewport.w / place.box.w, env.viewport.h / place.box.h);
        return {
            index: place.index,
            slot: place.slot,
            shared: false,
            box: {
                x: 0,
                y: 0,
                w: Math.floor(place.box.w * k),
                h: Math.floor(place.box.h * k)
            }
        };
    }

    function layout(view, tree, env) {
        const out = new Map();
        for (const [id, place] of K.viewPlaces(view, tree, env))
            out.set(id, fitted(place, env));
        return out;
    }

    // ---- changes -----------------------------------------------------------

    function adoptState(state) {
        views = state.focusViews;
        memory = state.focusMemory;
        prev = state;
    }

    function claim(address) {
        pending = address;
        waiting.restart();
    }

    // Keep the views true to the windows (the prototype's followViews).
    function sync() {
        if (!monitor)
            return;
        if (Object.keys(views).length === 0) {
            prev = null;
            redraw(null);
            return;
        }
        if (drag)
            return;
        if (pending && Desktop.activeAddress === pending)
            pending = "";
        const next = snapshot(pending || Desktop.activeAddress);
        const state = K.followViews(prev ?? next, next);
        const gone = Object.keys(views).filter(id => !state.focusViews[id]);
        adoptState(state);
        for (const id of gone)
            forget(Number(id), true);
        if (state.activeId !== next.activeId) {
            claim(state.activeId);
            Desktop.act("raise", state.activeId);
        }
        apply(state);
    }

    // Say where each viewed desktop's windows go, when that has changed.
    function apply(state) {
        const seats = Object.assign({}, managed);
        const small = {};
        const commands = [];
        let told = false;
        for (const key of Object.keys(state.focusViews)) {
            const id = Number(key);
            const view = state.focusViews[key];
            const tree = state.layouts[id];
            if (!tree)
                continue;
            // A desktop on another monitor is laid out in that monitor's room.
            const screen = Desktop.monitorOf(id);
            const places = layout(view, tree, Object.assign({}, state.env, {
                viewport: viewportOf(screen)
            }));
            const entries = [];
            for (const leaf of K.bsp.leaves(tree)) {
                const place = places.get(leaf.id);
                if (!place)
                    continue;
                const kind = place.index ? "r" : place.shared ? "s" : "c";
                for (const member of K.bsp.members(leaf)) {
                    seats[member] = kind;
                    if (place.index)
                        small[member] = Qt.rect(place.slot.x + screen.x, place.slot.y + screen.y, place.slot.w, place.slot.h);
                }
                const box = place.box;
                const slot = place.slot;
                const values = [box.x + screen.x, box.y + screen.y, box.w, box.h];
                if (place.index)
                    values.push(slot.x + screen.x, slot.y + screen.y, slot.w, slot.h);
                entries.push("{'" + leaf.id + "','" + kind + "'," + values.map(Math.round).join(",") + "}");
            }
            entries.sort();
            const command = "{" + entries.join(",") + "}";
            commands.push(command);
            // A window floated by hand keeps the focus while another takes the middle.
            const active = Desktop.windows.find(w => w.address === state.activeId);
            const apart = active?.workspace.id === id && !active.hidden && !K.bsp.leaves(tree).some(leaf => K.bsp.members(leaf).indexOf(active.address) >= 0);
            const focus = asked[id] !== view.at && !apart ? view.at : "";
            if (sent[id] === command && !focus)
                continue;
            sent[id] = command;
            asked[id] = view.at;
            told = true;
            Desktop.lua("modern.focus_apply(" + id + ", " + command + (focus ? ", '" + focus + "'" : "") + ")");
        }
        const open = {};
        for (const window of Desktop.windows)
            open[window.address] = true;
        for (const address in seats) {
            if (!open[address])
                delete seats[address];
        }
        managed = seats;
        rings = small;
        redraw(state);
        persist();
        // Windows are on the move, or the next reading of Hyprland is to be taken
        // with other seats: read again. Asking every time would go round for ever.
        const now = JSON.stringify(seats) + commands.join("");
        if (told || now !== said) {
            said = now;
            Desktop.refresh();
        }
    }

    // A desktop's view as it is to be drawn: where each window shows, the small
    // ones in ring order, what is stacked in each and the middle's dividers.
    function drawn(state, id, screen) {
        const view = state?.focusViews[id];
        const tree = state?.layouts[id];
        if (!view || !tree)
            return null;
        const env = Object.assign({}, state.env, {
            viewport: viewportOf(screen)
        });
        const now = layout(view, tree, env);
        const shown = {};
        const counts = {};
        const small = [];
        for (const leaf of K.bsp.leaves(tree)) {
            const place = now.get(leaf.id);
            if (!place)
                continue;
            shown[leaf.id] = place;
            counts[leaf.id] = K.bsp.members(leaf).length;
            if (place.index)
                small.push(leaf.id);
        }
        small.sort((a, b) => shown[a].index - shown[b].index);
        return {
            places: shown,
            ring: small,
            stacks: counts,
            dividers: K.middleSplits(Object.assign({}, state, {
                env: env,
                workspaces: {
                    current: id
                }
            }))
        };
    }

    // Where a window of the ring shows, on whichever monitor it is.
    function placeOf(address) {
        if (on && ring.includes(address))
            return places[address] ?? null;
        for (const id in beside)
            if (beside[id].ring.includes(address))
                return beside[id].places[address] ?? null;
        return null;
    }

    function redraw(state) {
        const others = {};
        for (const screen of Desktop.monitors) {
            const id = screen.activeWorkspace.id;
            const view = screen.id === monitor?.id ? null : drawn(state, id, screen);
            if (view)
                others[id] = view;
        }
        beside = others;
        const now = monitor ? drawn(state, desktop, monitor) : null;
        if (!now) {
            if (ring.length || Object.keys(places).length) {
                ring = [];
                places = {};
                dividers = [];
            }
            return;
        }
        const before = {};
        for (const address in places) {
            const was = places[address];
            const is = now.places[address];
            if (is && (was.slot.x !== is.slot.x || was.slot.y !== is.slot.y || was.slot.w !== is.slot.w))
                before[address] = was.slot;
        }
        from = before;
        stacks = now.stacks;
        places = now.places;
        ring = now.ring;
        if (keyed && ring.indexOf(keyed) < 0)
            keyed = "";
        dividers = now.dividers;
    }

    // The view is gone from a desktop: its windows are no longer placed.
    function forget(id, leave) {
        const mine = Desktop.windows.filter(w => w.workspace.id === id).map(w => w.address);
        const seats = Object.assign({}, managed);
        const hand = Object.assign({}, byHand);
        const small = Object.assign({}, rings);
        for (const address of mine) {
            delete seats[address];
            delete hand[address];
            delete small[address];
        }
        rings = small;
        managed = seats;
        byHand = hand;
        delete sent[id];
        delete asked[id];
        if (leave)
            Desktop.lua("modern.focus_leave(" + id + ")");
    }

    function toggle() {
        if (!monitor)
            return;
        const state = snapshot(Desktop.activeAddress);
        const next = K.reduce(state, {
            type: "view/focus"
        });
        if (next === state)
            return;
        const leaving = !next.focusViews[desktop];
        adoptState(next);
        if (leaving) {
            forget(desktop, true);
            prev = null;
            redraw(null);
            persist();
            Desktop.refresh();
        } else {
            claim(next.activeId);
            apply(next);
        }
    }

    // The view a saved layout or the last session was in, put back as it was,
    // whichever of its windows happened to open last.
    function restore(id, view) {
        memory = Object.assign({}, memory, {
            [id]: view
        });
        views = Object.assign({}, views, {
            [id]: view
        });
        prev = null;
        delete sent[id];
        delete asked[id];
        if (id === desktop)
            claim(view.at);
        sync();
    }

    // One of the prototype's focus view actions.
    function dispatch(action) {
        const state = snapshot(Desktop.activeAddress);
        const next = K.reduce(state, action);
        if (next === state)
            return;
        adoptState(next);
        if (next.activeId !== state.activeId)
            claim(next.activeId);
        apply(next);
    }

    // A small tile takes the middle, as focus brings it.
    function pick(address) {
        if (!on)
            return;
        const state = snapshot(Desktop.activeAddress);
        claim(address);
        const next = K.followViews(state, Object.assign({}, state, {
            activeId: address
        }));
        adoptState(next);
        apply(next);
    }

    // While the tiles hold the keyboard the compositor gives no window the
    // focus, so what moves it waits for them to let go.
    property var whenReleased: null
    function released(then) {
        whenReleased = then;
        release.restart();
    }
    Timer {
        id: release
        interval: 60
        onTriggered: {
            const then = root.whenReleased;
            root.whenReleased = null;
            if (then)
                then();
        }
    }

    function keys(step) {
        if (on && ring.length)
            keyed = ring[step > 0 ? 0 : ring.length - 1];
    }

    // The keys of the small tile the keyboard is on, as the prototype's.
    function key(event) {
        const at = ring.indexOf(keyed);
        if (at < 0) {
            keyed = "";
            return;
        }
        const back = !!(event.modifiers & Qt.ShiftModifier);
        const sides = {
            [Qt.Key_Up]: ["top", -1],
            [Qt.Key_Right]: ["right", 1],
            [Qt.Key_Down]: ["bottom", 1],
            [Qt.Key_Left]: ["left", -1]
        };
        if (event.key === Qt.Key_Tab || event.key === Qt.Key_Backtab) {
            const next = at + (event.key === Qt.Key_Backtab || back ? -1 : 1);
            if (next >= 0 && next < ring.length) {
                keyed = ring[next];
            } else {
                // Past the end, back to the window in the middle.
                keyed = "";
                Desktop.lua("modern.chrome_keys(true, " + (next < 0) + ")");
            }
        } else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter || event.key === Qt.Key_Space) {
            const address = keyed;
            keyed = "";
            released(() => pick(address));
        } else if (event.key === Qt.Key_Escape) {
            keyed = "";
        } else if (sides[event.key]) {
            const [where, step] = sides[event.key];
            side(keyed, back ? {
                step: step
            } : {
                side: where
            });
        } else {
            return;
        }
        event.accepted = true;
    }

    // Super+Alt+Return: the small tile the keyboard is on comes in, or the one
    // in use goes back out.
    function addOrSend() {
        if (on && keyed) {
            const address = keyed;
            keyed = "";
            released(() => dispatch({
                type: "view/place",
                id: address
            }));
        } else if (on)
            dispatch({
                type: "view/remove",
                id: Desktop.activeAddress
            });
    }

    function side(address, how) {
        dispatch(Object.assign({
            type: "view/side",
            id: address
        }, how));
    }

    function move(address, direction) {
        const state = snapshot(Desktop.activeAddress);
        const next = K.moveInCentre(state, address, direction);
        if (next !== state) {
            adoptState(next);
            apply(next);
        }
    }

    function sizeMiddle(address, direction) {
        const state = snapshot(Desktop.activeAddress);
        const view = state.focusViews[desktop];
        if (!view)
            return;
        const centre = K.bsp.resizeDirection(view.centre, address, direction, 0.05);
        if (centre === view.centre)
            return;
        const all = Object.assign({}, state.focusViews);
        all[desktop] = Object.assign({}, view, {
            centre: centre
        });
        adoptState(Object.assign({}, state, {
            focusViews: all
        }));
        apply(prev);
    }

    function setDivider(path, ratio) {
        const state = snapshot(Desktop.activeAddress);
        adoptState(K.setMiddleRatio(state, path, ratio));
        apply(prev);
    }

    // Super+arrows: the nearest as drawn.
    function step(direction) {
        const state = snapshot(Desktop.activeAddress);
        const id = K.neighbour(state, Desktop.activeAddress, direction);
        if (!id)
            return;
        if (places[id]?.index)
            pick(id);
        else
            Desktop.act("raise", id);
    }

    // ---- dragging a tile ---------------------------------------------------
    // The plugin follows the pointer, for a middle window and a small tile alike.

    // `placing`: a stand-in for something on the start screen, which is still
    // open as far as the rules know, and already in hand.
    function begin(address, x, y, placing) {
        if (!on || drag)
            return false;
        const state = snapshot(Desktop.activeAddress);
        if (placing)
            state.launcherOpen = false;
        const d = K.focusDrag(state, address);
        if (!d)
            return false;
        drag = {
            id: address,
            d: d,
            from: {
                x: x,
                y: y
            },
            armed: !!placing,
            placing: !!placing,
            aim: null,
            middle: ""
        };
        if (d.inCentre)
            Desktop.lua("modern.focus_lift('" + address + "', true)");
        if (!placing)
            move_(x, y);
        return true;
    }

    function global(box) {
        return box ? Qt.rect(box.x + monitor.x, box.y + monitor.y, box.w, box.h) : null;
    }

    function move_(x, y) {
        if (!drag)
            return;
        const point = {
            x: x - monitor.x,
            y: y - monitor.y
        };
        // Short of this it is only lifted, and nowhere is a target. Nor is the bar:
        // a drag in this view never leaves the desktop.
        const armed = drag.armed || (x - drag.from.x) ** 2 + (y - drag.from.y) ** 2 >= 32 * 32;
        present(armed, armed && point.y >= Theme.size.bar ? K.focusAim(drag.d, point) : null);
    }

    function present(armed, aim) {
        const show = K.focusShow(drag.d, aim);
        // The middle closes up, or makes room, as it would on release.
        // Each goes where this target would put it, or back where it is when the
        // target leaves the middle alone.
        const middle = [];
        for (const address in places) {
            const now = places[address];
            if (now.index || address === drag.id)
                continue;
            const then = show.places?.get(address);
            const box = then && then.index === 0 ? then.box : now.box;
            middle.push("{'" + address + "'," + [box.x + monitor.x, box.y + monitor.y, box.w, box.h].map(Math.round).join(",") + "}");
        }
        const command = middle.sort().join(",");
        if (command !== drag.middle && command)
            Desktop.lua("modern.focus_preview({" + command + "})");
        const small = {};
        if (show.places) {
            for (const [address, place] of show.places) {
                if (place.index)
                    small[address] = fitted(place, drag.d.env);
            }
        }
        if (scaled) {
            // The windows themselves move as the ring would have them; the one in hand is put away.
            const slots = [];
            const all = Object.assign({}, places, small);
            for (const address in all) {
                const slot = all[address].slot;
                if (address !== drag.id && managed[address] === "r")
                    slots.push("{'" + address + "'," + [slot.x + monitor.x, slot.y + monitor.y, slot.w, slot.h].map(Math.round).join(",") + "}");
            }
            if (managed[drag.id] === "r")
                slots.push("{'" + drag.id + "'," + [monitor.x, monitor.y, 0, 0].map(Math.round).join(",") + "}");
            const asked = slots.sort().join(",");
            if (asked !== drag.small)
                Desktop.lua("modern.focus_small({" + asked + "})");
            drag.small = asked;
        }
        tried = small;
        drag = Object.assign({}, drag, {
            armed: armed,
            aim: aim,
            show: show,
            middle: command || drag.middle
        });
        Frames.preview = {
            slot: global(show.slot),
            onto: global(show.onto),
            label: show.label ?? "",
            note: show.note ?? "",
            strip: global(show.strip),
            stripOn: !!show.stripOn
        };
    }

    // Choosing without the pointer. A spec is { side } of the screen, or
    // { targetId, zone } for a part of a middle tile.
    function aimAt(spec) {
        if (!drag)
            return;
        const env = drag.d.env;
        const bar = Theme.size.bar;
        let point;
        if (spec.side) {
            point = {
                left: { x: 4, y: (bar + env.viewport.h) / 2 },
                right: { x: env.viewport.w - 4, y: (bar + env.viewport.h) / 2 },
                top: { x: env.viewport.w / 2, y: bar + 4 },
                bottom: { x: env.viewport.w / 2, y: env.viewport.h - 4 }
            }[spec.side];
        } else {
            const r = drag.d.tiles.get(spec.targetId);
            if (!r)
                return;
            point = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
        }
        let aim = K.focusAim(drag.d, point);
        // Near the screen's edge a point on a large tile asks for that side of
        // the screen, so the kind comes from its centre and the part is named.
        if (spec.targetId && aim)
            aim = { kind: aim.kind, drop: { targetId: aim.drop.targetId, zone: spec.zone } };
        if (!aim)
            return;
        chosen = spec;
        present(true, aim);
    }

    property var chosen: null

    function firstSpec() {
        const tiles = [...drag.d.tiles.keys()];
        if (!tiles.length)
            return { side: "right" };
        const targetId = drag.d.tiles.has(drag.d.view.at) ? drag.d.view.at : tiles[0];
        const r = drag.d.tiles.get(targetId);
        return { targetId: targetId, zone: r.w >= r.h ? "right" : "bottom" };
    }

    // The keyboard's next choice: "left", "right", "top", "bottom" or "center".
    function stepSpec(dir, shift) {
        if (!drag)
            return;
        const tiles = drag.d.tiles;
        if (dir !== "center" && (shift || !tiles.size)) {
            aimAt({ side: dir });
            return;
        }
        if (!tiles.size)
            return;
        const spec = chosen?.targetId && tiles.has(chosen.targetId) ? chosen : firstSpec();
        if (dir === "center" || spec.zone !== dir) {
            aimAt({ targetId: spec.targetId, zone: dir });
            return;
        }
        const next = K.pickNeighbour([...tiles].map(([id, r]) => Object.assign({ id: id }, r)), spec.targetId, dir === "top" ? "up" : dir === "bottom" ? "down" : dir);
        if (next)
            aimAt({ targetId: next, zone: dir });
    }

    // The real window takes the seat its stand-in was left in.
    function replace(mark, address, view) {
        const id = desktop;
        if (!view || !mark || !views[id])
            return;
        const renamed = JSON.parse(JSON.stringify(view).split(mark).join(address));
        gone = mark;
        const seats = Object.assign({}, managed);
        seats[address] = seats[mark] ?? "r";
        delete seats[mark];
        managed = seats;
        views = Object.assign({}, views, {
            [id]: renamed
        });
        prev = null;
        delete sent[id];
        claim(renamed.at);
        Desktop.act("raise", renamed.at);
        apply(snapshot(renamed.at));
    }

    function end(x, y) {
        if (!drag)
            return;
        if (!drag.placing)
            move_(x, y);
        const held = drag;
        chosen = null;
        finish(held);
        // A small tile that only wobbled was clicked, and the click swaps it in.
        if (!held.armed && !held.d.inCentre) {
            pick(held.id);
            return;
        }
        for (const action of K.focusCommit(held.d, held.aim))
            dispatch(action);
    }

    function cancel() {
        if (drag)
            finish(drag);
    }

    function finish(held) {
        drag = null;
        tried = {};
        Frames.preview = null;
        if (held.d.inCentre)
            Desktop.lua("modern.focus_lift('" + held.id + "', false)");
        // Whatever the preview moved goes back where the view has it.
        delete sent[desktop];
        sync();
    }

    function without(map, key) {
        const next = Object.assign({}, map);
        delete next[key];
        return next;
    }

    Timer {
        id: waiting
        interval: 800
        onTriggered: root.pending = ""
    }

    onDesktopChanged: {
        sync();
        refocus.restart();
    }

    // Hyprland can come back to a viewed desktop with nothing in use.
    Timer {
        id: refocus
        interval: 200
        onTriggered: {
            const at = root.views[root.desktop]?.at;
            if (at && !Desktop.activeAddress && !Ui.startOpen)
                Desktop.dispatch("hl.dsp.focus({ window = 'address:" + at + "' })");
        }
    }

    Connections {
        target: Desktop

        function onUpdated() {
            root.sync();
        }
    }

    Connections {
        target: Theme

        function onLookChanged() {
            root.sent = {};
            root.sync();
        }
    }

    Connections {
        target: Hyprland

        function onRawEvent(event) {
            if (event.name === "configreloaded") {
                // A reloaded plugin and config have to be told again.
                root.sent = {};
                Qt.callLater(root.sync);
                return;
            }
            if (event.name !== "modern")
                return;
            const parts = event.data.split(",");
            const address = parts[1];
            switch (parts[0]) {
            case "focuspick":
                root.pick(address);
                break;
            case "focuskeys":
                root.keys(Number(address));
                break;
            case "focusring":
                root.dispatch({
                    type: "view/remove",
                    id: address
                });
                break;
            case "focusfloat":
                {
                    const floated = parts[2] === "1";
                    const hand = Object.assign({}, root.byHand);
                    if (floated)
                        hand[address] = true;
                    else
                        delete hand[address];
                    root.byHand = hand;
                    const seats = Object.assign({}, root.managed);
                    if (floated)
                        delete seats[address];
                    else
                        seats[address] = "c";
                    root.managed = seats;
                    Desktop.refresh();
                    break;
                }
            case "focusgone":
                root.managed = root.without(root.managed, address);
                root.byHand = root.without(root.byHand, address);
                Desktop.refresh();
                break;
            case "focusbar":
                {
                    const bars = Object.assign({}, root.bars);
                    bars[address] = Number(parts[2]);
                    root.bars = bars;
                    break;
                }
            case "focusoff":
                {
                    root.views = root.without(root.views, address);
                    root.forget(Number(address), false);
                    root.sync();
                    break;
                }
            case "focusmove":
                root.move(address, parts[2]);
                break;
            case "focusresize":
                root.sizeMiddle(address, parts[2]);
                break;
            case "focusdir":
                root.step(address);
                break;
            case "focusdrag":
                {
                    const x = Number(parts[3]);
                    const y = Number(parts[4]);
                    if (address === "begin")
                        root.begin(parts[2], x, y);
                    else if (address === "move")
                        root.move_(x, y);
                    else if (address === "end")
                        root.end(x, y);
                    else
                        root.cancel();
                    break;
                }
            }
        }
    }

    GlobalShortcut {
        appid: "modern"
        name: "focus"
        description: "Focus view"
        onPressed: {
            Ui.closePopovers();
            if (Ui.startOpen) {
                // Under the start screen it means "show me", never "leave".
                Ui.closeStart();
                if (!root.on)
                    root.toggle();
            } else {
                root.toggle();
            }
        }
    }

    GlobalShortcut {
        appid: "modern"
        name: "focus_add"
        description: "Focus view: add to the middle, or send back"
        onPressed: root.addOrSend()
    }
}
