import QtQuick
import Quickshell
import Quickshell.Wayland
import Quickshell.Widgets
import Quickshell.Services.SystemTray
import qs.services
import qs.session
import qs.components

PanelWindow {
    id: bar

    required property var modelData

    readonly property var monitor: Desktop.monitorFor(modelData.name)
    readonly property int desktop: monitor ? monitor.activeWorkspace.id : 1
    // A carried window is not this desktop's until it is let go here.
    readonly property var here: Desktop.windows.filter(w => w.workspace.id === desktop
        && !(Frames.drag?.address === w.address && desktop !== Frames.dragFrom))
    readonly property bool hasTiles: here.some(w => !w.floating)
    readonly property bool startHere: Ui.startOn(monitor)

    screen: modelData
    WlrLayershell.namespace: "modern-bar"
    WlrLayershell.layer: WlrLayer.Top
    WlrLayershell.keyboardFocus: keys ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None

    // The keyboard on the bar (Super+F6): arrows step along it, as along a
    // toolbar.
    readonly property bool keys: Ui.region === "bar" && !!monitor && monitor.name === Desktop.focusedMonitor?.name
    property var stop: null
    property rect ring

    function stops() {
        const out = [];
        const walk = item => {
            if (!item.visible || !item.enabled || item.skipStop)
                return;
            if (typeof item.barStop === "function") {
                out.push(item);
                return;
            }
            for (const child of item.children)
                walk(child);
        };
        walk(contentItem);
        return out.sort((a, b) => a.mapToItem(null, 0, 0).x - b.mapToItem(null, 0, 0).x);
    }

    function take(item) {
        stop = item ?? null;
        if (!stop)
            return;
        const at = stop.mapToItem(null, 0, 0);
        ring = Qt.rect(at.x, at.y, stop.width, stop.height);
    }

    function keyed(event) {
        const items = stops();
        const at = items.indexOf(stop);
        const step = n => take(items[((Math.max(0, at) + n) % items.length + items.length) % items.length]);
        switch (event.key) {
        case Qt.Key_Left:
        case Qt.Key_Backtab:
            step(-1);
            break;
        case Qt.Key_Right:
        case Qt.Key_Tab:
            step(1);
            break;
        case Qt.Key_Home:
            take(items[0]);
            break;
        case Qt.Key_End:
            take(items[items.length - 1]);
            break;
        case Qt.Key_Return:
        case Qt.Key_Enter:
        case Qt.Key_Space:
            if (stop) {
                const stays = !!stop.barStays;
                stop.barStop();
                if (!stays)
                    Ui.region = "";
            }
            break;
        case Qt.Key_Menu:
            stop?.barMenu?.();
            Ui.region = "";
            break;
        case Qt.Key_F10:
            if (event.modifiers & Qt.ShiftModifier) {
                stop?.barMenu?.();
                Ui.region = "";
            }
            break;
        case Qt.Key_Escape:
            Ui.region = "";
            break;
        default:
            return;
        }
        event.accepted = true;
    }

    onKeysChanged: {
        if (!keys) {
            stop = null;
            return;
        }
        // The window in use, else this desktop's cell, else the first.
        const items = stops();
        take(items.find(i => i.barRank === 2) ?? items.find(i => i.barRank === 1) ?? items[0]);
        keyhole.forceActiveFocus();
    }

    Item {
        id: keyhole
        focus: true
        Keys.onPressed: event => bar.keyed(event)
    }

    // The ring sits just inside the control, in the label's colour on an accent fill.
    Rectangle {
        visible: bar.keys && !!bar.stop
        z: 10
        x: bar.ring.x
        y: bar.ring.y
        width: bar.ring.width
        height: bar.ring.height
        radius: Theme.radius.control
        color: "transparent"
        border.width: bar.stop?.barThin ? 1 : 2
        border.color: bar.stop?.barAccent ? Theme.accentText : Theme.focusRing
    }
    anchors {
        top: true
        left: true
        right: true
    }
    implicitHeight: Theme.size.bar
    color: Theme.surface

    Rectangle {
        anchors.bottom: parent.bottom
        width: parent.width
        height: 1
        color: Theme.border
    }

    // A right press on the bare bar.
    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.RightButton
        // Ringed only with nothing open: in the demo a window that held the
        // focus keeps the ring off the menu.
        onClicked: event => menu.openAt(event.x, event.y, bar.barRows(), Desktop.windowsOn(bar.desktop).length === 0)
    }

    function barRows() {
        const rows = [
            {
                text: "Close All Windows",
                glyph: "✕",
                run: () => Desktop.windowsOn(bar.desktop).forEach(w => Desktop.act("close", w.address))
            },
            {
                separator: true
            },
            {
                text: "Tile Windows Horizontally",
                glyph: "⊞",
                run: () => Desktop.lua("modern.arrange('columns')")
            },
            {
                text: "Cascade Windows",
                glyph: "↘️",
                run: () => Desktop.lua("modern.arrange('cascade')")
            },
            {
                text: "Add snapshot here…",
                glyph: "❏",
                run: () => Ui.snapshotAsk = {
                        kind: "add"
                    }
            },
            {
                separator: true
            },
            {
                text: "Lock",
                glyph: "🔒",
                run: () => SessionState.lock()
            },
            {
                text: "Power…",
                glyph: "⏻",
                run: () => SessionState.power()
            },
            {
                separator: true
            },
            {
                text: "Taskbar Settings",
                glyph: "⚙️",
                run: () => Prefs.open()
            }
        ];
        if (Desktop.windowsOn(bar.desktop).length)
            rows.splice(4, 0, {
                text: "Save layout…",
                glyph: "⊞",
                run: () => Ui.askSave()
            });
        return rows;
    }

    // A window's items for crossing layers: up out of a snapshot, or into one
    // beside it.
    function layerRows(window) {
        const rows = [];
        if (Rooms.isRoom(bar.desktop)) {
            const own = Rooms.windowOf(bar.desktop);
            rows.push({
                text: "Move up a layer",
                glyph: "⤴",
                run: () => Desktop.send(own ? Desktop.home(own) : Rooms.home(bar.desktop), window.address)
            });
        }
        const mine = Rooms.tileAt(window.address);
        for (const other of Desktop.windows.filter(w => w.workspace.id === bar.desktop && w.address !== window.address)) {
            const tile = Rooms.tileAt(other.address);
            // Never into itself, or into something it holds.
            if (tile && !(mine && Rooms.path(tile.roomId).some(l => l.roomId === mine.roomId)))
                rows.push({
                    text: "Move into " + tile.name,
                    glyph: "⤵",
                    run: () => Desktop.send(tile.roomId, window.address)
                });
        }
        return rows;
    }

    function tileRows(window, tile) {
        const layers = layerRows(window);
        return [{
                text: "Open",
                glyph: "▶️",
                run: () => Rooms.enter(tile.roomId)
            }, {
                text: "Rename…",
                glyph: "✎",
                run: () => Ui.snapshotAsk = {
                        kind: "rename",
                        roomId: tile.roomId
                    }
            }, {
                separator: true
            }, {
                text: "Float or tile",
                glyph: "❐",
                run: () => Desktop.act("float", window.address)
            }].concat(layers, [{
                separator: true
            }, {
                text: "Close",
                glyph: "✕",
                run: () => Desktop.act("close", window.address)
            }]);
    }

    function windowRows(window) {
        const rows = [
            {
                text: "Minimize",
                glyph: "−",
                run: () => Desktop.act("hide", window.address)
            },
            {
                text: "Maximize",
                glyph: "□",
                run: () => {
                    if (window.hidden)
                        Desktop.act("unhide", window.address);
                    Desktop.act("maximize", window.address);
                }
            }
        ];
        if (window.floating && !window.maximized)
            rows.push({
                text: "Center on screen",
                glyph: "◎",
                run: () => Desktop.act("center", window.address)
            });
        rows.push(...layerRows(window), {
            separator: true
        });
        if (Desktop.windowsOn(bar.desktop).length)
            rows.push({
                text: "Save layout…",
                glyph: "⊞",
                run: () => Ui.askSave()
            });
        rows.push({
            text: "Close",
            glyph: "✕",
            run: () => Desktop.act("close", window.address)
        });
        return rows;
    }

    // The window's own menu, from a right press on its title bar.
    function frameRows(address) {
        const window = Desktop.windows.find(w => w.address === address);
        if (!window)
            return [];
        const tile = Rooms.tileAt(address);
        if (tile)
            return tileRows(window, tile);
        const maximized = window.fullscreen !== 0;
        // In the focus view: in or out of the middle, and which side.
        const inView = !!FocusView.views[bar.desktop];
        const seat = inView ? FocusView.managed[address] : undefined;
        const rows = [];
        if (seat === "r") {
            const side = (text, glyph, how) => ({
                text: text,
                glyph: glyph,
                run: () => FocusView.side(address, how)
            });
            rows.push({
                text: "Add to center",
                glyph: "⊕",
                run: () => FocusView.dispatch({
                        type: "view/place",
                        id: address
                    })
            }, {
                text: "Move to side",
                glyph: "◫",
                submenu: [side("Top", "▲", {
                        side: "top"
                    }), side("Right", "▶️", {
                        side: "right"
                    }), side("Bottom", "▼", {
                        side: "bottom"
                    }), side("Left", "◀️", {
                        side: "left"
                    }), {
                        separator: true
                    }, side("Earlier on this side", "", {
                        step: -1
                    }), side("Later on this side", "", {
                        step: 1
                    }), {
                        separator: true
                    }, side("Arrange along top and left", "◰", {
                        preset: ["top", "left"]
                    }), side("Arrange sides automatically", "", {})]
            }, {
                separator: true
            });
        } else if (seat === "s") {
            rows.push({
                text: "Send to ring",
                glyph: "⊖",
                run: () => FocusView.dispatch({
                        type: "view/remove",
                        id: address
                    })
            }, {
                separator: true
            });
        }
        if (!inView)
            rows.push({
                text: "Minimize",
                glyph: "−",
                run: () => Desktop.act("hide", address)
            });
        rows.push(
            {
                text: maximized ? "Restore" : "Maximize",
                glyph: maximized ? "🔻" : "□",
                run: () => Desktop.act("maximize", address)
            });
        if (!maximized && (!inView || window.floating)) {
            rows.push({
                separator: true
            });
            for (const [text, glyph, cell] of [["Snap Left", "◀️", "left"], ["Snap Right", "▶️", "right"], ["Snap Top", "▲", "top"], ["Snap Bottom", "▼", "bottom"]])
                rows.push({
                    text: text,
                    glyph: glyph,
                    run: () => Desktop.lua("modern.snap('" + address + "', '" + cell + "')")
                });
            if (window.floating)
                rows.push({
                    text: "Center on screen",
                    glyph: "◎",
                    run: () => Desktop.act("center", address)
                });
        }
        const layers = layerRows(window);
        if (layers.length)
            rows.push({
                separator: true
            }, ...layers);
        rows.push({
            separator: true
        }, {
            text: "Move",
            glyph: "✥",
            run: () => Desktop.lua("modern.resize_mode()")
        }, {
            text: "Resize",
            glyph: "⤡",
            run: () => Desktop.lua("modern.resize_mode()")
        }, {
            separator: true
        }, {
            text: "Save layout…",
            glyph: "⊞",
            run: () => Ui.askSave()
        }, {
            text: "About",
            glyph: "ℹ️",
            run: () => {
                Ui.closePopovers();
                Ui.about = address;
            }
        }, {
            text: "Close",
            glyph: "✕",
            run: () => Desktop.act("close", address)
        });
        return rows;
    }

    Connections {
        target: Frames

        function onMenu(address, x, y) {
            const monitor = bar.monitor;
            if (!monitor || x < monitor.x || x >= monitor.x + monitor.width / monitor.scale)
                return;
            menu.openAt(x - monitor.x, y - monitor.y, bar.frameRows(address));
        }
    }

    Row {
        id: left
        x: 20
        height: parent.height - 1
        spacing: 4

        // The start button.
        Item {
            width: 28
            height: parent.height

            Rectangle {
                id: start
                y: 8
                width: 24
                height: 24
                radius: Theme.radius.control
                color: bar.startHere ? Theme.accent : "transparent"
                border.color: bar.startHere ? Theme.accent : Theme.border

                Icon {
                    anchors.centerIn: parent
                    name: "layout-grid"
                    size: 14
                    color: bar.startHere ? Theme.accentText : Theme.text
                }

                MouseArea {
                    id: startArea
                    function barStop() {
                        Ui.closePopovers();
                        Ui.toggleStart();
                    }
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: {
                        Ui.closePopovers();
                        Ui.toggleStart();
                    }
                    PressFeedback {
                        ink: bar.startHere ? Theme.accentText : Theme.text
                    }
                }

                Tooltip {
                    target: start
                    shown: startArea.containsMouse
                    text: bar.startHere ? "Close the start screen" : "Open the start screen"
                }
            }
        }

        Item {
            width: desktops.width + 12 + 1 + 12
            height: parent.height

            Workspaces {
                id: desktops
                y: 8
                current: {
                    Rooms.revision;
                    return Rooms.home(bar.desktop);
                }
                monitor: bar.monitor
            }

            Rectangle {
                x: desktops.width + 12
                y: 8
                width: 1
                height: 24
                color: Theme.border
            }
        }

        LayerTrail {
            y: 7
            desktop: bar.desktop
        }

        BarButton {
            y: 8
            small: true
            icon: "ring"
            expanded: !!FocusView.views[bar.desktop] && !bar.startHere
            opacity: bar.hasTiles ? 1 : 0.4
            tip: bar.hasTiles ? (FocusView.views[bar.desktop] ? "Leave focus view" : "Focus view") + " (Super+Alt+F)" : "Focus view needs a tiled window"
            onClicked: {
                if (!bar.hasTiles)
                    return;
                Ui.closePopovers();
                if (Ui.startOpen) {
                    Ui.closeStart();
                    if (!FocusView.on)
                        FocusView.toggle();
                } else {
                    FocusView.toggle();
                }
            }
        }

        BarButton {
            y: 8
            small: true
            icon: "bookmark-plus"
            iconSize: 15
            opacity: bar.here.length > 0 ? 1 : 0.4
            tip: "Save layout (Super+Alt+L)"
            onClicked: if (bar.here.length > 0) Ui.askSave()
        }

        // In the focus view the tiles fill the desktop, so the hidden-windows
        // chip comes up here rather than lie over one of them.
        Rectangle {
            readonly property int count: Desktop.hidden.filter(w => Desktop.home(w) === bar.desktop).length

            y: 8
            width: Math.ceil(hiddenRow.implicitWidth) + 18
            height: 24
            visible: !!FocusView.views[bar.desktop] && !bar.startHere && count > 0
            radius: Theme.radius.window
            color: Theme.surface
            border.color: Theme.border
            opacity: hiddenArea.containsMouse ? 1 : 0.8

            Row {
                id: hiddenRow
                anchors.centerIn: parent
                spacing: 6

                Icon {
                    anchors.verticalCenter: parent.verticalCenter
                    name: "eye-off"
                    size: 12
                    color: Theme.textMuted
                }
                Label {
                    anchors.verticalCenter: parent.verticalCenter
                    text: parent.parent.count + " hidden"
                    font.pixelSize: 11
                    color: Theme.textMuted
                }
            }

            MouseArea {
                id: hiddenArea
                function barStop() {
                    Ui.hiddenOpen = true;
                }
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: Ui.hiddenOpen = true
                PressFeedback {}
            }
        }
    }

    WindowStrip {
        x: left.x + left.width + 8
        width: Math.max(0, right.x - x - 8)
        height: parent.height - 1
        desktop: bar.desktop
        barWindow: bar
        preview: preview
        onMenuAsked: (window, x, y) => menu.openAt(x, y, bar.windowRows(window))
    }

    Row {
        id: right
        anchors.right: parent.right
        anchors.rightMargin: 12
        height: parent.height - 1
        spacing: 8

        // Icons that running programs keep in a tray.
        Repeater {
            model: SystemTray.items

            BarButton {
                id: item
                required property var modelData

                y: 6
                tip: modelData.tooltipTitle || modelData.title || modelData.id
                onClicked: {
                    if (modelData.onlyMenu && modelData.hasMenu) {
                        const at = item.mapToItem(null, 0, item.height + 8);
                        modelData.display(bar, at.x, at.y);
                    } else {
                        modelData.activate();
                    }
                }

                IconImage {
                    anchors.centerIn: parent
                    implicitSize: 16
                    source: item.modelData.icon
                }
            }
        }

        BarButton {
            y: 6
            icon: "bot"
            expanded: Ui.agentOpen
            tip: "Agent overlay"
            onClicked: Ui.toggleAgent()
        }

        BarButton {
            y: 6
            icon: "palette"
            expanded: Ui.themeOpen
            tip: "Theme and accent"
            onClicked: Ui.toggleTheme()

            Rectangle {
                anchors.right: parent.right
                anchors.bottom: parent.bottom
                anchors.margins: 2
                width: 8
                height: 8
                radius: 4
                color: Theme.accent
            }
        }

        Tray {
            y: 6
            barWindow: bar
        }
    }

    Preview {
        id: preview
        barWindow: bar
    }

    ContextMenu {
        id: menu
        parentWindow: bar
    }
}
