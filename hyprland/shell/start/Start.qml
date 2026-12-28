import QtQuick
import Quickshell
import Quickshell.Wayland
import Quickshell.Services.Mpris
import Quickshell.Hyprland
import qs.services
import qs.session
import qs.components
import qs.apps
import "liveliness.js" as Liveliness

// The start screen: live tiles that fill downward and grow to the right, in
// columns that widen to fit what is on them. Type to filter, arrows to move,
// Enter to open, Ctrl to stay, drag to rearrange.
PanelWindow {
    id: win

    property bool shown: false
    property bool allApps: false
    property string query: ""
    property bool arrowed: false
    property string chosen: ""
    property string launched: ""
    // Waiting for the board to be laid out before the tiles swing in.
    property bool arriving: false
    property string editing: ""
    // The tile being carried: { from, x, y, target, edge }.
    property var drag: null
    // An app launched to float: its window is floated when it appears.
    property var floatNext: null

    readonly property real zoom: Apps.saved.zoom
    readonly property int gap: Theme.tileGap
    // The board less its padding: 6 above for the selection ring, 16 below.
    readonly property int room: Math.max(1, board.height - 22)
    readonly property int colWidth: Math.round(168 * zoom)
    readonly property int rowHeight: Math.max(1, Math.min(Math.round(96 * zoom), room))
    readonly property int rows: Math.max(1, Math.floor((room + gap) / (rowHeight + gap)))
    readonly property int appCount: Apps.board.filter(t => Apps.isApp(t)).length

    readonly property var matches: {
        const wanted = query.trim().toLowerCase();
        if (!wanted)
            return Apps.board;
        // A layout's id means nothing to anyone; only its name is matched.
        return Apps.board.filter(t => [t.name, t.kind === "layout" ? "" : t.id, t.entry?.genericName].some(w => String(w ?? "").toLowerCase().includes(wanted)));
    }

    // CSS grid's sparse column flow: each tile goes at or after the one before,
    // down the rows and then into the next column.
    readonly property var places: {
        const taken = [];
        const at = {};
        let col = 0;
        let row = 0;
        let columns = 0;
        const free = (c0, r0, w, h) => {
            for (let c = c0; c < c0 + w; c++)
                for (let r = r0; r < r0 + h; r++)
                    if (taken[c]?.[r])
                        return false;
            return true;
        };
        for (const tile of matches) {
            const size = Apps.sizeOf(tile).split("x").map(Number);
            const w = size[0];
            const h = Math.min(size[1], rows);
            for (;;) {
                if (row + h > rows) {
                    row = 0;
                    col++;
                    continue;
                }
                if (free(col, row, w, h))
                    break;
                row++;
            }
            for (let c = col; c < col + w; c++) {
                taken[c] = taken[c] ?? [];
                for (let r = row; r < row + h; r++)
                    taken[c][r] = true;
            }
            at[tile.id] = {
                col: col,
                row: row,
                w: w,
                h: h
            };
            columns = Math.max(columns, col + w);
        }
        return {
            at: at,
            columns: columns
        };
    }

    // Columns are the zoomed width, or wider where a name needs it.
    readonly property var columns: {
        const widths = [];
        for (let c = 0; c < places.columns; c++)
            widths.push(colWidth);
        const faceZoom = Math.max(zoom, 0.7);
        const frame = 2 * Math.round(12 * zoom) + 2;
        const need = tile => {
            const head = tile.role === "files" ? 28 : 0;
            return Math.ceil((titles.advanceWidth(tile.name) + head) * faceZoom) + frame;
        };
        const spanning = [];
        for (const tile of matches) {
            const p = places.at[tile.id];
            if (p.w === 1)
                widths[p.col] = Math.max(widths[p.col], need(tile));
            else
                spanning.push(tile);
        }
        for (const tile of spanning) {
            const p = places.at[tile.id];
            let have = (p.w - 1) * gap;
            for (let c = p.col; c < p.col + p.w; c++)
                have += widths[c];
            const short = need(tile) - have;
            for (let c = p.col; short > 0 && c < p.col + p.w; c++)
                widths[c] += short / p.w;
        }
        const lefts = [];
        let x = Theme.space.lg;
        for (const width of widths) {
            lefts.push(x);
            x += width + gap;
        }
        return {
            widths: widths,
            lefts: lefts,
            end: x - gap + Theme.space.lg
        };
    }

    FontMetrics {
        id: titles
        font.family: Theme.font
        font.pixelSize: 16
        font.weight: Font.DemiBold
    }

    function rectOf(id) {
        const p = places.at[id];
        if (!p)
            return null;
        const x = columns.lefts[p.col];
        const last = p.col + p.w - 1;
        return {
            x: x,
            y: 6 + p.row * (rowHeight + gap),
            width: columns.lefts[last] + columns.widths[last] - x,
            height: p.h * rowHeight + (p.h - 1) * gap
        };
    }

    function tileItem(id) {
        for (let i = 0; i < tiles.count; i++)
            if (tiles.itemAt(i)?.tile.id === id)
                return tiles.itemAt(i);
        return null;
    }

    function open(tile, keep) {
        if (!tile)
            return;
        menu.close();
        if (tile.kind === "layout") {
            if (!keep)
                Ui.closeStart();
            Ui.keepStart = keep;
            Layouts.open(tile.layout.id);
            return;
        }
        if (tile.kind === "media") {
            const player = [...Mpris.players.values][0];
            if (player?.canRaise) {
                player.raise();
                Ui.closeStart();
            }
            return;
        }
        if (keep) {
            Ui.keepStart = true;
            toast.say(tile);
            if (allApps)
                list.item.marked(tile.id);
            else
                tileItem(tile.id)?.mark();
        } else {
            launched = tile.id;
            // The window flips open from what was pressed. Start sits under
            // the bar, so its own top is that far down the screen.
            const item = allApps ? list.item?.from : tileItem(tile.id);
            if (item) {
                const at = item.mapToItem(null, 0, 0);
                Ui.launched(tile, Qt.rect(at.x, at.y + Theme.size.bar, item.width, item.height), null);
            }
            Ui.closeStart();
        }
        Apps.launch(tile);
    }

    // Choosing a place with no button held: the menu and Shift+Enter.
    function pick(tile) {
        if (!tile || (!Apps.isApp(tile) && tile.kind !== "layout"))
            return;
        const item = tileItem(tile.id);
        placing.pick(tile, item?.width ?? colWidth, item?.height ?? rowHeight);
    }

    // Let go somewhere: launch it, and move its window there once it has one.
    function place(tile, choice, slot, from) {
        const top = Theme.size.bar;
        launched = tile.id;
        Ui.closeStart();
        if (tile.kind === "layout") {
            Placer.await("");
            Rooms.add(tile.layout.id);
            return;
        }
        Placer.await(tile.id);
        Ui.launched(tile, Qt.rect(from.x, from.y + top, from.width, from.height), slot ? Qt.rect(slot.x, slot.y + top, slot.width, slot.height) : null);
        Apps.launch(tile);
    }

    function openFloating(tile) {
        if (!Apps.isApp(tile))
            return;
        floatNext = {
            id: tile.id,
            before: Apps.windowsOf(tile.id).map(w => w.address)
        };
        floatWait.restart();
        open(tile, false);
    }

    function windowAct(op, address) {
        const window = Desktop.windows.find(w => w.address === address);
        if (!window)
            return;
        const stayUp = op === "minimize" || op === "close";
        if (!stayUp)
            Ui.closeStart();
        switch (op) {
        case "focus":
            Desktop.act(Desktop.isHidden(window) ? "unhide" : "raise", address);
            break;
        case "float":
            Desktop.act("float", address);
            Desktop.act("raise", address);
            break;
        case "tile":
            Desktop.act("float", address);
            Desktop.act("raise", address);
            break;
        case "maximize":
        case "unmaximize":
            Desktop.act("raise", address);
            Desktop.act("maximize", address);
            break;
        case "minimize":
            Ui.keepStart = true;
            Desktop.act("hide", address);
            break;
        case "restore":
            Desktop.act("unhide", address);
            break;
        case "close":
            Ui.keepStart = true;
            Desktop.act("close", address);
            break;
        case "snapLeft":
        case "snapRight":
            Desktop.act("raise", address);
            Desktop.lua("modern.snap('" + address + "', '" + (op === "snapLeft" ? "left" : "right") + "')");
            break;
        }
    }

    function windowRows(tile, window) {
        const address = window.address;
        const item = (text, glyph, op) => ({
                    text: text,
                    glyph: glyph,
                    run: () => windowAct(op, address)
                });
        const max = !!window.fullscreen;
        const desktops = [1, 2, 3, 4, 5].map(n => ({
                    text: "Workspace " + n,
                    checked: n === Desktop.home(window),
                    run: () => Desktop.send(n, address)
                }));
        return [item("Focus", "◎", "focus"), window.floating && !max ? item("Tile", "⊞", "tile") : item("Float", "❐", "float"),
            max ? item("Restore Size", "❒", "unmaximize") : item("Maximize", "□", "maximize"),
            Desktop.isHidden(window) ? item("Restore", "▲", "restore") : item("Minimize", "−", "minimize"), {
                separator: true
            }, item("Snap Left", "◀️", "snapLeft"), item("Snap Right", "▶️", "snapRight"), {
                text: "Move to Workspace",
                glyph: "⇥",
                submenu: desktops
            }];
    }

    // Every other layout, those that cannot take this one greyed out.
    function embedRow(id) {
        const source = Layouts.byId(id);
        const others = Layouts.saved.filter(e => e.id !== id);
        const row = {
            text: "Embed in another layout",
            glyph: "⧉"
        };
        if (!others.length)
            return Object.assign(row, {
                disabled: true,
                note: "There is no other layout yet"
            });
        return Object.assign(row, {
            submenu: others.map(target => {
                const note = Layouts.embedNote(target, source);
                return {
                    text: target.name,
                    glyph: "▣",
                    disabled: !!note,
                    note: note,
                    run: () => Layouts.embed(id, target.id)
                };
            })
        });
    }

    function tileRows(tile) {
        const windows = Apps.isApp(tile) ? Apps.windowsOf(tile.id) : [];
        const out = [{
                text: "Open",
                glyph: "▶️",
                run: () => open(tile, false)
            }];
        if (Apps.isApp(tile)) {
            const best = [...windows].sort((a, b) => a.focusHistoryID - b.focusHistoryID)[0];
            const floating = !!best && best.floating && !best.fullscreen;
            out.push({
                text: (!best ? "Open Floating" : floating ? "Focus Floating Window" : "Float Window")
                    + (windows.length > 1 ? " " + (windows.indexOf(best) + 1) : ""),
                glyph: "❐",
                run: () => !best ? openFloating(tile) : windowAct(floating ? "focus" : "float", best.address)
            }, {
                text: "Place in layout…",
                glyph: "◧",
                run: () => pick(tile)
            });
        }
        if (tile.kind === "layout") {
            const id = tile.layout.id;
            const rows = [{
                    text: "Open",
                    glyph: "▶️",
                    run: () => open(tile, false)
                }, {
                    text: "Add to the desktop as a tile",
                    glyph: "❏",
                    run: () => {
                        Ui.closeStart();
                        Rooms.add(id);
                    }
                }, {
                    text: "Place in layout…",
                    glyph: "◧",
                    run: () => pick(tile)
                }, embedRow(id), {
                    separator: true
                }, {
                    text: "Rename…",
                    glyph: "✎",
                    run: () => Layouts.askRename(id)
                }];
            if (Desktop.windowsOn(Desktop.workspace).length)
                rows.push({
                    text: "Update with current arrangement",
                    glyph: "⟳",
                    run: () => Layouts.update(id)
                });
            return rows.concat([{
                    separator: true
                }, {
                    text: "Delete",
                    glyph: "✕",
                    run: () => Layouts.remove(id)
                }]);
        }
        out.push({
            separator: true
        }, {
            text: "Resize",
            glyph: "⤡",
            submenu: [["1x1", "Small 1×1"], ["2x1", "Wide 2×1"], ["2x2", "Large 2×2"], ["3x2", "Extra Wide 3×2"]].map(([size, text]) => ({
                        text: text,
                        glyph: "▦",
                        checked: Apps.sizeOf(tile) === size,
                        run: () => Apps.setSize(tile.id, size)
                    })).concat([{
                    separator: true
                }, {
                    text: "Enter Resize Mode",
                    glyph: "⤡",
                    run: () => editing = tile.id
                }])
        });
        const ours = [{
                separator: true
            }, {
                text: "Configure Tile",
                glyph: "✎",
                run: () => {
                    Ui.closeStart();
                    AppStore.open("tileconfig");
                }
            }].concat(Notifications.badges[tile.id] > 0 ? [{
                text: "Clear Notifications",
                glyph: "🔕",
                run: () => Notifications.readApp(tile.id)
            }] : []);
        if (!Apps.isApp(tile))
            return out.concat(ours);
        const openOn = {
            text: "Open on Workspace",
            glyph: "↗️",
            submenu: [1, 2, 3, 4, 5].filter(n => n !== Desktop.workspace).map(n => ({
                        text: "Workspace " + n,
                        run: () => {
                            Desktop.goTo(n);
                            open(tile, false);
                        }
                    }))
        };
        const another = {
            text: "New Window",
            glyph: "+",
            run: () => open(tile, false)
        };
        const closer = window => ({
                    text: "Close",
                    glyph: "✕",
                    run: () => windowAct("close", window.address)
                });
        if (windows.length === 0) {
            out.push(openOn);
        } else if (windows.length === 1) {
            out.push({
                text: "Window",
                glyph: "❐",
                submenu: windowRows(tile, windows[0]).concat([{
                        separator: true
                    }, another, openOn, closer(windows[0])])
            });
        } else {
            const best = [...windows].sort((a, b) => a.focusHistoryID - b.focusHistoryID)[0];
            out.push({
                text: "Windows (" + windows.length + ")",
                glyph: "❐",
                submenu: windows.map((w, i) => ({
                            text: "Window " + (i + 1) + " · Desktop " + Desktop.home(w),
                            glyph: w === best ? "●" : "○",
                            submenu: windowRows(tile, w).concat([{
                                    separator: true
                                }, closer(w)])
                        })).concat([{
                        separator: true
                    }, another, openOn, {
                        text: "Close All Windows",
                        glyph: "✕",
                        run: () => windows.forEach(w => windowAct("close", w.address))
                    }])
            });
        }
        return out.concat(ours);
    }

    function deskRows() {
        const settings = Apps.settingsTile;
        const out = [{
                text: "Refresh",
                glyph: "🔄",
                run: () => Quickshell.reload(false)
            }, {
                separator: true
            }, {
                text: "New Folder",
                glyph: "📁",
                run: () => {
                    Ui.closeStart();
                    Quickshell.execDetached(["sh", "-c", "d=$(xdg-user-dir DESKTOP 2>/dev/null || echo \"$HOME/Desktop\"); mkdir -p \"$d\";"
                        + " n=\"New Folder\"; i=2; while [ -e \"$d/$n\" ]; do n=\"New Folder $i\"; i=$((i+1)); done;"
                        + " mkdir \"$d/$n\" && xdg-open \"$d\""]);
                }
            }];
        if (Desktop.windowsOn(Desktop.workspace).length)
            out.push({
                text: "Save layout…",
                glyph: "⊞",
                run: () => Ui.askSave()
            });
        out.push({
            text: "Add snapshot here…",
            glyph: "❏",
            run: () => {
                Ui.closeStart();
                Ui.snapshotAsk = {
                    kind: "add"
                };
            }
        });
        out.push({
            separator: true
        }, {
            text: "Lock",
            glyph: "🔒",
            run: () => SessionState.lock()
        }, {
            text: "Power…",
            glyph: "⏻",
            run: () => SessionState.power()
        });
        if (settings)
            out.push({
                separator: true
            }, {
                text: "Settings",
                glyph: "⚙️",
                run: () => open(settings, false)
            });
        return out;
    }

    function ask(rows, x, y, bare) {
        help.open = false;
        glyph.show("menu");
        menu.ask(rows, x, y, bare);
    }

    // The nearest tile in a direction: one that overlaps across the way of
    // travel first, else the closest with sideways distance counted double.
    function move(dx, dy) {
        const list = matches;
        if (!list.length)
            return;
        if (!arrowed || !list.some(t => t.id === chosen)) {
            arrowed = true;
            chosen = list[0].id;
            reveal();
            return;
        }
        const from = rectOf(chosen);
        const centre = r => Qt.point(r.x + r.width / 2, r.y + r.height / 2);
        const here = centre(from);
        let overlapping = null;
        let overlapDistance = Infinity;
        let fallback = null;
        let score = Infinity;
        for (const tile of list) {
            if (tile.id === chosen)
                continue;
            const r = rectOf(tile.id);
            const there = centre(r);
            const along = dx ? there.x - here.x : there.y - here.y;
            const across = dx ? there.y - here.y : there.x - here.x;
            if (along * (dx || dy) <= 1)
                continue;
            const overlaps = dx ? r.y + r.height > from.y + 1 && r.y < from.y + from.height - 1
                : r.x + r.width > from.x + 1 && r.x < from.x + from.width - 1;
            if (overlaps) {
                if (Math.abs(along) < overlapDistance) {
                    overlapDistance = Math.abs(along);
                    overlapping = tile.id;
                }
            } else if (Math.abs(along) + Math.abs(across) * 2 < score) {
                score = Math.abs(along) + Math.abs(across) * 2;
                fallback = tile.id;
            }
        }
        const best = overlapping ?? fallback;
        if (best) {
            chosen = best;
            reveal();
        }
    }

    function reveal() {
        const r = rectOf(chosen);
        if (!r)
            return;
        if (r.x - 6 < board.contentX)
            board.contentX = Math.max(0, r.x - Theme.space.lg);
        else if (r.x + r.width + 6 > board.contentX + board.width)
            board.contentX = r.x + r.width + Theme.space.lg - board.width;
    }

    function select(index) {
        const tile = matches[index];
        if (!tile)
            return;
        arrowed = true;
        chosen = tile.id;
        reveal();
    }

    function pan(way) {
        if (!allApps)
            board.contentX = Math.max(0, Math.min(board.contentWidth - board.width, board.contentX + way * Math.max(200, board.width * 0.8)));
    }

    // Columns reflow as the zoom changes; the tile at `at` (board's own x) stays.
    function setZoom(value, at) {
        const next = Math.max(0.5, Math.min(2, Math.round(value * 20) / 20));
        if (next === zoom)
            return;
        const from = at ?? board.width / 2;
        const x = board.contentX + from;
        let held = null;
        let part = 0;
        for (const tile of matches) {
            const r = rectOf(tile.id);
            if (r.x <= x && x <= r.x + r.width) {
                held = tile.id;
                part = (x - r.x) / r.width;
                break;
            }
        }
        Apps.change("zoom", next);
        glyph.show("zoom");
        if (held) {
            const r = rectOf(held);
            settle.enabled = false;
            board.contentX = Math.max(0, Math.min(Math.max(0, columns.end - board.width), r.x + part * r.width - from));
            settle.enabled = Qt.binding(() => !board.dragging && !board.flicking);
        }
    }

    // The turnstile: tiles in view swing on a hinge at the board's left edge.
    function swing(entering) {
        const swings = Theme.allows("launcher");
        const spec = entering ? Theme.motion.turnstileIn : Theme.motion.turnstileOut;
        const inView = [];
        for (let i = 0; i < tiles.count; i++) {
            const item = tiles.itemAt(i);
            if (!item || !places.at[item.tile.id])
                continue;
            const left = item.x - board.contentX;
            if (!swings || left > board.width || left + item.width < 0) {
                item.settle();
                continue;
            }
            inView.push(item);
        }
        // The wave counts the columns and rows in view, left to right, top down.
        const distinct = key => [...new Set(inView.map(item => Math.round(item[key])))].sort((a, b) => a - b);
        const across = distinct("x");
        const down = distinct("y");
        for (const item of inView) {
            item.hingeX = board.contentX - item.x;
            item.camera = Math.max(600, board.width * 2);
            const delay = Math.min(spec.cap, (across.indexOf(Math.round(item.x)) + down.indexOf(Math.round(item.y))) * spec.stagger);
            if (entering)
                item.swingIn(delay);
            else
                item.swingOut(item.tile.id === launched ? spec.cap + 3 * spec.stagger : delay);
        }
    }

    function arrive() {
        if (!arriving || board.height <= 0 || board.width <= 0)
            return;
        arriving = false;
        swing(true);
    }

    function appear() {
        leaving.stop();
        query = "";
        chosen = "";
        arrowed = false;
        launched = "";
        allApps = false;
        editing = "";
        drag = null;
        help.open = false;
        menu.close();
        input.text = "";
        toList.stop();
        toTiles.stop();
        tilesView.y = 0;
        tilesView.opacity = 1;
        list.opacity = 0;
        list.active = false;
        board.contentX = 0;
        shown = true;
        arriving = true;
        input.forceActiveFocus();
        Qt.callLater(arrive);
    }

    function leave() {
        arriving = false;
        drag = null;
        menu.close();
        swing(false);
        leaving.restart();
    }

    // Where a carried tile would land: a side of the tile under the pointer.
    function carry(id, sceneX, sceneY) {
        const at = board.mapFromItem(null, sceneX, sceneY);
        const x = at.x + board.contentX;
        const y = at.y;
        let target = "";
        let edge = "";
        for (const tile of matches) {
            const r = rectOf(tile.id);
            if (tile.id === id || x < r.x || x > r.x + r.width || y < r.y || y > r.y + r.height)
                continue;
            const fx = (x - r.x) / r.width;
            const fy = (y - r.y) / r.height;
            target = tile.id;
            edge = Math.min(fx, 1 - fx) < Math.min(fy, 1 - fy) ? (fx < 0.5 ? "left" : "right") : (fy < 0.5 ? "top" : "bottom");
            break;
        }
        drag = {
            from: id,
            x: sceneX,
            y: sceneY,
            target: target,
            edge: edge
        };
    }

    screen: Desktop.screenNamed(Desktop.focusedMonitor?.name)
    visible: shown
    WlrLayershell.namespace: "modern-start"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: Ui.startOpen ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }
    color: "transparent"
    // On its way out it lets the pointer through.
    mask: Ui.startOpen ? null : nothing

    Region {
        id: nothing
    }

    onQueryChanged: {
        chosen = "";
        arrowed = false;
        board.contentX = 0;
        allApps = false;
        // A tile that was mid-swing must not stay turned.
        for (let i = 0; i < tiles.count; i++)
            tiles.itemAt(i)?.settle();
    }

    // The list comes up from below while the tiles leave upwards; on the way
    // back the tiles swing in again.
    onAllAppsChanged: {
        toList.stop();
        toTiles.stop();
        help.open = false;
        editing = "";
        drag = null;
        if (allApps) {
            list.active = true;
            list.item.current = -1;
            list.item.jumping = false;
            list.item.atButton = false;
            list.item.forceActiveFocus();
            toList.start();
        } else {
            tilesView.y = 0;
            tilesView.opacity = 1;
            input.forceActiveFocus();
            if (Ui.startOpen && !arriving)
                swing(true);
            if (list.active)
                toTiles.start();
        }
    }

    ParallelAnimation {
        id: toList

        NumberAnimation {
            target: tilesView
            property: "y"
            to: -48
            duration: Theme.ms(220)
            easing.type: Easing.BezierSpline
            easing.bezierCurve: [0.1, 0.9, 0.2, 1, 1, 1]
        }
        NumberAnimation {
            target: tilesView
            property: "opacity"
            to: 0
            duration: Theme.ms(220)
            easing.type: Easing.BezierSpline
            easing.bezierCurve: [0.1, 0.9, 0.2, 1, 1, 1]
        }
        NumberAnimation {
            target: list
            property: "y"
            from: 80
            to: 0
            duration: Theme.ms(350)
            easing.type: Easing.BezierSpline
            easing.bezierCurve: [0.1, 0.9, 0.2, 1, 1, 1]
        }
        NumberAnimation {
            target: list
            property: "opacity"
            from: 0
            to: 1
            duration: Theme.ms(350)
            easing.type: Easing.BezierSpline
            easing.bezierCurve: [0.1, 0.9, 0.2, 1, 1, 1]
        }
    }

    SequentialAnimation {
        id: toTiles

        ParallelAnimation {
            NumberAnimation {
                target: list
                property: "y"
                to: 80
                duration: Theme.ms(350)
                easing.type: Easing.BezierSpline
                easing.bezierCurve: [0.1, 0.9, 0.2, 1, 1, 1]
            }
            NumberAnimation {
                target: list
                property: "opacity"
                to: 0
                duration: Theme.ms(350)
                easing.type: Easing.BezierSpline
                easing.bezierCurve: [0.1, 0.9, 0.2, 1, 1, 1]
            }
        }
        ScriptAction {
            script: list.active = false
        }
    }

    // Super and an arrow, which Hyprland hands over while Start is up: down to
    // every app, up to the tiles, left and right to pan.
    function arrow(direction) {
        if (direction === "down")
            allApps = true;
        else if (direction === "up")
            allApps = false;
        else
            pan(direction === "right" ? 1 : -1);
    }

    Instantiator {
        model: ["left", "right", "up", "down"]

        GlobalShortcut {
            required property string modelData
            appid: "modern"
            name: "start_" + modelData
            onPressed: win.arrow(modelData)
        }
    }

    Connections {
        target: Ui

        function onStartOpenChanged() {
            Desktop.lua("modern.start_open = " + Ui.startOpen);
            placing.reset();
            if (Ui.startOpen)
                win.appear();
            else
                win.leave();
        }
    }

    Connections {
        target: Desktop

        function onUpdated() {
            const wanted = win.floatNext;
            if (!wanted)
                return;
            const fresh = Apps.windowsOf(wanted.id).find(w => !wanted.before.includes(w.address));
            if (!fresh)
                return;
            win.floatNext = null;
            if (!fresh.floating)
                Desktop.act("float", fresh.address);
        }
    }

    Timer {
        id: floatWait
        interval: 15000
        onTriggered: win.floatNext = null
    }

    Component.onCompleted: if (Ui.startOpen) appear()

    Timer {
        id: leaving
        interval: Theme.allows("launcher") ? Theme.ms(340) : 0
        onTriggered: win.shown = false
    }

    // Shown, out of the way while something is being placed, or leaving. The
    // timings hang off the change itself: a duration bound to the open flag is
    // read before it updates, and the screen would fade before the tiles swung.
    readonly property string phase: !Ui.startOpen ? "" : placing.active ? "placing" : "open"
    readonly property bool moves: Theme.allows("launcher")

    Rectangle {
        id: backdrop
        anchors.fill: parent
        color: Theme.background
        // A hint of the windows behind stays. It starts clearing as soon as the
        // screen is asked to leave, while the tiles are still swinging.
        opacity: win.phase === "open" ? 0.97 : 0

        Behavior on opacity {
            enabled: win.moves

            NumberAnimation {
                duration: 300
                easing.type: Easing.BezierSpline
                easing.bezierCurve: [0.25, 0.1, 0.35, 1, 1, 1]
            }
        }
    }

    Item {
        id: content
        anchors.fill: parent
        opacity: 0
        // Falls back out of the way while something is being placed.
        scale: placing.active ? 0.95 : 1

        states: [
            State {
                name: "open"
                when: win.phase === "open"

                PropertyChanges {
                    content.opacity: 1
                }
            },
            State {
                name: "placing"
                when: win.phase === "placing"
            }
        ]

        transitions: [
            Transition {
                to: "open"

                NumberAnimation {
                    property: "opacity"
                    duration: win.moves ? 160 : 0
                }
            },
            Transition {
                to: "placing"

                NumberAnimation {
                    property: "opacity"
                    duration: win.moves ? Theme.ms(Theme.motion.fast) : 0
                }
            },
            Transition {
                to: ""

                // Waits for the last tile to swing away.
                SequentialAnimation {
                    PauseAnimation {
                        duration: win.moves ? Theme.ms(240) : 0
                    }
                    NumberAnimation {
                        property: "opacity"
                        duration: win.moves ? Theme.ms(100) : 0
                    }
                }
            }
        ]

        Behavior on scale {
            NumberAnimation {
                duration: Theme.ms(367)
                easing.type: Easing.BezierSpline
                easing.bezierCurve: [0.1, 0.9, 0.2, 1, 1, 1]
            }
        }

        HoverHandler {
            id: pointer
        }

        PointHandler {
            acceptedButtons: Qt.AllButtons
            acceptedDevices: PointerDevice.Mouse | PointerDevice.Stylus
            onActiveChanged: {
                glyph.down = active;
                if (active)
                    glyph.pulse();
            }
        }

        // A press on the bare screen closes it; a right press asks for the menu.
        MouseArea {
            anchors.fill: parent
            acceptedButtons: Qt.LeftButton | Qt.RightButton
            onClicked: event => {
                if (event.button === Qt.RightButton)
                    win.ask(win.deskRows(), event.x, event.y, true);
                else
                    Ui.closeStart();
            }
        }

        // The tiles and their header, one of the two screens.
        Item {
            id: tilesView
            width: parent.width
            height: parent.height
            enabled: !win.allApps
            visible: opacity > 0

        // The header: all apps, the filter, the zoom and the help.
        Item {
            id: header
            width: parent.width
            height: Theme.size.startControl + 20
            z: 2

            // Presses between the controls stay here.
            MouseArea {
                anchors.fill: parent
            }

            RoundButton {
                id: every
                x: 16
                y: 12
                icon: "arrow-down"
                iconSize: 14
                label: "All apps"
                onClicked: win.allApps = true
            }

            Rectangle {
                id: filter
                x: every.x + every.width + 8
                y: 12
                width: Math.max(160, Math.min(352, zoomControl.x - x - 8))
                height: Theme.size.startControl
                color: Theme.surface
                border.color: win.query ? Theme.accent : Theme.border
                radius: Theme.radius.control

                // The ring the filter wears while it has the keyboard.
                Rectangle {
                    anchors.fill: parent
                    anchors.margins: -3
                    visible: input.activeFocus && !win.arrowed
                    color: "transparent"
                    border.color: Theme.focusRing
                    border.width: 2
                    radius: Theme.radius.control > 0 ? Theme.radius.control + 3 : 0
                }

                MouseArea {
                    id: filterArea
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.IBeamCursor
                    onClicked: {
                        win.arrowed = false;
                        input.forceActiveFocus();
                    }
                }

                Icon {
                    id: magnifier
                    x: 11
                    anchors.verticalCenter: parent.verticalCenter
                    name: "search"
                    size: 14
                    color: Theme.textMuted
                }

                TextInput {
                    id: input
                    anchors.left: magnifier.right
                    anchors.leftMargin: 8
                    anchors.right: count.left
                    anchors.rightMargin: 8
                    anchors.verticalCenter: parent.verticalCenter
                    color: Theme.text
                    selectionColor: Theme.accent
                    selectedTextColor: Theme.accentText
                    font.family: Theme.font
                    font.pixelSize: 12
                    clip: true
                    cursorVisible: activeFocus && !win.arrowed
                    onTextChanged: win.query = text

                    Keys.onPressed: event => {
                        const ctrl = event.modifiers & Qt.ControlModifier;
                        event.accepted = true;
                        if (placing.key(event))
                            return;
                        if (event.key === Qt.Key_Escape) {
                            if (win.drag)
                                win.drag = null;
                            else if (help.open)
                                help.open = false;
                            else if (win.editing)
                                win.editing = "";
                            else if (text)
                                text = "";
                            else
                                Ui.closeStart();
                        } else if ((event.key === Qt.Key_Return || event.key === Qt.Key_Enter) && event.modifiers & Qt.ShiftModifier) {
                            if (!event.isAutoRepeat)
                                win.pick(win.matches.find(t => t.id === win.chosen) ?? win.matches[0]);
                        } else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter) {
                            if (!event.isAutoRepeat)
                                win.open(win.matches.find(t => t.id === win.chosen) ?? win.matches[0], !!ctrl);
                        } else if (event.key === Qt.Key_Space && win.arrowed) {
                            win.open(win.matches.find(t => t.id === win.chosen), false);
                        } else if (!ctrl && event.key === Qt.Key_Left) {
                            win.move(-1, 0);
                        } else if (!ctrl && event.key === Qt.Key_Right) {
                            win.move(1, 0);
                        } else if (event.key === Qt.Key_Up) {
                            win.move(0, -1);
                        } else if (event.key === Qt.Key_Down) {
                            win.move(0, 1);
                        } else if (win.arrowed && !text && (event.key === Qt.Key_F2 || event.key === Qt.Key_Delete) && win.chosen.startsWith("layout:")) {
                            const id = win.chosen.slice(7);
                            if (event.key === Qt.Key_F2)
                                Layouts.askRename(id);
                            else
                                Layouts.remove(id);
                        } else if (event.key === Qt.Key_Home) {
                            win.select(0);
                        } else if (event.key === Qt.Key_End) {
                            win.select(win.matches.length - 1);
                        } else if (event.key === Qt.Key_PageDown) {
                            win.pan(1);
                        } else if (event.key === Qt.Key_PageUp) {
                            win.pan(-1);
                        } else if (ctrl && (event.key === Qt.Key_Plus || event.key === Qt.Key_Equal)) {
                            win.setZoom(win.zoom + 0.1);
                        } else if (ctrl && event.key === Qt.Key_Minus) {
                            win.setZoom(win.zoom - 0.1);
                        } else if (ctrl && event.key === Qt.Key_0) {
                            win.setZoom(1);
                        } else if (event.key === Qt.Key_Menu || (event.key === Qt.Key_F10 && event.modifiers & Qt.ShiftModifier)) {
                            const item = win.arrowed ? win.tileItem(win.chosen) : null;
                            if (item) {
                                const at = item.mapToItem(null, item.width / 2, item.height / 2);
                                win.ask(win.tileRows(item.tile), at.x, at.y);
                            }
                        } else {
                            event.accepted = false;
                        }
                    }
                }

                Label {
                    anchors.fill: input
                    visible: !input.text
                    text: "Type to filter apps"
                    color: Theme.textMuted
                }

                Label {
                    id: count
                    anchors.right: parent.right
                    anchors.rightMargin: clear.visible ? 35 : 11
                    anchors.verticalCenter: parent.verticalCenter
                    text: win.query ? win.matches.length + " of " + Apps.board.length : win.appCount + " apps"
                    color: Theme.textMuted
                    elide: Text.ElideNone
                }

                IconButton {
                    id: clear
                    visible: win.query !== ""
                    anchors.right: parent.right
                    anchors.rightMargin: 5
                    anchors.verticalCenter: parent.verticalCenter
                    size: 24
                    iconSize: 14
                    icon: "x"
                    onClicked: {
                        input.text = "";
                        input.forceActiveFocus();
                    }
                }
            }

            ZoomControl {
                id: zoomControl
                anchors.right: help.left
                anchors.rightMargin: 8
                y: 12
                value: win.zoom
                onMoved: value => win.setZoom(value)
            }

            StartHelp {
                id: help
                x: parent.width - width - 16
                y: 12
            }
        }

        Flickable {
            id: board
            // Six pixels up into the header, for the selected tile's ring.
            y: header.height - 6
            width: parent.width
            height: parent.height - y
            contentWidth: Math.max(width, win.columns.end)
            contentHeight: height
            flickableDirection: Flickable.HorizontalFlick
            boundsBehavior: Flickable.StopAtBounds
            // A mouse drag moves tiles, not the board.
            acceptedButtons: Qt.NoButton
            clip: true

            onHeightChanged: Qt.callLater(win.arrive)
            onWidthChanged: Qt.callLater(win.arrive)

            Behavior on contentX {
                id: settle
                enabled: !board.dragging && !board.flicking
                NumberAnimation {
                    duration: Theme.ms(Theme.motion.normal)
                    easing.type: Easing.OutCubic
                }
            }

            MouseArea {
                width: board.contentWidth
                height: board.height
                acceptedButtons: Qt.LeftButton | Qt.RightButton
                onClicked: event => {
                    if (event.button === Qt.RightButton) {
                        const at = mapToItem(null, event.x, event.y);
                        win.ask(win.deskRows(), at.x, at.y, true);
                    } else if (win.editing) {
                        win.editing = "";
                    } else {
                        Ui.closeStart();
                    }
                }
            }

            Repeater {
                id: tiles
                model: Apps.tiles

                Tile {
                    id: item
                    required property var modelData
                    readonly property var at: win.places.at[modelData.id] ?? null
                    readonly property var rect: at ? win.rectOf(modelData.id) : null

                    tile: modelData
                    visible: !!at
                    live: Liveliness.resolve(at?.w ?? 1, at?.h ?? 1, win.colWidth, win.rowHeight, win.gap, win.zoom)
                    windows: Ui.startOpen && Apps.isApp(modelData) ? Apps.windowsOf(modelData.id) : []
                    size: Apps.sizeOf(modelData)
                    x: rect?.x ?? 0
                    y: rect?.y ?? 0
                    width: rect?.width ?? win.colWidth
                    height: rect?.height ?? win.rowHeight
                    focused: win.arrowed && win.chosen === modelData.id
                    // Resize mode is the whole screen's: every app tile takes it.
                    editing: win.editing !== "" && Apps.isApp(modelData)
                    dragging: win.drag?.from === modelData.id
                    onOpened: keep => win.open(modelData, keep)
                    onOpenedFloating: win.openFloating(modelData)
                    onControlClaimed: {
                        win.arrowed = true;
                        win.chosen = modelData.id;
                    }
                    onMenuAsked: (x, y) => {
                        // Its menu is open: the tile is the chosen one.
                        win.arrowed = true;
                        win.chosen = modelData.id;
                        win.ask(win.tileRows(modelData), x, y);
                    }
                    onAct: (op, address) => win.windowAct(op, address)
                    onResized: size => Apps.setSize(modelData.id, size)
                    onDoneEditing: win.editing = ""
                    onHoldStarted: (x, y) => {
                        if (Apps.isApp(modelData) || modelData.kind === "layout")
                            placing.press(modelData, x, y);
                    }
                    onHoldEnded: {
                        if (placing.phase === "press" || !placing.phase)
                            placing.reset();
                    }
                    // In hand it is the size the press left it.
                    onHeld: (x, y) => placing.lift(x, y, width * sunk, height * sunk)
                    onHeldMoved: (x, y) => {
                        if (placing.phase === "drag")
                            placing.move(x, y);
                    }
                    onHeldReleased: {
                        placing.release();
                        Qt.callLater(() => lifted = false);
                    }
                    onDragStarted: (x, y) => {
                        if (win.query)
                            return;
                        win.arrowed = true;
                        win.chosen = modelData.id;
                        win.carry(modelData.id, x, y);
                    }
                    onDragMoved: (x, y) => {
                        if (win.drag)
                            win.carry(modelData.id, x, y);
                    }
                    onDropped: {
                        const drag = win.drag;
                        win.drag = null;
                        if (drag?.target)
                            Apps.moveTile(drag.from, drag.target, drag.edge === "right" || drag.edge === "bottom");
                    }
                }
            }

            WheelHandler {
                acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
                onWheel: event => {
                    if (event.modifiers & Qt.ControlModifier) {
                        win.setZoom(win.zoom + (event.angleDelta.y > 0 ? 0.1 : -0.1), event.x - board.contentX);
                        return;
                    }
                    const delta = event.angleDelta.x || event.angleDelta.y;
                    board.contentX = Math.max(0, Math.min(board.contentWidth - board.width, board.contentX - delta));
                }
            }

            PinchHandler {
                property real base: 1

                target: null
                onActiveChanged: if (active) base = win.zoom
                onActiveScaleChanged: if (active) win.setZoom(base * activeScale, centroid.position.x - board.contentX)
            }
        }

        // Near an edge, a carried tile pans the board.
        Timer {
            interval: 16
            repeat: true
            running: !!win.drag
            onTriggered: {
                const at = board.mapFromItem(null, win.drag.x, win.drag.y);
                const way = at.x > board.width - 48 ? 1 : at.x < 48 ? -1 : 0;
                const next = Math.max(0, Math.min(board.contentWidth - board.width, board.contentX + way * 10));
                if (next === board.contentX)
                    return;
                settle.enabled = false;
                board.contentX = next;
                settle.enabled = Qt.binding(() => !board.dragging && !board.flicking);
                win.carry(win.drag.from, win.drag.x, win.drag.y);
            }
        }

        Column {
            anchors.centerIn: parent
            anchors.verticalCenterOffset: 26
            visible: win.matches.length === 0
            spacing: 4

            Label {
                anchors.horizontalCenter: parent.horizontalCenter
                text: "Nothing matches “" + win.query + "”"
                font.pixelSize: 16
                font.weight: Font.Medium
            }

            Label {
                anchors.horizontalCenter: parent.horizontalCenter
                text: "Press Escape to clear the filter."
                color: Theme.textMuted
            }
        }

        }

        Loader {
            id: list
            width: parent.width
            height: parent.height
            active: false
            enabled: win.allApps
            focus: win.allApps
            sourceComponent: AllApps {
                screenHeight: win.screen?.height ?? height
                onOpened: (tile, keep) => win.open(tile, keep)
                onBack: win.allApps = false
            }
        }

        LaunchToast {
            id: toast
            anchors.right: parent.right
            anchors.rightMargin: 16
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 24
            z: 10
        }

        // What a drag looks like: the lifted tile, and on the tile below a bar
        // where it would go.
        Item {
            readonly property var from: win.drag ? Apps.tiles.find(t => t.id === win.drag.from) ?? null : null
            readonly property var source: win.drag ? win.rectOf(win.drag.from) : null
            readonly property var over: win.drag?.target ? win.rectOf(win.drag.target) : null

            anchors.fill: parent
            visible: !!from
            z: 20

            Rectangle {
                readonly property var r: parent.over
                readonly property string edge: win.drag?.edge ?? ""
                readonly property bool upright: edge === "left" || edge === "right"

                visible: !!r
                x: r ? (edge === "right" ? r.x + r.width : edge === "left" ? r.x - 4 : r.x) - board.contentX : 0
                y: r ? board.y + (edge === "bottom" ? r.y + r.height : edge === "top" ? r.y - 4 : r.y) : 0
                width: !r ? 0 : upright ? 4 : r.width
                height: !r ? 0 : upright ? r.height : 4
                color: Theme.accent
            }

            Rectangle {
                width: Math.min(parent.source?.width ?? 0, 180)
                height: Math.min(parent.source?.height ?? 0, 110)
                x: (win.drag?.x ?? 0) - width / 2
                y: (win.drag?.y ?? 0) - height / 2
                rotation: 2
                antialiasing: true
                opacity: 0.85
                color: parent.from ? Theme.tileColor(parent.from.color) : "transparent"

                Icon {
                    x: 8
                    y: 8
                    name: parent.parent.from?.glyph ?? ""
                    size: 18
                    color: Theme.tileText
                }

                Label {
                    x: 8
                    anchors.bottom: parent.bottom
                    anchors.bottomMargin: 8
                    width: parent.width - 16
                    text: parent.parent.from?.name ?? ""
                    color: Theme.tileText
                    font.weight: Font.DemiBold
                }
            }

            MouseArea {
                anchors.fill: parent
                enabled: false
                cursorShape: win.drag?.target ? Qt.SizeAllCursor : Qt.ClosedHandCursor
            }
        }

        CursorGlyph {
            id: glyph
            z: 25
            at: pointer.point.position
            mode: {
                if (!pointer.hovered || menu.visible || win.allApps)
                    return "";
                if (every.hovered || filterArea.containsMouse || zoomControl.hovered || help.hovered)
                    return "control";
                const x = at.x + board.contentX;
                const y = at.y - board.y;
                if (y >= 0) {
                    for (const tile of win.matches) {
                        const r = win.rectOf(tile.id);
                        if (x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height)
                            return win.tileItem(tile.id)?.overControl ? "control" : "tile";
                    }
                }
                return "idle";
            }
        }
    }

    PlaceLayer {
        id: placing
        anchors.fill: parent
        onPlaced: (tile, choice, slot, from) => win.place(tile, choice, slot, from)
    }

    // The menu, and a press anywhere else to put it away.
    MouseArea {
        anchors.fill: parent
        visible: menu.visible
        acceptedButtons: Qt.AllButtons
        onPressed: menu.close()
    }

    MenuList {
        id: menu

        function ask(rows, x, y, bare) {
            ringed = bare ?? false;
            items = rows;
            visible = true;
            menu.x = Math.max(8, Math.min(x, win.width - width - 8));
            menu.y = Math.max(8, Math.min(y, win.height - height - 8));
            replay();
            forceActiveFocus();
        }

        function close() {
            if (!visible)
                return;
            visible = false;
            input.forceActiveFocus();
        }

        visible: false
        width: implicitWidth
        height: implicitHeight
        onPicked: close()
        onBack: close()
    }
}
