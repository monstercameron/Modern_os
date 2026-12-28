pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io
import qs.services

// The agents (the prototype's features/agent). No model is behind them: a small
// matcher over the real windows, desktops, theme and keys answers, as in the
// prototype, and says so.
Singleton {
    id: root

    readonly property var adapters: [
        {
            id: "codex",
            label: "Codex"
        },
        {
            id: "claude-code",
            label: "Claude Code"
        }
    ]
    property string ade: "codex"
    readonly property string adeLabel: adapters.find(a => a.id === ade)?.label ?? "Codex"

    // The overlay's conversation, kept while it is closed.
    property var contextAddresses: []
    property var messages: []
    property int serial: 0

    // The agent window's own.
    property var transcript: []
    property bool windowOpen: false

    property var binds: []

    readonly property var suggestions: ["what is open?", "open settings", "workspaces", "shortcuts"]

    signal wantWindow

    function setAde(id) {
        ade = id;
        store.setText(JSON.stringify({
            ade: id
        }) + "\n");
    }

    FileView {
        id: store
        path: Apps.stateDir + "/agent.json"
        blockLoading: true
        printErrors: false
        Component.onCompleted: {
            try {
                const saved = JSON.parse(text());
                if (root.adapters.some(a => a.id === saved.ade))
                    root.ade = saved.ade;
            } catch (error) {}
        }
    }

    function openWindow() {
        const window = Desktop.windows.find(w => w.class === "org.quickshell" && w.title === "Agent");
        if (window) {
            Desktop.show(window);
            return;
        }
        windowOpen = true;
    }

    // On opening the overlay, the window in use is in context.
    function seed() {
        const window = Desktop.activeWindow;
        contextAddresses = window && window.workspace.id === Desktop.workspace ? [window.address] : [];
        keys.running = true;
    }

    function toggleContext(address) {
        contextAddresses = contextAddresses.includes(address) ? contextAddresses.filter(a => a !== address) : contextAddresses.concat([address]);
    }

    function place(window) {
        const home = Desktop.home(window);
        return Rooms.isRoom(home) ? "inside a snapshot" : "workspace " + home;
    }

    // A window as an agent is told about it.
    function describe(window) {
        return {
            address: window.address,
            app: Apps.lookOfWindow(window).name,
            title: window.title || Apps.lookOfWindow(window).name,
            place: place(window),
            state: Desktop.isHidden(window) ? "hidden" : window.fullscreen ? "fullscreen" : window.floating ? "floating" : "tiled",
            focused: window.address === Desktop.activeAddress
        };
    }

    function summarize(list) {
        if (!list.length)
            return "No window is in context.";
        return [list.length + " window" + (list.length === 1 ? "" : "s") + " in context:"].concat(list.map(w => w.title + " — " + w.app + " app, " + w.place + ", " + w.state + (w.focused ? ", focused" : ""))).join("\n");
    }

    function findApp(text) {
        const q = text.toLowerCase();
        // The prototype's apps and what is installed, its own first on a tie.
        // A name said in full beats a kind, and the longest name wins.
        const named = [...Apps.appTiles].sort((a, b) => b.name.length - a.name.length).find(a => q.includes(a.name.toLowerCase()));
        return named ?? Apps.appTiles.find(a => a.role && q.includes(a.role)) ?? null;
    }

    function named(window) {
        return window.title || Apps.lookOfWindow(window).name;
    }

    // Answer against the whole desktop. `targets` are the windows a request is
    // about; without them "the window" is the focused one. Null if unmatched.
    function run(text, targets) {
        const q = text.trim().toLowerCase();
        const windows = Desktop.windows;
        const picked = windows.filter(w => targets ? targets.includes(w.address) : w.address === Desktop.activeAddress);
        const nonePicked = targets ? "No window is in context. Add one first." : null;

        if (/^(open|launch|start|run)\b/.test(q)) {
            const app = findApp(q.replace(/^\w+\s*/, ""));
            if (!app)
                return "I could not tell which app you meant. Try \"open settings\", or ask \"what apps are there?\".";
            Apps.launch(app);
            return "Opened " + app.name + ".";
        }

        if (/^(close|quit|kill)\b/.test(q)) {
            // "close all these" means the selection, not the desktop.
            const selection = targets && /\b(these|those|selected|context)\b/.test(q);
            if (/\ball\b/.test(q) && !selection) {
                windows.forEach(w => Desktop.act("close", w.address));
                return "Closed " + windows.length + " window" + (windows.length === 1 ? "" : "s") + ".";
            }
            const app = selection ? null : findApp(q.replace(/^\w+\s*/, ""));
            let chosen = picked;
            if (app) {
                const open = Apps.windowsOf(app.id);
                const match = (targets && picked.find(w => open.some(o => o.address === w.address))) || open[0];
                chosen = match ? [match] : [];
            }
            if (!chosen.length)
                return app ? app.name + " is not open." : nonePicked || "Nothing is focused.";
            chosen.forEach(w => Desktop.act("close", w.address));
            return "Closed " + chosen.map(named).join(", ") + ".";
        }

        if (/workspace|desktop \d/.test(q)) {
            const n = parseInt(q.replace(/\D+/g, ""), 10);
            if (/move|send/.test(q) && n) {
                if (!picked.length)
                    return nonePicked || "Nothing is focused to move.";
                picked.forEach(w => Desktop.send(n, w.address));
                return "Moved " + picked.map(named).join(", ") + " to workspace " + n + ".";
            }
            if (n) {
                Desktop.goTo(n);
                return "Switched to workspace " + n + ".";
            }
            return [1, 2, 3, 4, 5].map(ws => {
                const on = Desktop.windowsOn(ws);
                return (ws === Desktop.workspace ? "→" : " ") + " " + ws + ": " + (on.length ? on.map(named).join(", ") : "empty");
            }).join("\n");
        }

        if (/float|untile/.test(q)) {
            if (!picked.length)
                return nonePicked || "Nothing is focused.";
            const out = picked.map(w => named(w) + " is now " + (w.floating ? "tiled" : "floating") + ".");
            picked.forEach(w => Desktop.act("float", w.address));
            return out.join("\n");
        }

        if (/tile|arrange|layout/.test(q)) {
            const tiled = windows.filter(w => !w.floating && !Desktop.isHidden(w) && w.workspace.id === Desktop.workspace);
            if (!tiled.length)
                return "Nothing is tiled on this workspace.";
            const where = Rooms.isRoom(Desktop.workspace) ? "Inside " : "On ";
            return where + Rooms.placeName(Desktop.workspace) + ", tiled:\n" + tiled.map(w => named(w) + " — " + w.size[0] + "x" + w.size[1] + " at " + w.at[0] + "," + w.at[1]).join("\n");
        }

        if (/what.*(open|running)|list windows|windows/.test(q)) {
            if (!windows.length)
                return "Nothing is open.";
            return windows.map(w => named(w) + " — " + place(w) + (w.floating ? ", floating" : ", tiled") + (Desktop.isHidden(w) ? ", minimized" : "")).join("\n");
        }
        if (/what apps|which apps|list apps/.test(q)) {
            const names = [...new Set(Apps.appTiles.map(a => a.name))];
            return names.length + " apps:\n" + names.join(", ");
        }

        if (/theme|colou?r|dark|light/.test(q)) {
            if (/dark|light/.test(q) && /switch|make|set|turn/.test(q))
                return "Use the palette button on the taskbar to switch — the desktop agent does not write theme state directly, so the change stays somewhere you can see and undo it.";
            const name = Theme.presets[Theme.preset]?.name ?? Theme.preset;
            return name + " (" + Theme.mode + "). accent " + Theme.accent + ", " + Theme.radius.window + "px radius, " + Theme.borderWidth + "px border, " + Theme.shadowLevel + " shadow.";
        }

        if (/shortcut|keybind|binding|hotkey|keys/.test(q))
            return "The window-manager modifier is Super.\n\n" + binds.slice(0, 14).join("\n");

        const routed = /^(ask|tell)\s+(\w+)/.exec(q);
        if (routed) {
            const app = findApp(routed[2]);
            if (!app)
                return "I do not know an app called \"" + routed[2] + "\".";
            const open = Apps.windowsOf(app.id)[0];
            if (!open)
                return app.name + " is not open. Say \"open " + app.name.toLowerCase() + "\" first.";
            Desktop.show(open);
            Consoles.ask(open.address, text.trim().replace(/^(ask|tell)\s+\w+\s*/i, ""));
            return "Passed that to " + app.name + ". Its console has the answer.";
        }

        if (/status|summary|state|how many/.test(q)) {
            const floating = windows.filter(w => w.floating).length;
            const hidden = windows.filter(w => Desktop.isHidden(w)).length;
            return [windows.length + " window" + (windows.length === 1 ? "" : "s") + " across 5 workspaces.", (Rooms.isRoom(Desktop.workspace) ? "In " : "On ") + Rooms.placeName(Desktop.workspace) + ": " + Desktop.windowsOn(Desktop.workspace).length + ".", floating + " floating, " + hidden + " minimized.", "Modifier: Super."].join("\n");
        }

        return null;
    }

    function send(raw) {
        const text = raw.trim();
        if (!text)
            return;
        const context = Desktop.windows.filter(w => contextAddresses.includes(w.address)).map(describe);
        const q = text.toLowerCase();
        const asks = /^(what|which|where|describe|summari[sz]e|explain|show|tell me about|about|status)\b/.test(q);
        const points = /\b(this|these|that|those|it|them|selected|selection|context)\b/.test(q);
        let reply = asks && points && !/theme|colou?r|shortcut|keys/.test(q) ? summarize(context) : run(text, context.map(w => w.address));
        if (reply === null)
            reply = "The local agent cannot answer that. It can describe, close, float or move the windows in context, and answer about the desktop.\n\n" + summarize(context);
        messages = messages.concat([
            {
                id: ++serial,
                from: "you",
                text: text,
                context: context.map(w => w.title)
            },
            {
                id: ++serial,
                from: "local",
                text: reply
            }
        ]);
    }

    function clear() {
        messages = [];
    }

    // The window's transcript, with the whole desktop to talk about.
    function ask(raw) {
        const text = raw.trim();
        if (!text)
            return;
        const reply = run(text, null) ?? "I did not understand that. I can open and close apps, switch or list workspaces, describe the layout, read the theme and shortcuts, and pass a question through with \"ask <app> …\".";
        transcript = transcript.concat([
            {
                id: ++serial,
                from: "you",
                text: text
            },
            {
                id: ++serial,
                from: "agent",
                text: reply
            }
        ]);
    }

    Process {
        id: keys
        command: ["hyprctl", "-j", "binds"]
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    root.binds = JSON.parse(text).filter(b => b.description).map(b => b.key.padEnd(10) + " " + b.description.split("|").pop());
                } catch (error) {}
            }
        }
    }
}
