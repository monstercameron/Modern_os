pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Hyprland
import "../components/lucide.js" as Lucide

// The window frames are drawn by the compositor plugin (plugin/). This hands it
// each app's icon and colour, and follows what it reports: drags and menus.
Singleton {
    id: root

    property var told: ({})
    // The window in hand, or null: { address, x, y } in layout pixels.
    property var drag: null
    // The desktop it was picked up on.
    property int dragFrom: 0
    property bool dragFloating: false
    // Where a carried tile would land, as hyprland.lua says: { slot, onto }.
    property var preview: null
    // "v" beside, "h" below, "" wherever it falls: the next window's place.
    property string split: ""
    // The desktop button under the window in hand (0 for none), set by the bar.
    property int overDesktop: 0
    // The window in hand is one the focus view has placed.
    property bool inView: false
    // The snap zone under the pointer while a floating window is dragged.
    property string zone: ""

    signal menu(string address, int x, int y)

    readonly property int bar: Theme.size.bar

    function describe() {
        for (const window of Desktop.windows) {
            const name = window.class;
            if (!name || told[name])
                continue;
            told[name] = true;
            const look = Apps.lookOfClass(name);
            const paths = Lucide.icons[look.glyph || "app-window"] ?? "";
            const color = "0xff" + String(Theme.tileColor(look.color)).slice(1);
            Desktop.lua("if hl.plugin.modern then hl.plugin.modern.look([==[" + name + "]==], [==[" + paths + "]==], " + color + ", [==[" + look.name + "]==]) end");
        }
    }

    // Borders, gaps and title bars take the theme too.
    function paint() {
        const look = Theme.look;
        const fields = ["accent", "accentText", "background", "surface", "surfaceAlt", "elevated", "chromeBorder", "border", "text", "textMuted", "danger"];
        const colors = fields.map(name => name + " = '" + look[name] + "'").join(", ");
        const motion = Theme.motion;
        const speed = motion.level === "none" ? 0 : motion.speed;
        Desktop.lua("modern.theme({ " + colors + ", radius = " + look.radius + ", borderWidth = " + look.borderWidth + ", windowGap = " + look.windowGap + ", shadow = '" + look.shadow + "', speed = " + speed + ", windows = " + Theme.allows("windowTransitions") + ", scales = " + (motion.level === "full") + " })");
    }

    Component.onCompleted: paint()

    Connections {
        target: Theme

        function onLookChanged() {
            root.paint();
        }

        function onMotionChanged() {
            root.paint();
        }
    }

    // The zone the pointer is in, from how close it is to the screen's sides.
    function zoneAt(x, y) {
        const monitor = Desktop.monitors.find(m => x >= m.x && x < m.x + m.width / m.scale && y >= m.y && y < m.y + m.height / m.scale);
        if (!monitor)
            return "";
        const w = monitor.width / monitor.scale;
        const h = monitor.height / monitor.scale;
        const px = x - monitor.x;
        const py = y - monitor.y;
        const edge = 12;
        const corner = 64;
        // Nothing snaps over the taskbar.
        if (py < bar)
            return "";
        const left = px <= edge;
        const right = px >= w - edge;
        const bottom = py >= h - edge;
        if (left && py <= bar + corner)
            return "tl";
        if (right && py <= bar + corner)
            return "tr";
        if ((left && py >= h - corner) || (bottom && px <= corner))
            return "bl";
        if ((right && py >= h - corner) || (bottom && px >= w - corner))
            return "br";
        if (left)
            return "left";
        if (right)
            return "right";
        if (bottom)
            return "bottom";
        return "";
    }

    function dragged(phase, address, x, y) {
        if (phase === "begin") {
            const window = Desktop.windows.find(w => w.address === address);
            dragFloating = !!window?.floating;
            dragFrom = window ? Desktop.home(window) : 0;
            inView = ["c", "s", "r"].includes(FocusView.managed[address]);
            overDesktop = 0;
            zone = "";
            preview = null;
            drag = {
                address: address,
                x: x,
                y: y
            };
        } else if (phase === "move" && drag) {
            drag = {
                address: address,
                x: x,
                y: y
            };
            zone = dragFloating ? zoneAt(x, y) : "";
        } else {
            if (phase === "end") {
                if (overDesktop > 0)
                    Desktop.lua("modern.drop('" + address + "', " + overDesktop + ")");
                else if (dragFloating && zoneAt(x, y) !== "")
                    Desktop.lua("modern.snap('" + address + "', '" + zoneAt(x, y) + "')");
            }
            drag = null;
            zone = "";
            overDesktop = 0;
        }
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
            if (event.name === "configreloaded") {
                // A reloaded plugin has forgotten them.
                root.told = {};
                root.describe();
                root.paint();
                return;
            }
            if (event.name !== "modern")
                return;
            const parts = event.data.split(",");
            if (parts[0] === "split") {
                root.split = parts[1];
            } else if (parts[0] === "preview") {
                const box = at => Number(parts[at + 2]) > 0 ? Qt.rect(...parts.slice(at, at + 4).map(Number)) : null;
                root.preview = {
                    slot: box(2),
                    onto: box(6),
                    label: parts.slice(10).join(",")
                };
            } else if (parts[0] === "placing")
                Placer.judged(parts[1], parts[2]);
            else if (parts[0] === "super")
                Ui.holdKeys(parts[1] === "down");
            else if (parts[0] === "menu")
                root.menu(parts[1], Number(parts[2]), Number(parts[3]));
            else if (parts[0] === "drag")
                root.dragged(parts[1], parts[2], Number(parts[3]), Number(parts[4]));
        }
    }
}
