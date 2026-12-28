pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui

// Configure Tile: build a tile out of a size, a colour, widgets and controls.
// It is the prototype's demonstration and changes no tile on the Start screen.
AppFrame {
    id: app

    // Tailwind's colours, which the prototype names.
    readonly property var paints: ({
            "bg-blue-600": "#155dfc",
            "bg-red-600": "#e7000b",
            "bg-green-600": "#00a63e",
            "bg-purple-600": "#9810fa",
            "bg-teal-600": "#009689",
            "bg-indigo-600": "#4f39f6",
            "bg-yellow-600": "#d08700",
            "bg-cyan-600": "#0092b8",
            "bg-amber-600": "#e17100",
            "bg-rose-600": "#ec003f",
            "bg-sky-600": "#0084d1",
            "bg-emerald-600": "#009966",
            // The demo's app surfaces repaint this one in the theme's background.
            "bg-zinc-700": String(Theme.background),
            "bg-neutral-700": "#404040"
        })
    readonly property var colors: Object.keys(paints)
    // The check and cross are text, drawn by the prototype's browser in this face.
    function glyphFont(icon) {
        return icon === "Check" || icon === "X" ? "JetBrainsMono Nerd Font" : Theme.font;
    }
    readonly property var icons: ["Mail", "Music", "Clock", "Cloud", "Activity", "Play", "Pause", "Plus", "Minus", "Check", "X", "Settings"]
    readonly property var emoji: ({
            Mail: "✉️",
            Music: "🎵",
            Clock: "🕐",
            Cloud: "☁️",
            Activity: "📊",
            Play: "▶️",
            Pause: "⏸️",
            Stop: "⏹️",
            Plus: "➕",
            Minus: "➖",
            Check: "✓",
            X: "✗",
            Settings: "⚙️"
        })

    readonly property var library: [
        {
            id: "clock",
            name: "Digital Clock",
            size: "1x1",
            icon: "🕐",
            description: "Live digital time display",
            type: "clock"
        },
        {
            id: "analog-clock",
            name: "Analog Clock",
            size: "2x2",
            icon: "🕰️",
            description: "Classic analog clock face",
            type: "analog-clock"
        },
        {
            id: "progress-task",
            name: "Task Progress",
            size: "2x1",
            icon: "📊",
            description: "Project completion progress bar",
            type: "progress",
            data: {
                progress: 75,
                label: "Project Alpha"
            }
        },
        {
            id: "progress-download",
            name: "Download Progress",
            size: "1x1",
            icon: "⬇️",
            description: "File download progress",
            type: "progress",
            data: {
                progress: 45,
                label: "app-update.zip"
            }
        },
        {
            id: "media-player",
            name: "Media Player",
            size: "2x1",
            icon: "🎵",
            description: "Music player with controls",
            type: "media-player",
            data: {
                title: "Bohemian Rhapsody",
                artist: "Queen",
                isPlaying: true
            }
        },
        {
            id: "checklist",
            name: "Daily Tasks",
            size: "1x2",
            icon: "✅",
            description: "Interactive checklist",
            type: "checklist",
            data: {
                items: ["Review code", "Write tests", "Deploy app"],
                completed: [true, false, false]
            }
        },
        {
            id: "step-counter",
            name: "Step Counter",
            size: "1x1",
            icon: "👟",
            description: "Daily step tracking",
            type: "counter",
            data: {
                current: 8432,
                goal: 10000,
                unit: "steps"
            }
        },
        {
            id: "pomodoro",
            name: "Pomodoro Timer",
            size: "1x1",
            icon: "🍅",
            description: "Focus timer with breaks",
            type: "timer",
            data: {
                minutes: 25,
                seconds: 0,
                mode: "focus"
            }
        },
        {
            id: "weather",
            name: "Weather",
            size: "2x1",
            icon: "🌤️",
            description: "Current weather with forecast",
            type: "weather",
            data: {
                temp: 72,
                condition: "Sunny",
                location: "San Francisco"
            }
        },
        {
            id: "battery",
            name: "Battery Status",
            size: "1x1",
            icon: "🔋",
            description: "Battery level and charging status",
            type: "battery",
            data: {
                level: 85,
                isCharging: false
            }
        },
        {
            id: "cpu-monitor",
            name: "CPU Monitor",
            size: "1x2",
            icon: "💻",
            description: "Real-time CPU usage",
            type: "cpu-monitor",
            data: {
                usage: 67,
                cores: 8
            }
        },
        {
            id: "network-speed",
            name: "Network Speed",
            size: "1x1",
            icon: "📶",
            description: "Internet connection speed",
            type: "network",
            data: {
                download: 95,
                upload: 23,
                ping: 12
            }
        },
        {
            id: "calendar-mini",
            name: "Mini Calendar",
            size: "2x2",
            icon: "📅",
            description: "Current month with events",
            type: "calendar"
        },
        {
            id: "quick-notes",
            name: "Quick Notes",
            size: "1x2",
            icon: "📝",
            description: "Sticky notes for reminders",
            type: "notes",
            data: {
                notes: ["Call mom", "Buy groceries", "Meeting at 3pm"]
            }
        },
        {
            id: "rss-feed",
            name: "News Feed",
            size: "2x2",
            icon: "📰",
            description: "Latest headlines",
            type: "rss",
            data: {
                headlines: ["Tech stocks rise", "New AI breakthrough", "Weather update"]
            }
        }
    ]

    readonly property var fresh: ({
            icon: "Mail",
            title: "Sample App",
            showBadge: true,
            badgeCount: 3,
            showControls: true,
            widgetType: "basic",
            color: "bg-blue-600",
            size: "1x1",
            placedWidgets: [],
            widgetHistory: [],
            actionControls: [
                {
                    id: 1,
                    icon: "Play",
                    text: "Action 1",
                    color: "bg-blue-600",
                    enabled: true,
                    span: {
                        width: 1,
                        height: 1
                    }
                },
                {
                    id: 2,
                    icon: "Pause",
                    text: "Action 2",
                    color: "bg-green-600",
                    enabled: true,
                    span: {
                        width: 1,
                        height: 1
                    }
                },
                {
                    id: 3,
                    icon: "Stop",
                    text: "Action 3",
                    color: "bg-red-600",
                    enabled: true,
                    span: {
                        width: 1,
                        height: 1
                    }
                }
            ]
        })
    readonly property var config: Example.value("tileconfig", fresh)

    readonly property int cols: Number(config.size.split("x")[0])
    readonly property int rows: Number(config.size.split("x")[1])
    readonly property var placed: config.placedWidgets
    readonly property var enabledControls: config.actionControls.filter(c => c.enabled)
    // The controls that fit the tile's three cells, in order.
    readonly property var fitted: {
        const out = [];
        let x = 0;
        for (const control of enabledControls) {
            const width = control.span?.width || 1;
            if (x + width <= 3) {
                out.push({
                    control: control,
                    start: x
                });
                x += width;
            }
        }
        return out;
    }
    readonly property int libraryRoom: cols === 1 && rows === 1 ? 0 : cols * rows
    readonly property int slotCount: cols === 1 && rows === 1 ? 0 : cols === 1 ? 3 * (rows - 1) : rows === 1 ? cols : cols * rows

    function change(patch) {
        Example.set("tileconfig", Object.assign({}, config, patch));
    }

    function changeControl(id, patch) {
        change({
            actionControls: config.actionControls.map(c => c.id === id ? Object.assign({}, c, patch) : c)
        });
    }

    function sizeOf(widget) {
        const [w, h] = widget.size.split("x").map(Number);
        return {
            w: w,
            h: h
        };
    }

    function overlaps(x, y, widget) {
        const a = sizeOf(widget);
        return placed.some(p => {
            const b = sizeOf(p.widget);
            return !(x >= p.x + b.w || x + a.w <= p.x || y >= p.y + b.h || y + a.h <= p.y);
        });
    }

    function compatible(widget) {
        if (cols === 1 && rows === 1)
            return false;
        const s = sizeOf(widget);
        return s.w <= cols && s.h <= rows && placed.length < libraryRoom;
    }

    function place(widget, x, y) {
        change({
            placedWidgets: placed.concat([{
                    id: Date.now(),
                    x: x,
                    y: y,
                    widget: widget
                }]),
            widgetHistory: config.widgetHistory.concat([placed]).slice(-30)
        });
    }

    function selectWidget(widget) {
        const s = sizeOf(widget);
        for (let y = 0; y < rows; y++)
            for (let x = 0; x < cols; x++)
                if (x + s.w <= cols && y + s.h <= rows && !overlaps(x, y, widget)) {
                    place(widget, x, y);
                    return;
                }
    }

    function resize(col, row) {
        const size = col === cols && row === rows ? "1x1" : col + "x" + row;
        const [c, r] = size.split("x").map(Number);
        const fit = placed.filter(p => {
            const s = sizeOf(p.widget);
            return p.x + s.w <= c && p.y + s.h <= r && !(c === 1 && r === 1);
        });
        change({
            size: size,
            placedWidgets: fit
        });
    }

    function ask(t) {
        const q = t.toLowerCase();
        const match = q.match(/(\d)\s*[x×]\s*(\d)/);
        if (match) {
            const c = Number(match[1]), r = Number(match[2]);
            return "A " + c + "x" + r + " tile is about " + (c * 181 + (c - 1) * 8 + 12) + "x" + (r * 96 + (r - 1) * 8) + "px, with " + Math.max(0, c * r * 2 - 2) + " widget slots (a 1x1 has none — there is only room for the title and its action controls).";
        }
        if (/grid|column|row/.test(q))
            return "The desktop is a six-column grid with 96px rows and a themed gap. Tiles claim spans of it; the board fills downward and grows to the right.";
        if (/slot|widget/.test(q))
            return "Size buys a slot budget. Widgets spend it — a 2x1 clock takes two, a 2x2 analog clock takes four. A 1x1 tile has no slots at all.";
        return null;
    }

    // What the preview ticks over once a second, simulated as in the prototype.
    property date now: new Date()
    property int steps: 8432
    property real load: 67
    property var pressed: null
    property var live: ({})

    function poke(id, patch) {
        const next = Object.assign({}, live);
        next[id] = Object.assign({}, next[id], patch);
        live = next;
    }

    Timer {
        interval: 1000
        repeat: true
        running: true
        onTriggered: {
            app.now = new Date();
            app.steps += Math.floor(Math.random() * 3);
            app.load = Math.max(10, Math.min(95, app.load + (Math.random() - 0.5) * 10));
            const next = {};
            for (const id in app.live) {
                const w = app.live[id];
                next[id] = w.running ? Object.assign({}, w, {
                    left: Math.max(0, w.left - 1)
                }) : w;
            }
            app.live = next;
        }
    }

    // A library card being carried over the preview.
    property var dragged: null
    property point dragAt

    function cellAt(point) {
        const at = app.mapToItem(tile, point.x, point.y);
        if (at.x < 0 || at.y < 0 || at.x > tile.width || at.y > tile.height)
            return null;
        return {
            x: Math.max(0, Math.min(cols - 1, Math.floor((at.x - 12) / ((tile.width - 24) / cols)))),
            y: Math.max(0, Math.min(rows - 1, Math.floor((at.y - 12) / ((tile.height - 24) / rows))))
        };
    }

    function drop(point) {
        const widget = dragged;
        dragged = null;
        const cell = cellAt(point);
        if (!cell || cols === 1 && rows === 1)
            return;
        const s = sizeOf(widget);
        if (cell.x + s.w <= cols && cell.y + s.h <= rows && !overlaps(cell.x, cell.y, widget))
            place(widget, cell.x, cell.y);
    }

    bare: true
    title: "Tile Config"
    subtitle: config.size.replace("x", "×") + " · " + placed.length + " widgets"
    consoleSpec: ({
            intro: "Tile configurator console. Ask about the grid or how slots are budgeted.",
            suggestions: ["how big is a 2x2 tile?", "how many slots?"],
            handler: t => app.ask(t)
        })
    widget: ({
            title: config.title,
            size: config.size,
            widgets: placed.length
        })

    component White: AText {
        color: "white"
    }
    component Soft: AText {
        color: "#99ffffff"
    }
    component Big: AText {
        anchors.centerIn: parent
        color: "white"
        size: 60
        line: 60
        elide: Text.ElideNone
    }

    // A plain box to type in, white on the dark page.
    component Field: Rectangle {
        id: field
        property alias text: input.text
        property alias input: input
        property string name
        // A field without the demo's text-sm: 16px type, px-3.
        property int textSize: 14
        property int pad: 9
        // Room a number input keeps for its spin buttons.
        property int spin: 0
        signal edited(string text)

        height: 30
        radius: 4
        color: Theme.surfaceAlt
        border.color: input.activeFocus ? Theme.focusRing : Theme.border

        TextInput {
            id: input
            x: field.pad
            width: parent.width - 2 * field.pad - field.spin
            height: parent.height
            verticalAlignment: TextInput.AlignVCenter
            color: Theme.text
            selectionColor: "#0041ab"
            selectedTextColor: "white"
            font.family: Theme.font
            font.pixelSize: field.textSize
            clip: true
            selectByMouse: true
            activeFocusOnTab: true
            Accessible.name: field.name
            onTextEdited: field.edited(text)
        }
    }

    // CSS lays a translucent border over the element's own fill. A Rectangle's
    // border sits on what is behind it, so these are drawn on top instead.
    component Edge: Rectangle {
        anchors.fill: parent
        color: "transparent"
        radius: parent.radius
    }

    // A button of the prototype's own dark page.
    component Tap: Rectangle {
        id: tap
        property string name
        signal tapped

        radius: 4
        activeFocusOnTab: enabled
        Accessible.role: Accessible.Button
        Accessible.name: name
        Keys.onReturnPressed: tapped()
        Keys.onSpacePressed: tapped()

        Rectangle {
            anchors.fill: parent
            anchors.margins: -3
            visible: tap.activeFocus
            color: "transparent"
            radius: tap.radius + 3
            border.color: Theme.focusRing
            border.width: 2
        }
        MouseArea {
            id: area
            anchors.fill: parent
            cursorShape: Qt.PointingHandCursor
            hoverEnabled: true
            onClicked: {
                tap.forceActiveFocus(Qt.MouseFocusReason);
                tap.tapped();
            }
        }
        readonly property alias hovered: area.containsMouse
    }

    // What one placed widget looks like in the preview.
    component Gadget: Item {
        id: gadget
        required property var entry
        readonly property var widget: entry.widget
        readonly property var state_: app.live[entry.id] ?? ({})
        readonly property int remaining: state_.left ?? (widget.data?.minutes ?? 25) * 60 + (widget.data?.seconds ?? 0)
        readonly property bool playing: state_.playing ?? !!widget.data?.isPlaying
        readonly property int total: widget.data?.items?.length ?? 0
        readonly property int done: state_.done ?? (widget.data?.completed ?? []).filter(Boolean).length
        readonly property string kind: widget.type

        White {
            anchors.centerIn: parent
            visible: gadget.kind === "clock" || gadget.kind === "counter" || gadget.kind === "timer"
            mono: gadget.kind !== "counter"
            size: gadget.kind === "timer" ? 30 : 36
            line: gadget.kind === "timer" ? 36 : 40
            elide: Text.ElideNone
            font.weight: Font.Bold
            text: gadget.kind === "clock" ? app.now.toLocaleTimeString(Qt.locale("en_US"), "hh:mm AP") : gadget.kind === "counter" ? app.steps.toLocaleString(Qt.locale("en_US"), "f", 0) : String(Math.floor(gadget.remaining / 60)).padStart(2, "0") + ":" + String(gadget.remaining % 60).padStart(2, "0")
        }

        Big {
            visible: ["media-player", "weather", "battery", "network", "calendar", "notes", "rss"].includes(gadget.kind)
            text: ({
                    "media-player": gadget.playing ? "🎵" : "⏸️",
                    weather: ({
                            Sunny: "☀️",
                            Cloudy: "☁️",
                            Rainy: "🌧️",
                            Snowy: "❄️"
                        })[gadget.widget.data?.condition] ?? "🌤️",
                    battery: gadget.widget.data?.isCharging ? "🔌" : (gadget.widget.data?.level ?? 100) > 80 ? "🔋" : (gadget.widget.data?.level ?? 100) > 20 ? "🪫" : "🔋",
                    network: "📶",
                    calendar: "📅",
                    notes: "📝",
                    rss: "📰"
                })[gadget.kind] ?? ""
        }

        Column {
            anchors.centerIn: parent
            visible: gadget.kind === "checklist"

            White {
                anchors.horizontalCenter: parent.horizontalCenter
                size: 36
                line: 40
                elide: Text.ElideNone
                text: gadget.done === gadget.total && gadget.total > 0 ? "✅" : gadget.done > 0 ? "📝" : "⬜"
            }
            White {
                anchors.horizontalCenter: parent.horizontalCenter
                size: 12
                text: gadget.done + "/" + gadget.total
            }
        }

        Rectangle {
            visible: gadget.kind === "progress" || gadget.kind === "cpu-monitor"
            anchors.verticalCenter: parent.verticalCenter
            x: 8
            width: parent.width - 16
            height: 16
            radius: 8
            color: "#33ffffff"

            Rectangle {
                width: parent.width * (gadget.kind === "progress" ? gadget.widget.data?.progress ?? 0 : app.load) / 100
                height: 16
                radius: 8
                color: gadget.kind === "progress" || app.load <= 60 ? "#00c950" : app.load > 80 ? "#fb2c36" : "#f0b100"
            }
        }

        Analog {
            visible: gadget.kind === "analog-clock"
            anchors.centerIn: parent
        }

        MouseArea {
            anchors.fill: parent
            enabled: gadget.kind === "media-player" || gadget.kind === "checklist" || gadget.kind === "timer"
            cursorShape: enabled ? Qt.PointingHandCursor : Qt.ArrowCursor
            onClicked: {
                if (gadget.kind === "media-player")
                    app.poke(gadget.entry.id, {
                        playing: !gadget.playing
                    });
                else if (gadget.kind === "checklist")
                    app.poke(gadget.entry.id, {
                        done: (gadget.done + 1) % (gadget.total + 1)
                    });
                else
                    app.poke(gadget.entry.id, {
                        running: !gadget.state_.running,
                        left: gadget.remaining
                    });
            }
        }
    }

    component Analog: Rectangle {
        id: analog
        width: Math.min(64, parent.width, parent.height)
        height: width
        radius: width / 2
        color: "transparent"
        border.color: "#ccffffff"
        border.width: 2

        Repeater {
            model: 12

            Rectangle {
                required property int index
                x: analog.width / 2 - 1
                y: 4
                width: 2
                height: 4
                color: "#99ffffff"
                transform: Rotation {
                    origin.x: 1
                    origin.y: analog.height / 2 - 4
                    angle: index * 30
                }
            }
        }
        Repeater {
            model: [
                {
                    length: 6,
                    angle: app.now.getHours() * 30 + app.now.getMinutes() * 0.5,
                    tint: "#ffffff"
                },
                {
                    length: 10,
                    angle: app.now.getMinutes() * 6,
                    tint: "#ccffffff"
                },
                {
                    length: 12,
                    angle: app.now.getSeconds() * 6,
                    tint: "#ff6467"
                }
            ]

            Rectangle {
                required property var modelData
                x: analog.width / 2 - 1
                y: analog.height / 2 - modelData.length
                width: 2
                height: modelData.length
                color: modelData.tint
                transform: Rotation {
                    origin.x: 1
                    origin.y: modelData.length
                    angle: modelData.angle
                }
            }
        }
    }

    component Controls: Row {
        id: controls
        spacing: 4

        Repeater {
            model: app.fitted

            Tap {
                id: action
                required property var modelData
                readonly property int span: modelData.control.span?.width || 1
                width: (controls.width - 8) / 3 * span + 4 * (span - 1)
                height: 28
                color: app.paints[modelData.control.color]
                opacity: hovered ? 0.8 : 1
                name: modelData.control.text
                onTapped: app.pressed = {
                    text: modelData.control.text,
                    times: app.pressed?.text === modelData.control.text ? app.pressed.times + 1 : 1
                }

                White {
                    anchors.centerIn: parent
                    size: 14
                    line: 20
                    elide: Text.ElideNone
                    font.family: app.glyphFont(action.modelData.control.icon)
                    text: app.emoji[action.modelData.control.icon] ?? "⚙️"
                }
            }
        }
    }

    // Corner to corner, slate 900 to slate 800.
    Canvas {
        anchors.fill: parent
        onPaint: {
            const c = getContext("2d");
            const g = c.createLinearGradient(0, 0, width, height);
            g.addColorStop(0, "#0f172b");
            g.addColorStop(1, "#1d293d");
            c.fillStyle = g;
            c.fillRect(0, 0, width, height);
        }
    }

    // ------------------------------------------------------------- preview
    Item {
        id: top
        width: parent.width
        height: Math.round(parent.height / 2)

        Column {
            id: shown
            anchors.centerIn: parent
            width: Math.max(280, tile.width)
            spacing: 16

            White {
                text: "Tile Preview"
                size: 20
                line: 28
                font.weight: Font.Bold
            }

            Rectangle {
                id: tile
                anchors.horizontalCenter: parent.horizontalCenter
                width: (1200 - 40) / 6 * app.cols + (app.cols - 1) * 8
                height: 96 * app.rows + (app.rows - 1) * 8
                color: app.paints[app.config.color]
                clip: true
                scale: resting.hovered ? 1.02 : 1

                Behavior on scale {
                    NumberAnimation {
                        duration: 200
                        easing.type: Easing.OutCubic
                    }
                }
                HoverHandler {
                    id: resting
                }

                Edge {
                    border.color: "#33000000"
                }

                Repeater {
                    model: Math.ceil(tile.width / 24)

                    Rectangle {
                        required property int index
                        x: index * 24
                        width: 1
                        height: tile.height
                        color: "#1affffff"
                    }
                }
                Repeater {
                    model: Math.ceil(tile.height / 24)

                    Rectangle {
                        required property int index
                        y: index * 24
                        width: tile.width
                        height: 1
                        color: "#1affffff"
                    }
                }

                // The shine that crosses it every five seconds.
                Rectangle {
                    id: shine
                    x: -width
                    width: parent.width
                    height: parent.height
                    gradient: Gradient {
                        orientation: Gradient.Horizontal
                        GradientStop {
                            position: 0
                            color: "#00ffffff"
                        }
                        GradientStop {
                            position: 0.5
                            color: "#33ffffff"
                        }
                        GradientStop {
                            position: 1
                            color: "#00ffffff"
                        }
                    }

                    SequentialAnimation on x {
                        loops: Animation.Infinite
                        running: Theme.motion.level !== "none"

                        NumberAnimation {
                            from: -shine.width
                            to: shine.width
                            duration: 2000
                            easing.type: Easing.InOutSine
                        }
                        PauseAnimation {
                            duration: 3000
                        }
                    }
                }

                // Slot dividers.
                Repeater {
                    model: app.cols * 2 - 1

                    Rectangle {
                        required property int index
                        x: (index + 1) * tile.width / (app.cols * 2)
                        y: 12
                        width: 1
                        height: tile.height - 24
                        color: "#4dffffff"
                        visible: !(app.cols === 1 && app.dragged && app.rows > 1)
                    }
                }
                Repeater {
                    model: app.rows === 1 ? 0 : app.rows * 2 - 1

                    Rectangle {
                        required property int index
                        x: 12
                        y: (index + 1) * tile.height / (app.rows * 2)
                        width: tile.width - 24
                        height: 1
                        color: "#4dffffff"
                        visible: !(app.cols === 1 && app.dragged)
                    }
                }

                // ---- the tile's content
                Item {
                    id: body
                    x: 12
                    y: 12
                    width: tile.width - 24
                    height: tile.height - 24
                    readonly property bool single: app.cols === 1 && app.rows === 1
                    readonly property bool titled: single || !app.placed.some(w => w.x === 0 && w.y === 0)
                    readonly property bool acted: app.fitted.length > 0 && (single || !app.placed.some(w => w.y === app.rows - 1))

                    Row {
                        id: heading
                        visible: body.titled
                        height: 36
                        spacing: 8

                        White {
                            size: 30
                            line: 36
                            elide: Text.ElideNone
                            font.family: app.glyphFont(app.config.icon)
                            text: app.emoji[app.config.icon] ?? "⚙️"
                        }
                        White {
                            anchors.verticalCenter: parent.verticalCenter
                            size: body.single ? 12 : 14
                            font.weight: Font.Medium
                            elide: Text.ElideNone
                            text: {
                                const t = app.config.title || "App Name";
                                return t.length <= 18 ? t : t.substring(0, 18) + "...";
                            }
                        }
                    }

                    // What the 2×1 and 1×2 inputs fill, until a widget takes the space.
                    Rectangle {
                        id: bar
                        visible: !app.placed.length && app.cols === 2 && app.rows === 1
                        y: 44
                        width: parent.width
                        height: 8
                        radius: 4
                        color: "#33ffffff"

                        Rectangle {
                            width: parent.width * (app.config.progressValue ?? 65) / 100
                            height: 8
                            radius: 4
                            // bg-white, which app surfaces repaint.
                            color: Theme.surface
                        }
                    }
                    White {
                        visible: !app.placed.length && app.cols === 1 && app.rows === 2
                        y: 44
                        width: parent.width
                        height: Math.min(implicitHeight, 96)
                        clip: true
                        wraps: true
                        size: 12
                        line: 16
                        text: app.config.listItems ?? "• Task 1\n• Task 2\n• Task 3"
                    }

                    Item {
                        id: grid
                        readonly property real from: body.titled ? 44 : 0
                        y: from
                        width: parent.width
                        height: Math.max(0, parent.height - from - (body.acted ? 28 : 0))

                        Repeater {
                            model: app.placed

                            Gadget {
                                required property var modelData
                                readonly property var span: app.sizeOf(modelData.widget)
                                entry: modelData
                                x: modelData.x * (grid.width + 2) / app.cols
                                y: modelData.y * (grid.height + 2) / app.rows
                                width: span.w * (grid.width + 2) / app.cols - 2
                                height: span.h * (grid.height + 2) / app.rows - 2
                            }
                        }
                    }

                    Controls {
                        visible: body.acted
                        anchors.bottom: parent.bottom
                        // The progress bar pushes the controls down past the
                        // tile's padding, as the prototype's column does.
                        anchors.bottomMargin: bar.visible ? -10 : 0
                        width: parent.width
                    }
                }

                // Where the carried widget can go.
                Repeater {
                    model: {
                        if (!app.dragged || app.cols === 1 && app.rows === 1)
                            return [];
                        const s = app.sizeOf(app.dragged);
                        const out = [];
                        for (let y = 0; y + s.h <= app.rows; y++)
                            for (let x = 0; x + s.w <= app.cols; x++)
                                out.push({
                                    x: x,
                                    y: y,
                                    w: s.w,
                                    h: s.h
                                });
                        return out;
                    }

                    Rectangle {
                        required property var modelData
                        x: 12 + modelData.x * (tile.width - 24) / app.cols
                        y: 12 + modelData.y * (tile.height - 24) / app.rows
                        width: modelData.w * (tile.width - 24) / app.cols
                        height: modelData.h * (tile.height - 24) / app.rows
                        color: "#1a05df72"
                        border.color: "#05df72"
                        border.width: 2
                    }
                }

                Rectangle {
                    visible: app.config.showBadge && app.config.badgeCount > 0
                    anchors.top: parent.top
                    anchors.right: parent.right
                    anchors.margins: 4
                    width: Math.max(20, badge.implicitWidth + 8)
                    height: 16
                    radius: 8
                    color: "#e7000b"

                    White {
                        id: badge
                        anchors.centerIn: parent
                        size: 12
                        line: 16
                        font.weight: Font.Bold
                        text: app.config.badgeCount
                    }
                }
            }

            Column {
                anchors.horizontalCenter: parent.horizontalCenter
                width: 280
                spacing: 4

                White {
                    width: parent.width
                    horizontalAlignment: Text.AlignHCenter
                    size: 14
                    line: 20
                    text: app.pressed ? app.pressed.text + " pressed" + (app.pressed.times > 1 ? " ×" + app.pressed.times : "") + " (example action)" : " "
                }
                Repeater {
                    model: [app.cols + "×" + app.rows + " Grid Span", "Total: " + Math.round(tile.width) + "×" + Math.round(tile.height) + "px", "Content: " + Math.round(tile.width - 24) + "×" + Math.round(tile.height - 24) + "px (12px padding)"]

                    Soft {
                        required property string modelData
                        width: 280
                        horizontalAlignment: Text.AlignHCenter
                        size: 14
                        line: 20
                        text: modelData
                    }
                }
                AText {
                    width: parent.width
                    horizontalAlignment: Text.AlignHCenter
                    size: 12
                    line: 16
                    color: "#66ffffff"
                    text: "Based on 6-column flexible grid with 96px row height"
                }
            }
        }
    }

    Rectangle {
        y: top.height - 1
        width: parent.width
        height: 1
        color: "#1affffff"
    }

    // ------------------------------------------------------------- choices
    Flickable {
        id: lower
        y: top.height
        width: parent.width
        height: parent.height - y
        contentWidth: width
        // 16 more than the padding: the prototype's last block has a margin.
        contentHeight: Math.max(height, inputs.height + 80, side.height + 48)
        boundsBehavior: Flickable.StopAtBounds
        clip: true
        interactive: !app.dragged

        Rectangle {
            x: parent.width - 321
            width: 1
            height: parent.height
            color: "#1affffff"
        }

        Column {
            id: inputs
            x: 32
            y: 32
            width: lower.width - 321 - 64
            spacing: 24

            Rectangle {
                width: parent.width
                height: about.height + 34
                radius: 8
                color: "#1a2b7fff"

                Edge {
                    border.color: "#332b7fff"
                }

                Column {
                    id: about
                    x: 17
                    y: 17
                    width: parent.width - 34
                    spacing: 8

                    AText {
                        text: "Desktop Grid System"
                        size: 14
                        line: 20
                        color: "#8ec5ff"
                        font.weight: Font.DemiBold
                    }
                    AText {
                        width: parent.width
                        wraps: true
                        size: 12
                        line: 16
                        color: "#b3ffffff"
                        text: "Tiles use a 6-column CSS Grid with flexible column widths and fixed 96px row heights. Actual dimensions vary based on container width. Content area has 12px padding all around."
                    }
                }
            }

            White {
                text: "Tile Configuration"
                size: 20
                line: 28
                font.weight: Font.Bold
            }

            Column {
                spacing: 12

                White {
                    text: "Size (Click cells to resize)"
                    size: 14
                    line: 20
                    font.weight: Font.Medium
                }

                Rectangle {
                    width: 352
                    height: sizing.height + 32
                    radius: 8
                    color: "#33000000"

                    Column {
                        id: sizing
                        x: 16
                        y: 16
                        width: 320
                        spacing: 8

                        Item {
                            width: 320
                            height: 320

                            Repeater {
                                model: 16

                                Tap {
                                    id: cell
                                    required property int index
                                    readonly property int col: index % 4 + 1
                                    readonly property int row: Math.floor(index / 4) + 1
                                    readonly property bool on: col <= app.cols && row <= app.rows
                                    x: (col - 1) * 81
                                    y: (row - 1) * 84
                                    width: 80
                                    height: 80
                                    radius: 0
                                    color: on ? "#4d2b7fff" : hovered ? "#1affffff" : "#0dffffff"
                                    name: col + "×" + row + ", " + col + " by " + row + " tile"
                                    onTapped: app.resize(col, row)

                                    Edge {
                                        border.width: 2
                                        border.color: cell.on ? "#2b7fff" : cell.hovered ? "#66ffffff" : "#33ffffff"
                                    }

                                    Repeater {
                                        model: cell.on ? 0 : 16

                                        Rectangle {
                                            required property int index
                                            x: 11 + index % 4 * 20
                                            y: 11 + Math.floor(index / 4) * 20
                                            width: 2
                                            height: 2
                                            radius: 1
                                            color: "#1affffff"
                                        }
                                    }
                                    Soft {
                                        anchors.centerIn: parent
                                        visible: cell.col === 1 && cell.row === 1
                                        size: 12
                                        text: "1×1"
                                    }
                                }
                            }
                        }

                        Column {
                            width: parent.width
                            spacing: 4

                            Repeater {
                                model: ["Current: " + app.cols + "×" + app.rows + " Grid Span", "Height: " + app.rows * 96 + "px (fixed)", "Width: Flexible based on container", "Desktop uses 6-column CSS Grid", "Max Control Span: " + Math.max(1, ...app.enabledControls.map(c => c.span?.width || 1)), "Widget Slots: " + app.placed.length + " / " + app.slotCount]

                                Soft {
                                    required property string modelData
                                    required property int index
                                    width: 320
                                    horizontalAlignment: Text.AlignHCenter
                                    size: index === 3 ? 12 : 14
                                    line: index === 3 ? 16 : 20
                                    color: index === 3 ? "#66ffffff" : "#99ffffff"
                                    text: modelData
                                }
                            }
                        }
                    }
                }
            }

            Column {
                width: parent.width
                spacing: 8

                White {
                    text: "Title"
                    size: 14
                    line: 20
                    font.weight: Font.Medium
                }
                Field {
                    width: parent.width
                    height: 42
                    textSize: 16
                    pad: 13
                    name: "Title"
                    onEdited: text => app.change({
                            title: text
                        })
                    Binding on text {
                        value: app.config.title
                    }
                }
            }

            Column {
                width: parent.width
                spacing: 12

                White {
                    text: "Color"
                    size: 14
                    line: 20
                    font.weight: Font.Medium
                }
                Grid {
                    id: swatches
                    columns: 7
                    spacing: 8

                    Repeater {
                        model: app.colors

                        Item {
                            required property string modelData
                            width: (inputs.width - 48) / 7
                            height: 32

                            Tap {
                                width: 32
                                height: 32
                                id: swatch
                                color: app.paints[parent.modelData]
                                scale: app.config.color === parent.modelData ? 1.1 : 1
                                name: parent.modelData.slice(3).replace(/-/g, " ")
                                Edge {
                                    border.width: 2
                                    border.color: app.config.color === swatch.parent.modelData ? "white" : swatch.hovered ? "#66ffffff" : "#33ffffff"
                                }
                                onTapped: app.change({
                                    color: parent.modelData
                                })
                            }
                        }
                    }
                }
            }

            Column {
                width: parent.width
                spacing: 12

                White {
                    text: "Icon"
                    size: 14
                    line: 20
                    font.weight: Font.Medium
                }
                Grid {
                    columns: 6
                    spacing: 8

                    Repeater {
                        model: app.icons

                        Tap {
                            id: choice
                            required property string modelData
                            readonly property bool on: app.config.icon === modelData
                            width: (inputs.width - 40) / 6
                            height: 46
                            color: on ? "#332b7fff" : hovered ? "#1affffff" : "#0dffffff"
                            name: modelData

                            Edge {
                                border.color: choice.on ? "#2b7fff" : "#33ffffff"
                            }
                            onTapped: app.change({
                                icon: modelData
                            })

                            White {
                                anchors.centerIn: parent
                                size: 18
                                line: 28
                                elide: Text.ElideNone
                                font.family: app.glyphFont(choice.modelData)
                                text: app.emoji[choice.modelData]
                            }
                        }
                    }
                }
            }

            Row {
                height: app.config.showBadge ? 34 : 20
                spacing: 16

                Item {
                    anchors.verticalCenter: parent.verticalCenter
                    width: check.width + 8 + words.implicitWidth
                    height: 20
                    activeFocusOnTab: true
                    Accessible.role: Accessible.CheckBox
                    Accessible.name: "Show Badge"
                    Keys.onSpacePressed: app.change({
                        showBadge: !app.config.showBadge
                    })

                    Rectangle {
                        id: check
                        anchors.verticalCenter: parent.verticalCenter
                        width: 13
                        height: 13
                        radius: 2
                        color: app.config.showBadge ? Theme.accent : "#3b3b3b"
                        border.color: parent.activeFocus ? Theme.focusRing : app.config.showBadge ? Theme.accent : "#858585"

                        Icon {
                            anchors.centerIn: parent
                            visible: app.config.showBadge
                            name: "check"
                            size: 12
                            strokeWidth: 4
                            color: "#3b3b3b"
                        }
                    }
                    White {
                        id: words
                        anchors.left: check.right
                        anchors.leftMargin: 8
                        anchors.verticalCenter: parent.verticalCenter
                        text: "Show Badge"
                        size: 14
                    }
                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: app.change({
                            showBadge: !app.config.showBadge
                        })
                    }
                }
                Row {
                    visible: app.config.showBadge
                    spacing: 8

                    White {
                        anchors.verticalCenter: parent.verticalCenter
                        text: "Count:"
                        size: 14
                    }
                    Field {
                        width: 64
                        height: 34
                        textSize: 16
                        spin: 14
                        name: "Badge count"
                        input.horizontalAlignment: TextInput.AlignHCenter
                        input.validator: IntValidator {
                            bottom: 0
                            top: 99
                        }
                        input.inputMethodHints: Qt.ImhDigitsOnly
                        input.Keys.onUpPressed: app.change({
                            badgeCount: Math.min(99, app.config.badgeCount + 1)
                        })
                        input.Keys.onDownPressed: app.change({
                            badgeCount: Math.max(0, app.config.badgeCount - 1)
                        })
                        onEdited: text => app.change({
                                badgeCount: parseInt(text) || 0
                            })
                        Binding on text {
                            value: String(app.config.badgeCount)
                        }
                    }
                }
            }

            Column {
                visible: app.config.size === "2x1"
                width: parent.width
                spacing: 8

                White {
                    text: "Progress Value"
                    size: 14
                    line: 20
                    font.weight: Font.Medium
                }
                Range {
                    width: parent.width
                    name: "Progress value"
                    value: app.config.progressValue ?? 65
                    onMoved: value => app.change({
                            progressValue: value
                        })
                }
                Soft {
                    size: 12
                    text: (app.config.progressValue ?? 65) + "%"
                }
            }

            Column {
                visible: app.config.size === "1x2"
                width: parent.width
                spacing: 8

                White {
                    text: "List Items"
                    size: 14
                    line: 20
                    font.weight: Font.Medium
                }
                Rectangle {
                    width: parent.width
                    height: 80
                    radius: 4
                    color: Theme.surfaceAlt
                    border.color: list.activeFocus ? Theme.focusRing : Theme.border

                    Item {
                        anchors.fill: parent
                        anchors.margins: 9
                        anchors.leftMargin: 13
                        clip: true

                        TextEdit {
                            id: list
                            width: parent.width
                            height: Math.max(implicitHeight, parent.height)
                            // As a textarea, it scrolls to keep the caret in view.
                            onCursorRectangleChanged: {
                                const at = cursorRectangle;
                                y = Math.max(Math.min(y, parent.height - at.y - at.height), -at.y);
                                y = Math.min(0, y);
                            }
                            color: "white"
                            font.family: Theme.font
                            font.pixelSize: 16
                            wrapMode: TextEdit.Wrap
                            selectByMouse: true
                            activeFocusOnTab: true
                            Accessible.name: "List items"
                            // Rich text only for the browser's 24px lines; what is
                            // kept is the plain text.
                            textFormat: TextEdit.RichText
                            function lines(plain) {
                                return plain.split("\n").map(line => "<p style='margin:0; line-height:24px; white-space:pre-wrap'>" + line.replace(/&/g, "&amp;").replace(/</g, "&lt;") + "</p>").join("");
                            }
                            Component.onCompleted: text = lines(app.config.listItems ?? "• Task 1\n• Task 2\n• Task 3")
                            onTextChanged: if (activeFocus)
                                app.change({
                                    listItems: getText(0, length).replace(/[\u2028\u2029]/g, "\n")
                                })
                        }
                    }
                }
            }

            Column {
                visible: app.placed.length > 0
                width: parent.width
                spacing: 8

                White {
                    text: "Placed Widgets (" + app.placed.length + ")"
                    size: 14
                    line: 20
                    font.weight: Font.Medium
                    bottomPadding: 4
                }
                Repeater {
                    model: app.placed

                    Rectangle {
                        id: item
                        required property var modelData
                        required property int index
                        width: parent.width
                        height: 60
                        radius: 4
                        color: "#0dffffff"

                        White {
                            id: face
                            x: 12
                            anchors.verticalCenter: parent.verticalCenter
                            size: 24
                            line: 32
                            elide: Text.ElideNone
                            text: item.modelData.widget.icon
                        }
                        Column {
                            anchors.left: face.right
                            anchors.leftMargin: 12
                            anchors.verticalCenter: parent.verticalCenter

                            White {
                                text: item.modelData.widget.name
                                size: 14
                                line: 20
                                font.weight: Font.Medium
                            }
                            Soft {
                                text: item.modelData.widget.size + " slots"
                                size: 12
                                line: 16
                            }
                        }
                        Tap {
                            anchors.right: parent.right
                            anchors.rightMargin: 12
                            anchors.verticalCenter: parent.verticalCenter
                            width: remove.implicitWidth + 16
                            height: 24
                            color: hovered ? "#4dfb2c36" : "#33fb2c36"
                            name: "Remove " + item.modelData.widget.name
                            onTapped: app.change({
                                placedWidgets: app.placed.filter((_, i) => i !== item.index)
                            })

                            AText {
                                id: remove
                                anchors.centerIn: parent
                                text: "Remove"
                                size: 12
                                color: "#ff6467"
                            }
                        }
                    }
                }
            }

            Column {
                width: parent.width
                spacing: 12

                White {
                    text: "Action Controls"
                    size: 14
                    line: 20
                    font.weight: Font.Medium
                }
                White {
                    text: "Action Controls"
                    size: 12
                    line: 16
                    font.weight: Font.Medium
                }
                Rectangle {
                    width: parent.width
                    height: acting.height + 32
                    radius: 8
                    color: "#33000000"

                    Column {
                        id: acting
                        x: 16
                        y: 16
                        width: parent.width - 32
                        spacing: 12

                        Soft {
                            width: parent.width
                            wraps: true
                            size: 12
                            line: 16
                            text: "Click cells to add controls. Use stretch toggle to make controls span multiple cells."
                        }

                        Item {
                            width: parent.width
                            height: 68
                            readonly property real cell: (width - 16) / 3
                            readonly property int used: app.fitted.reduce((n, p) => n + (p.control.span?.width || 1), 0)

                            Repeater {
                                model: app.fitted

                                Tap {
                                    required property var modelData
                                    readonly property int span: modelData.control.span?.width || 1
                                    x: modelData.start * (parent.cell + 8)
                                    width: span * parent.cell + (span - 1) * 8
                                    height: 64
                                    color: app.paints[modelData.control.color]
                                    opacity: hovered ? 0.8 : 1
                                    name: "Edit " + modelData.control.text

                                    Edge {
                                        border.width: 2
                                        border.color: "#80ffffff"
                                    }
                                    onTapped: {
                                        for (let i = 0; i < cards.count; i++) {
                                            const card = cards.itemAt(i);
                                            if (card.modelData.id === modelData.control.id)
                                                card.edit();
                                        }
                                    }

                                    White {
                                        anchors.centerIn: parent
                                        size: 14
                                        elide: Text.ElideNone
                                        text: parent.modelData.control.icon === "Play" ? "▶️" : "⚙️"
                                    }
                                }
                            }
                            Repeater {
                                model: 3

                                Tap {
                                    id: empty
                                    required property int index
                                    visible: index >= parent.used
                                    x: index * (parent.cell + 8)
                                    width: parent.cell
                                    height: 64
                                    color: hovered ? "#1affffff" : "#0dffffff"
                                    name: "Add control"
                                    onTapped: app.change({
                                        actionControls: app.config.actionControls.concat([{
                                                id: Date.now(),
                                                icon: "Play",
                                                text: "Action " + (app.enabledControls.length + 1),
                                                color: "bg-blue-600",
                                                enabled: true,
                                                span: {
                                                    width: 1,
                                                    height: 1
                                                }
                                            }])
                                    })

                                    Canvas {
                                        anchors.fill: parent
                                        onWidthChanged: requestPaint()
                                        onPaint: {
                                            const c = getContext("2d");
                                            c.reset();
                                            c.strokeStyle = "rgba(255,255,255,0.2)";
                                            c.lineWidth = 2;
                                            c.setLineDash([3, 2]);
                                            c.roundedRect(1, 1, width - 2, height - 2, 4, 4);
                                            c.stroke();
                                        }
                                    }
                                    AText {
                                        anchors.centerIn: parent
                                        text: "Click to add"
                                        size: 14
                                        color: "#66ffffff"
                                    }
                                }
                            }
                        }

                        Repeater {
                            id: cards
                            // By count, so that typing in a card does not rebuild it.
                            model: app.enabledControls.length

                            Rectangle {
                                id: card
                                required property int index
                                readonly property var modelData: app.enabledControls[index] ?? app.enabledControls[0]
                                readonly property real cell: (width - 24 - 24) / 4

                                function edit() {
                                    label.input.forceActiveFocus();
                                    label.input.selectAll();
                                }

                                width: parent.width
                                height: 106
                                radius: 4
                                color: "#0dffffff"

                                White {
                                    x: 12
                                    y: 14
                                    text: card.modelData?.text ?? ""
                                    size: 14
                                    line: 20
                                    font.weight: Font.Medium
                                }
                                Tap {
                                    anchors.right: parent.right
                                    anchors.rightMargin: 12
                                    y: 12
                                    width: gone.implicitWidth + 16
                                    height: 24
                                    color: "#33fb2c36"
                                    name: "Remove " + card.modelData?.text
                                    onTapped: app.changeControl(card.modelData.id, {
                                        enabled: false
                                    })

                                    AText {
                                        id: gone
                                        anchors.centerIn: parent
                                        text: "Remove"
                                        size: 12
                                        color: "#ff6467"
                                    }
                                }

                                Row {
                                    x: 12
                                    y: 44
                                    spacing: 8

                                    Column {
                                        spacing: 4
                                        White {
                                            text: "Icon"
                                            size: 12
                                            line: 16
                                        }
                                        Select {
                                            width: card.cell
                                            height: 30
                                            textSize: 14
                                            inset: 13
                                            host: app.host
                                            name: "Icon for " + card.modelData?.text
                                            options: app.icons
                                            // as a browser shows a value its list lacks
                                            value: app.icons.includes(card.modelData?.icon) ? card.modelData.icon : app.icons[0]
                                            onPicked: value => app.changeControl(card.modelData.id, {
                                                    icon: value
                                                })
                                        }
                                    }
                                    Column {
                                        spacing: 4
                                        White {
                                            text: "Text"
                                            size: 12
                                            line: 16
                                        }
                                        Field {
                                            id: label
                                            width: card.cell
                                            name: "Text for " + card.modelData?.text
                                            onEdited: text => app.changeControl(card.modelData.id, {
                                                    text: text
                                                })
                                            Binding on text {
                                                value: card.modelData?.text ?? ""
                                            }
                                        }
                                    }
                                    Column {
                                        spacing: 4
                                        White {
                                            text: "Color"
                                            size: 12
                                            line: 16
                                        }
                                        Select {
                                            width: card.cell
                                            height: 30
                                            textSize: 14
                                            inset: 13
                                            host: app.host
                                            name: "Color for " + card.modelData?.text
                                            options: app.colors
                                            labels: app.colors.map(c => c.slice(3))
                                            value: card.modelData?.color
                                            onPicked: value => app.changeControl(card.modelData.id, {
                                                    color: value
                                                })
                                        }
                                    }
                                    Column {
                                        spacing: 4
                                        White {
                                            text: "Span"
                                            size: 12
                                            line: 16
                                        }
                                        Tap {
                                            width: card.cell
                                            height: 30
                                            color: hovered ? "#33ffffff" : "#1affffff"
                                            name: "Span: " + (card.modelData?.span?.width || 1)

                                            Edge {
                                                border.color: "#33ffffff"
                                            }
                                            onTapped: {
                                                const width = (card.modelData.span?.width || 1) % 3 + 1;
                                                const controls = app.config.actionControls.map(c => c.id === card.modelData.id ? Object.assign({}, c, {
                                                        span: Object.assign({}, c.span, {
                                                            width: width
                                                        })
                                                    }) : c);
                                                // The tile widens to fit the widest control.
                                                const widest = Math.max(1, ...controls.filter(c => c.enabled).map(c => c.span?.width || 1));
                                                app.change({
                                                    actionControls: controls,
                                                    size: widest > app.cols ? widest + "x" + app.rows : app.config.size
                                                });
                                            }

                                            White {
                                                anchors.centerIn: parent
                                                size: 14
                                                text: "Span: " + (card.modelData?.span?.width || 1)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        Column {
            id: side
            x: lower.width - 320 + 24
            y: 24
            width: 272
            spacing: 16

            Row {
                spacing: 8

                Repeater {
                    model: [
                        {
                            text: "Reset",
                            tint: "#e7000b",
                            on: app.placed.length > 0
                        },
                        {
                            text: "Undo",
                            tint: "#d08700",
                            on: app.config.widgetHistory.length > 0
                        }
                    ]

                    Tap {
                        id: button
                        required property var modelData
                        width: 132
                        height: 36
                        enabled: modelData.on
                        color: modelData.on ? hovered ? Qt.darker(modelData.tint, 1.2) : modelData.tint : "#4a5565"
                        name: modelData.text
                        onTapped: {
                            if (modelData.text === "Reset")
                                app.change({
                                    placedWidgets: [],
                                    widgetHistory: app.config.widgetHistory.concat([app.placed])
                                });
                            else
                                app.change({
                                    placedWidgets: app.config.widgetHistory[app.config.widgetHistory.length - 1],
                                    widgetHistory: app.config.widgetHistory.slice(0, -1)
                                });
                        }

                        White {
                            anchors.centerIn: parent
                            text: button.modelData.text
                            size: 14
                            font.weight: Font.Medium
                        }
                    }
                }
            }

            AText {
                text: "Widget Library"
                size: 18
                line: 28
                color: "#e6ffffff"
                font.weight: Font.DemiBold
            }
            Soft {
                width: parent.width
                wraps: true
                size: 14
                line: 20
                text: app.cols === 1 && app.rows === 1 ? "1x1 tiles cannot have widgets - they only have space for title and action controls" : app.placed.length >= app.libraryRoom ? "Maximum widgets reached (" + app.placed.length + "/" + app.libraryRoom + ")" : "Click a widget to configure the tile"
            }

            Grid {
                columns: 2
                spacing: 12

                Repeater {
                    id: library
                    model: app.library

                    Tap {
                        id: tool
                        required property int index
                        required property var modelData
                        readonly property bool fits: app.compatible(modelData)
                        width: 130
                        // Cards in a row are as tall as the taller one.
                        readonly property Item beside: library.count ? library.itemAt(index % 2 ? index - 1 : index + 1) : null
                        readonly property real own: told.height
                        height: Math.max(own, beside?.own ?? 0) + 26
                        enabled: fits
                        radius: 8
                        color: fits && hovered ? "#1affffff" : "#0dffffff"
                        opacity: fits ? 1 : 0.5
                        name: modelData.name

                        Edge {
                            border.color: parent.fits ? "#1affffff" : "#0dffffff"
                        }

                        Column {
                            id: told
                            x: 13
                            // Centred, as a browser centres what a button holds.
                            y: Math.round((tool.height - height) / 2)
                            width: parent.width - 26

                            Row {
                                spacing: 8

                                White {
                                    id: picture
                                    anchors.verticalCenter: parent.verticalCenter
                                    size: 24
                                    line: 32
                                    elide: Text.ElideNone
                                    text: tool.modelData.icon
                                }
                                Column {
                                    width: told.width - picture.width - 8

                                    AText {
                                        width: parent.width
                                        wraps: true
                                        text: tool.modelData.name
                                        size: 14
                                        line: 20
                                        color: tool.fits ? "#e6ffffff" : "#80ffffff"
                                        font.weight: Font.Medium
                                    }
                                    AText {
                                        text: tool.modelData.size + " slots"
                                        size: 12
                                        line: 16
                                        color: "#80ffffff"
                                    }
                                }
                            }
                            Item {
                                width: 1
                                height: 8
                            }
                            AText {
                                width: parent.width
                                wraps: true
                                text: tool.modelData.description
                                size: 12
                                line: 16
                                color: tool.fits ? "#99ffffff" : "#66ffffff"
                            }
                            AText {
                                visible: !tool.fits
                                width: parent.width
                                topPadding: 4 + 1
                                wraps: true
                                text: app.placed.length >= app.libraryRoom ? "No slots available (" + app.placed.length + "/" + app.libraryRoom + ")" : "Not compatible with " + app.config.size + " tile"
                                size: 12
                                line: 16
                                height: lineCount * 16 + 4
                                color: "#ff6467"
                            }
                        }

                        // A card is dragged onto the tile, or pressed to take
                        // the first space that holds it.
                        MouseArea {
                            anchors.fill: parent
                            enabled: tool.fits
                            cursorShape: Qt.OpenHandCursor
                            preventStealing: true
                            property point from
                            onPressed: event => from = Qt.point(event.x, event.y)
                            onPositionChanged: event => {
                                if (!app.dragged && Math.hypot(event.x - from.x, event.y - from.y) < 8)
                                    return;
                                app.dragged = tool.modelData;
                                app.dragAt = mapToItem(app, event.x, event.y);
                            }
                            onReleased: {
                                if (app.dragged)
                                    app.drop(app.dragAt);
                                else
                                    app.selectWidget(tool.modelData);
                            }
                            onCanceled: app.dragged = null
                        }
                    }
                }
            }

        }
    }

    // The card under the pointer while it is carried.
    Rectangle {
        visible: !!app.dragged
        x: app.dragAt.x + 8
        y: app.dragAt.y + 8
        z: 20
        width: named.implicitWidth + 16
        height: 24
        radius: 4
        color: "#05df72"

        AText {
            id: named
            anchors.centerIn: parent
            text: app.dragged?.name ?? ""
            size: 12
            color: "black"
        }
    }
}
