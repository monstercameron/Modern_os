pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Hyprland
import qs.services
import qs.apps

// The in-app console (the prototype's features/apps/AppConsole): which windows
// have their drawer open, its tabs, its size and the side it docks on. The
// plugin keeps the room in the window's frame and draws the resting strip;
// overlays/ConsoleDrawer.qml draws the drawer over that room.
Singleton {
    id: root

    readonly property int defaultHeight: 260
    readonly property int defaultWidth: 320
    readonly property int minHeight: 128
    readonly property int minWidth: 240
    readonly property int minApp: 96
    readonly property int minAppWidth: 240
    readonly property var suggestions: ["what is this?", "float", "maximize"]

    property var open: ({})    // address -> true
    property var rects: ({})   // address -> the drawer's place, from the plugin
    property var applied: ({}) // address -> { side, size } as told to the plugin
    property var tabs: ({})    // address -> { list, active }
    property int serial: 0
    // The drawer the keyboard is in.
    property string engaged: ""

    // One choice of side for all of them; a size per app and side.
    property string layout: "bottom"
    property var heights: ({})
    property var widths: ({})

    readonly property var openList: Object.keys(open)
    // By window, how tall the header is that an app of ours draws itself. Its
    // drawer goes inside the window, under that header at the side, and the app
    // leaves it the room (patched Hyprland only).
    property var headers: ({})

    // The patched Hyprland draws each drawer as part of its window.
    readonly property bool attached: attachedFile.text().trim() === "1"

    FileView {
        id: attachedFile
        path: Quickshell.env("XDG_RUNTIME_DIR") + "/modern-attaches-" + Quickshell.env("HYPRLAND_INSTANCE_SIGNATURE")
        blockLoading: true
        watchChanges: true
        printErrors: false
        onFileChanged: reload()
    }

    function setHeader(address, height) {
        if (!address || headers[address] === height)
            return;
        headers = Object.assign({}, headers, {
            [address]: height
        });
        apply(address);
    }

    // What the app must leave free for a drawer inside it, at one edge.
    function inset(address, side) {
        const has = applied[address];
        return has?.under !== undefined && has.side === side ? has.size : 0;
    }

    function windowAt(address) {
        return Desktop.windows.find(w => w.address === address) ?? null;
    }

    function nameOf(address) {
        const window = windowAt(address);
        return window ? Apps.lookOfWindow(window).name : "";
    }

    function save() {
        store.setText(JSON.stringify({
            layout: layout,
            heights: heights,
            widths: widths
        }) + "\n");
    }

    FileView {
        id: store
        path: Apps.stateDir + "/console.json"
        blockLoading: true
        printErrors: false
        Component.onCompleted: {
            try {
                const saved = JSON.parse(text());
                root.layout = saved.layout === "side" ? "side" : "bottom";
                root.heights = saved.heights ?? {};
                root.widths = saved.widths ?? {};
            } catch (error) {}
        }
    }

    // The room the app and the drawer share, along either axis. What the plugin
    // already keeps counts, or the app's own size once nothing is applied.
    function space(window) {
        const has = applied[window.address];
        return {
            w: window.size[0] + (has?.side && has.under === undefined ? has.size : 0),
            h: window.size[1] + (has ? (has.side || has.under !== undefined ? 0 : has.size) : 25)
        };
    }

    function canSide(address) {
        const window = windowAt(address);
        return !window || space(window).w >= minWidth + minAppWidth;
    }

    // What the drawer should take of the window now.
    function wanted(address) {
        const window = windowAt(address);
        if (!window)
            return null;
        const room = space(window);
        const side = layout === "side" && room.w >= minWidth + minAppWidth;
        const name = window.class || "window";
        if (side) {
            const size = widths[name] ?? defaultWidth;
            const beside = {
                side: true,
                size: Math.round(Math.min(Math.max(size, minWidth), Math.max(minWidth, room.w - minAppWidth)))
            };
            if (attached && headers[address] !== undefined)
                beside.under = headers[address];
            return beside;
        }
        const height = heights[name] ?? defaultHeight;
        // An app's own header is not part of what the two share.
        const body = room.h - (headers[address] ?? 0);
        let low = minHeight;
        let high = body - minApp;
        if (body < minHeight + minApp)
            low = high = Math.round(body * minHeight / (minHeight + minApp));
        const below = {
            side: false,
            size: Math.round(Math.min(Math.max(height, low), high))
        };
        if (attached && headers[address] !== undefined)
            below.under = headers[address];
        return below;
    }

    function apply(address) {
        const want = open[address] ? wanted(address) : null;
        const has = applied[address];
        if (want ? has && has.side === want.side && has.size === want.size && has.under === want.under : !has)
            return;
        applied = Object.assign({}, applied, {
            [address]: want ?? undefined
        });
        if (!want) {
            delete applied[address];
            const next = Object.assign({}, rects);
            delete next[address];
            rects = next;
        }
        Desktop.lua("modern.console('" + address + "', " + (want?.side ? "true" : "false") + ", " + (want?.size ?? 0) + ", " + (want?.under ?? -1) + ")");
        // A resize raises no event of its own.
        later.restart();
    }

    function show(address) {
        if (!windowAt(address))
            return;
        if (!tabs[address])
            tabs = Object.assign({}, tabs, {
                [address]: fresh()
            });
        open = Object.assign({}, open, {
            [address]: true
        });
        engaged = address;
        apply(address);
    }

    // A window gone for good: a new one may be given the same address.
    function forget(address) {
        const kept = Object.assign({}, tabs), shown = Object.assign({}, open);
        delete kept[address];
        delete shown[address];
        delete headers[address];
        tabs = kept;
        open = shown;
        if (engaged === address)
            engaged = "";
        // Or the next window at this address is taken to have its room already.
        apply(address);
    }

    function hide(address) {
        const held = engaged === address;
        const next = Object.assign({}, open);
        delete next[address];
        open = next;
        if (held)
            engaged = "";
        apply(address);
        // (unless the pointer has since taken the focus to another window)
        if (held && Desktop.activeAddress === address && windowAt(address)) {
            returning = address;
            giveBack.restart();
        }
    }

    // The keyboard goes back to the console's own window, as in the prototype,
    // not to whatever the pointer rests on. Once the drawer is gone.
    property string returning: ""

    Timer {
        id: giveBack
        interval: 80
        onTriggered: Desktop.dispatch("hl.dsp.focus({ window = 'address:" + root.returning + "' })")
    }

    function toggle(address) {
        if (!address)
            return;
        if (open[address] && engaged === address)
            hide(address);
        else
            show(address);
    }

    function dock(side) {
        layout = side ? "side" : "bottom";
        save();
        openList.forEach(apply);
    }

    function resize(address, size) {
        const window = windowAt(address);
        const has = applied[address];
        if (!window || !has)
            return;
        keepSize(window.class || "window", has.side, Math.round(size));
        apply(address);
        // What is remembered is what fits, not what was asked for.
        const drawn = applied[address]?.size;
        if (drawn !== undefined && drawn !== Math.round(size))
            keepSize(window.class || "window", has.side, drawn);
    }

    function keepSize(name, side, size) {
        const kept = Object.assign({}, side ? widths : heights);
        if (size === undefined)
            delete kept[name];
        else
            kept[name] = size;
        if (side)
            widths = kept;
        else
            heights = kept;
    }

    // Double-click on the grip: back to the usual size.
    function reset(address) {
        const window = windowAt(address);
        const has = applied[address];
        if (!window || !has)
            return;
        keepSize(window.class || "window", has.side);
        apply(address);
    }

    // ---------------------------------------------------------------- tabs

    function freshTab(number) {
        return {
            id: ++serial,
            number: number,
            title: null,
            messages: [],
            input: "",
            history: [],
            recalled: null,
            stash: ""
        };
    }

    function fresh() {
        const tab = freshTab(1);
        return {
            list: [tab],
            active: tab.id
        };
    }

    function titleOf(tab) {
        return tab.title ?? (tab.number === 1 ? "Console" : "Console " + tab.number);
    }

    function setTabs(address, value) {
        tabs = Object.assign({}, tabs, {
            [address]: value
        });
    }

    function update(address, id, patch) {
        const all = tabs[address];
        if (!all)
            return;
        setTabs(address, {
            list: all.list.map(t => t.id === id ? Object.assign({}, t, patch) : t),
            active: all.active
        });
    }

    function select(address, id) {
        const all = tabs[address];
        if (all)
            setTabs(address, {
                list: all.list,
                active: id
            });
    }

    function addTab(address) {
        const all = tabs[address];
        if (!all)
            return;
        let number = 1;
        while (all.list.some(t => t.number === number))
            number++;
        const tab = freshTab(number);
        setTabs(address, {
            list: all.list.concat([tab]),
            active: tab.id
        });
    }

    // The last one takes the drawer with it.
    function closeTab(address, id) {
        const all = tabs[address];
        if (!all)
            return;
        const at = all.list.findIndex(t => t.id === id);
        const list = all.list.filter(t => t.id !== id);
        if (!list.length) {
            setTabs(address, fresh());
            hide(address);
            return;
        }
        setTabs(address, {
            list: list,
            active: all.active === id ? list[Math.min(at, list.length - 1)].id : all.active
        });
    }

    // Up and Down step through what a tab has been asked, as in a shell.
    function recall(address, id, step) {
        const tab = tabs[address]?.list.find(t => t.id === id);
        if (!tab || !tab.history.length || (tab.recalled === null && step > 0))
            return;
        const to = (tab.recalled ?? tab.history.length) + step;
        if (to < 0)
            return;
        const stash = tab.recalled === null ? tab.input : tab.stash;
        if (to >= tab.history.length)
            update(address, id, {
                recalled: null,
                input: stash
            });
        else
            update(address, id, {
                recalled: to,
                input: tab.history[to],
                stash: stash
            });
    }

    // ------------------------------------------------------------- answers

    // The Agent window's console is the desktop agent itself.
    function isAgent(address) {
        const window = windowAt(address);
        return window?.class === "org.quickshell" && window.title === "Agent";
    }

    // What one of the prototype's apps offers its console, or null.
    function ownFor(address) {
        const window = windowAt(address);
        return window ? AppStore.consoleFor(window) : null;
    }

    function suggestionsFor(address) {
        return isAgent(address) ? Agent.suggestions : ownFor(address)?.suggestions ?? suggestions;
    }

    function intro(address) {
        return isAgent(address) ? "This is the same agent as the transcript beside it — ask in either place."
            : ownFor(address)?.intro ?? nameOf(address) + " console. Ask about this window, or type /help.";
    }

    function help(address) {
        return (ownFor(address)?.title ?? nameOf(address)) + " console. Type a request in plain words, or use a command:\n" + "  /help      this list\n" + "  /clear     clear the transcript\n" + "  /about     what this app is for\n" + "\nUp and Down bring back what you asked in this tab.\n" + "\nTry: " + suggestionsFor(address).map(s => "\"" + s + "\"").join(", ");
    }

    // Only what is known of the window: its console cannot read the app.
    function reply(address, value) {
        const window = windowAt(address);
        if (!window)
            return "That window is gone.";
        const look = Apps.lookOfWindow(window);
        const q = value.toLowerCase();
        if (q === "/help")
            return help(address);
        // The app's own handler answers from what it holds.
        const own = ownFor(address);
        if (own) {
            if (q === "/about")
                return (own.title ?? look.name) + " is one of the demo apps in this desktop. Nothing here is sent anywhere; what the machine cannot answer is local sample data meant to show the app's shape.";
            try {
                const said = own.handler ? own.handler(value) : null;
                if (said)
                    return typeof said === "string" ? said : said.text;
            } catch (error) {
                return "That failed: " + (error.message || "unknown error");
            }
            return q.startsWith("/") ? "Unknown command \"" + value.split(/\s+/)[0] + "\". Type /help for what this app understands." : help(address);
        }
        if (q === "/about") {
            const comment = look.entry?.comment;
            return look.name + (comment ? ": " + comment.replace(/\.$/, "") + "." : " is the app in this window.") + " This console knows the window, not what is inside it.";
        }
        if (q.startsWith("/"))
            return "Unknown command \"" + value.split(/\s+/)[0] + "\". Type /help for what this app understands.";
        if (isAgent(address))
            return Agent.run(value, null) ?? help(address);
        if (/^(what|where|describe|status|info|about)\b/.test(q)) {
            const about = Agent.describe(window);
            return about.title + " — " + about.app + " app, " + about.place + ", " + about.state + (about.focused ? ", focused" : "") + "\n" + window.size[0] + "x" + window.size[1] + " at " + window.at[0] + "," + window.at[1] + ", process " + window.pid;
        }
        if (/^(minimi[sz]e|hide)\b/.test(q)) {
            Desktop.act("hide", address);
            return "Minimized " + look.name + ".";
        }
        if (/^(maximi[sz]e|restore)\b/.test(q)) {
            Desktop.act("maximize", address);
            return (window.fullscreen ? "Restored " : "Maximized ") + look.name + ".";
        }
        if (/^(close|quit|kill|float|tile|untile|move|send)\b/.test(q)) {
            const said = Agent.run(q === "tile" ? "float" : value, [address]);
            if (said)
                return said;
        }
        return help(address);
    }

    function submit(address, raw) {
        const value = raw.trim();
        const all = tabs[address];
        const tab = all?.list.find(t => t.id === all.active);
        if (!value || !tab)
            return;
        const history = tab.history[tab.history.length - 1] === value ? tab.history : tab.history.concat([value]);
        if (value === "/clear") {
            update(address, tab.id, {
                messages: [],
                title: null,
                input: "",
                history: history,
                recalled: null
            });
            return;
        }
        const messages = tab.messages.concat([
            {
                from: "you",
                text: value
            }
        ]);
        update(address, tab.id, {
            messages: messages,
            history: history,
            recalled: null,
            title: tab.title ?? value,
            input: tab.input.trim() === value ? "" : tab.input
        });
        const said = reply(address, value);
        update(address, tab.id, {
            messages: messages.concat([
                {
                    from: "app",
                    text: said
                }
            ])
        });
    }

    // The desktop agent hands a question to a window's own console.
    function ask(address, text) {
        show(address);
        if (text)
            submit(address, text);
    }

    Timer {
        id: later
        interval: 250
        onTriggered: Desktop.refresh()
    }

    Connections {
        target: Desktop

        function onUpdated() {
            for (const address of root.openList) {
                if (!root.windowAt(address))
                    root.hide(address);
                else
                    root.apply(address);
            }
        }
    }

    Connections {
        target: Hyprland

        function onRawEvent(event) {
            if (event.name !== "modern")
                return;
            const parts = event.data.split(",");
            if (parts[0] === "consoleopen") {
                // The press on the strip has already focused the window.
                root.show(parts[1]);
            } else if (parts[0] === "console" && root.open[parts[1]]) {
                root.rects = Object.assign({}, root.rects, {
                    [parts[1]]: Qt.rect(Number(parts[2]), Number(parts[3]), Number(parts[4]), Number(parts[5]))
                });
            }
        }
    }

    // A shell that restarted has none open.
    Component.onCompleted: Desktop.lua("if hl.plugin.modern and hl.plugin.modern.console_reset then hl.plugin.modern.console_reset() end")
}
