pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io
import qs.apps

// Installed applications as start-screen tiles, and what the user has done to
// them: order, sizes and zoom, kept in the state directory.
Singleton {
    id: root

    readonly property string stateDir: (Quickshell.env("XDG_STATE_HOME") || Quickshell.env("HOME") + "/.local/state") + "/modern-shell"

    // The prototype's apps in its own order: how a real app is recognised as
    // one of them, then the glyph, colour and size its tile takes. First match
    // wins.
    readonly property var roles: [
        ["terminal", /(^|[\s.])(foot|terminal|console|kitty|alacritty|ghostty|konsole|wezterm)($|[\s.])/i, "terminal", "zinc", "1x1"],
        ["browser", /firefox|chromium|chrome|brave|epiphany|vivaldi|librewolf|zen.?browser|web.?browser/i, "globe", "sky", "2x1"],
        ["settings", /settings|control.?cent(er|re)|preferences/i, "settings", "neutral", "1x1"],
        ["text", /text.?editor|gedit|mousepad|\bkate\b|writer|omawrite|notepad/i, "file-text", "amber", "1x2"],
        ["voice", /whisper|dictat/i, "mic", "rose", "1x1"],
        ["music", /music|spotify|rhythmbox|amberol|lollypop|elisa/i, "music", "purple", "2x1"],
        ["video", /\bmpv\b|\bvlc\b|video|totem|showtime|celluloid|\bobs\b/i, "video", "teal", "1x1"],
        ["files", /nautilus|(^|\s)files($|\s)|thunar|dolphin|\bnemo\b|folio/i, "folder", "indigo", "1x2"],
        ["messages", /\bsignal\b|telegram|whatsapp|messages|messenger/i, "message-square", "cyan", "1x1"],
        ["email", /mail|thunderbird|geary/i, "mail", "red", "1x1"],
        ["calendar", /calendar/i, "calendar", "blue", "1x1"],
        ["notes", /obsidian|\bnotes?\b|joplin|sticky/i, "sticky-note", "yellow", "1x1"],
        ["tasks", /to.?do|\btasks\b|planify|errands/i, "square-check-big", "green", "1x1"],
        ["calculator", /calc/i, "calculator", "gray", "1x1"],
        ["pdf", /papers|\bpdf|evince|zathura|document.?viewer/i, "file-type", "crimson", "1x1"],
        ["photos", /loupe|image.?viewer|photos?\b|\bimv\b|shotwell/i, "image", "pink", "2x1"],
        ["camera", /camera|cheese|org\.gnome\.snapshot/i, "camera", "slate", "1x1"],
        ["recorder", /recorder|audacity/i, "mic", "orange", "1x1"],
        ["podcast", /podcast/i, "podcast", "violet", "1x1"],
        ["activity", /system.?monitor|btop|htop|\bresources\b/i, "activity", "green", "1x1"],
        ["disk", /\bdisks?\b|baobab|gparted/i, "hard-drive", "steel", "1x1"],
        ["weather", /weather/i, "cloud", "sky", "1x1"],
        ["maps", /\bmaps?\b/i, "map-pin", "lime", "2x1"],
        ["chat", /discord|slack|element|\bchat\b/i, "message-circle", "periwinkle", "1x1"],
        ["videocall", /\bzoom\b|\bmeet\b|teams/i, "video", "magenta", "1x1"],
        ["contacts", /contacts/i, "users", "fuchsia", "1x1"],
        ["code", /\bcode\b|vscod|codium|\bzed\b|vim|emacs/i, "code", "coal", "2x2"],
        ["database", /dbeaver|database|sqlite/i, "database", "cyan", "1x1"],
        ["drawing", /drawing|paint|krita|inkscape|gimp|pinta/i, "brush", "rose", "1x1"],
        ["slides", /impress|presentation/i, "presentation", "amber", "1x1"],
        ["clock", /clocks?\b/i, "clock", "stone", "1x1"],
        ["news", /\bnews\b|newsflash/i, "newspaper", "cyan", "2x1"],
        ["about", /about/i, "info", "slate", "1x1"]
    ]
    readonly property var categoryRules: [["TerminalEmulator", "terminal", "zinc"], ["WebBrowser", "globe", "sky"],
        ["AudioVideo", "music", "purple"], ["Game", "gamepad-2", "violet"], ["Development", "code", "coal"],
        ["Graphics", "image", "pink"], ["Office", "file-text", "amber"], ["Network", "globe", "cyan"], ["Settings", "settings", "neutral"],
        ["System", "activity", "steel"]]
    readonly property var fallbackColors: ["indigo", "teal", "violet", "slate", "cyan", "orange", "magenta", "periwinkle"]

    // Installed helpers nobody starts by hand. Found by filtering, not shown.
    readonly property var unlisted: ["foot-server", "footclient", "gnome-system-monitor-kde", "qv4l2", "qvidcap", "bssh", "bvnc", "avahi-discover"]

    property var saved: ({
            sizes: {},
            order: [],
            zoom: 1
        })

    readonly property var apps: {
        const list = [...DesktopEntries.applications.values].filter(e => !e.noDisplay).map(entry => {
            const look = lookOf(entry);
            return {
                id: entry.id,
                kind: "app",
                name: entry.name,
                role: look.role,
                rank: look.rank,
                glyph: look.glyph,
                color: look.color,
                size: look.size,
                entry: entry
            };
        });
        return list.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
    }

    // The music tile carries the player's controls whether or not a music app
    // is installed, as the prototype's board always has it.
    // Saved layouts are tiles too, ahead of the apps.
    readonly property var tiles: Layouts.saved.map(entry => ({
                id: "layout:" + entry.id,
                kind: "layout",
                name: entry.name,
                layout: entry,
                role: "",
                rank: -1,
                glyph: "layout-grid",
                color: "ink",
                size: "1x1"
            })).concat(appTiles)

    // The desktop agent is an app of the shell's own.
    readonly property var agentTile: ({
            id: "modern:agent",
            kind: "agent",
            name: "Agent",
            role: "agent",
            rank: roles.length,
            glyph: "sparkles",
            color: "fuchsia",
            size: "2x1"
        })

    // So is Settings, whatever settings programs are installed.
    readonly property var settingsTile: ({
            id: "modern:settings",
            kind: "settings",
            name: "Settings",
            role: "settings",
            rank: 2,
            glyph: "settings",
            color: "neutral",
            size: "1x1"
        })

    // The prototype's apps as tiles, in its order, Settings and Agent among
    // them where it has them.
    readonly property var ownTiles: AppStore.apps.map((a, i) => a.id === "settings" ? settingsTile : a.id === "agent" ? agentTile : {
            id: "modern:" + a.id,
            kind: "modern",
            app: a.id,
            name: a.name,
            role: a.id,
            rank: i,
            glyph: a.glyph,
            color: a.color,
            size: a.size
        })

    // Installed programs stay beside them.
    readonly property var appTiles: ownTiles.concat(apps)

    // The board in the order the user left it; anything new goes at the end.
    readonly property var board: {
        const byId = new Map(tiles.map(t => [t.id, t]));
        const out = [];
        for (const id of saved.order) {
            const tile = byId.get(id);
            if (tile && !unlisted.includes(id)) {
                out.push(tile);
                byId.delete(id);
            }
        }
        const fresh = tiles.filter(t => byId.has(t.id) && !unlisted.includes(t.id));
        return fresh.filter(t => t.kind === "layout").concat(out, fresh.filter(t => t.kind !== "layout"));
    }

    function rankOf(role) {
        return roles.findIndex(r => r[0] === role);
    }

    // What a desktop entry is on the board. An empty glyph means the app's own
    // icon is shown.
    function lookOf(entry) {
        const text = entry.id + " " + entry.name;
        const rank = roles.findIndex(r => r[1].test(text));
        if (rank >= 0) {
            const rule = roles[rank];
            return {
                role: rule[0],
                rank: rank,
                glyph: rule[2],
                color: rule[3],
                size: rule[4]
            };
        }
        const categories = [...(entry.categories ?? [])];
        const category = categoryRules.find(r => categories.includes(r[0]));
        let hash = 0;
        for (const char of entry.id)
            hash = (hash * 31 + char.charCodeAt(0)) % 997;
        return {
            role: "",
            rank: roles.length,
            glyph: category ? category[1] : "",
            color: category ? category[2] : fallbackColors[hash % fallbackColors.length],
            size: "1x1"
        };
    }

    // How to draw a running window: its desktop entry's name and icon.
    function lookOfWindow(window) {
        const mine = AppStore.appOf(window);
        if (mine)
            return {
                name: mine.name,
                glyph: mine.glyph,
                color: mine.color,
                entry: null
            };
        if (window.class === "org.quickshell" && window.title === "Settings")
            return {
                name: "Settings",
                glyph: "settings",
                color: "neutral",
                entry: null
            };
        // A snapshot tile goes by its own name.
        if (window.class === "org.quickshell" && window.title === "Agent")
            return {
                name: "Agent",
                glyph: "sparkles",
                color: "fuchsia",
                entry: null
            };
        if (window.class === "org.quickshell")
            return {
                name: window.title,
                glyph: "layers",
                color: "emerald",
                entry: null
            };
        return lookOfClass(window.class);
    }

    function lookOfClass(windowClass) {
        // A saved layout names the shell's own apps by their ids.
        const own = ownTiles.find(t => t.id === windowClass);
        if (own)
            return {
                name: own.name,
                glyph: own.glyph,
                color: own.color,
                entry: null
            };
        const entry = DesktopEntries.heuristicLookup(windowClass);
        if (entry) {
            const look = lookOf(entry);
            return {
                name: entry.name,
                glyph: look.glyph,
                color: look.color,
                entry: entry
            };
        }
        const rule = roles.find(r => r[1].test(windowClass));
        return {
            name: windowClass || "Window",
            glyph: rule ? rule[2] : "app-window",
            color: rule ? rule[3] : "slate",
            entry: null
        };
    }

    // The id of the shell's own app a window is, or "".
    function shellApp(window) {
        if (window.class !== "org.quickshell")
            return "";
        const mine = AppStore.appOf(window);
        if (mine)
            return "modern:" + mine.id;
        return window.title === "Settings" ? "modern:settings" : window.title === "Agent" ? "modern:agent" : "";
    }

    // An installed program or one of the shell's own: both are apps to the user.
    function isApp(tile) {
        return tile.kind === "app" || tile.kind === "settings" || tile.kind === "agent" || tile.kind === "modern";
    }

    // The app's windows, oldest first, so each keeps its number.
    function windowsOf(id) {
        return Desktop.windows.filter(w => (shellApp(w) || DesktopEntries.heuristicLookup(w.class)?.id) === id)
            .sort((a, b) => String(a.stableId).localeCompare(String(b.stableId)));
    }

    function iconPath(entry) {
        return entry && entry.icon ? Quickshell.iconPath(entry.icon, true) : "";
    }

    function sizeOf(tile) {
        return saved.sizes[tile.id] ?? tile.size;
    }

    function change(key, value) {
        const next = Object.assign({}, saved);
        next[key] = value;
        saved = next;
        file.setText(JSON.stringify(next, null, 2) + "\n");
    }

    // The same from an imported file.
    function restore(data) {
        saved = {
            sizes: data?.sizes ?? {},
            order: data?.order ?? [],
            zoom: data?.zoom ?? 1
        };
        file.setText(JSON.stringify(saved, null, 2) + "\n");
    }

    // Tile order, sizes and zoom as first shown.
    function reset() {
        saved = {
            sizes: {},
            order: [],
            zoom: 1
        };
        file.setText(JSON.stringify(saved, null, 2) + "\n");
    }

    function setSize(id, size) {
        change("sizes", Object.assign({}, saved.sizes, {
            [id]: size
        }));
    }

    // Puts tile `from` just before or after tile `to`.
    function moveTile(from, to, after) {
        const ids = board.map(t => t.id);
        if (from === to || !ids.includes(from) || !ids.includes(to))
            return;
        const rest = ids.filter(id => id !== from);
        rest.splice(rest.indexOf(to) + (after ? 1 : 0), 0, from);
        change("order", rest);
    }

    function launch(tile) {
        if (tile.kind === "modern")
            AppStore.open(tile.app);
        else if (tile.kind === "agent")
            Agent.openWindow();
        else if (tile.kind === "settings")
            Prefs.open();
        else if (tile.kind === "app")
            Desktop.launch([...tile.entry.command], tile.entry.runInTerminal);
    }

    function read() {
        const text = file.text();
        if (!text)
            return;
        try {
            const data = JSON.parse(text);
            saved = {
                sizes: data.sizes ?? {},
                order: data.order ?? [],
                zoom: data.zoom ?? 1
            };
        } catch (error) {
            console.warn("start screen state is not valid JSON:", error);
        }
    }

    FileView {
        id: file
        path: root.stateDir + "/start.json"
        blockLoading: true
        atomicWrites: true
        printErrors: false
    }

    Component.onCompleted: {
        Quickshell.execDetached(["mkdir", "-p", stateDir]);
        read();
    }
}
