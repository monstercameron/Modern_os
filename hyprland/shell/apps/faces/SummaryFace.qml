pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps

// The small face of an app in the focus view (features/wm/tileWidgetFaces):
// what it published, set for the tile's real size. Video, Camera, Photos, PDF,
// Drawing and Maps have none, there the picture is the point.
Rectangle {
    id: root

    required property string appId
    // { data, actions } as AppStore.widgets holds it.
    required property var entry
    property bool lit: false
    // Kept clear at the bottom, for a name laid over it (a snapshot's picture).
    property int footRoom: 0

    readonly property var d: entry?.data ?? ({})
    readonly property bool mini: width < 150 || height < 120
    readonly property bool large: width >= 280 && height >= 220
    readonly property bool wide: width / Math.max(1, height) > 1.35
    readonly property var spec: d && entry ? build() : null
    readonly property bool usable: !!spec

    color: spec?.screen ? "#0a0a0a" : Theme.tileColor(AppStore.byId(appId)?.color ?? "slate")
    clip: true

    // A press the focus view's own layer took, at a point of this face: runs
    // the button there, if there is one.
    function press(x, y) {
        const button = actions.visible ? actions.childAt(x - actions.x, y - actions.y) : null;
        if (!button?.modelData)
            return false;
        button.modelData.run();
        return true;
    }

    function fit(head, line) {
        return Math.max(1, Math.floor((height - 20 - head) / line));
    }
    function time(s) {
        return Playback.clockTime(s ?? 0);
    }
    function act(name) {
        return () => {
            // Not `actions?.[name]?.()`: Qt's engine skips the call.
            const action = root.entry?.actions?.[name];
            if (action)
                action();
        };
    }

    // Items: { k: kind, v: value, ... }. top stays at the top, foot at the bottom.
    function big(v) {
        return {
            k: "big",
            v: v
        };
    }
    function words(v) {
        return {
            k: "big",
            v: v,
            words: true
        };
    }
    function title(v, lines) {
        return {
            k: "title",
            v: v,
            lines: lines ?? 2
        };
    }
    function sub(v) {
        return {
            k: "sub",
            v: v
        };
    }
    function text(v, lines) {
        return {
            k: "text",
            v: v,
            lines: lines ?? 2
        };
    }
    function tail(v, lines) {
        return {
            k: "tail",
            v: v,
            lines: lines
        };
    }
    function list(items, mono) {
        return {
            k: "lines",
            v: items,
            mono: !!mono
        };
    }
    function bar(v) {
        return {
            k: "bar",
            v: v
        };
    }
    function play(run) {
        return {
            icon: d.playing || d.running ? "pause" : "play",
            run: run
        };
    }

    function build() {
        const small = mini;
        // `middle`: centred, as the prototype's fw-middle and fw-value are.
        const out = (top, foot, actions, screen, middle) => ({
                    top: top.filter(x => x && x.v !== undefined && x.v !== null && x.v !== ""),
                    foot: (foot ?? []).filter(x => x && x.v !== undefined && x.v !== null && x.v !== ""),
                    actions: actions ?? [],
                    screen: !!screen,
                    middle: !!middle
                });
        switch (appId) {
        case "music":
        case "podcast":
            return out([{
                        k: "track",
                        v: appId === "music" ? "♪" : "podcast",
                        drawn: appId === "podcast",
                        title: d.title,
                        sub: d.artist ?? d.show
                    }], [small ? null : bar((d.elapsed ?? 0) / (d.duration || 1) * 100), sub((d.playing ? "Playing" : "Paused") + " · " + time(d.elapsed) + (small ? "" : " / " + time(d.duration)))], [play(act("toggle"))]);
        case "voice":
        case "recorder":
            return out([big(time(d.seconds)), sub(d.recording ? "Recording" : d.playing ? "Playing " + d.playing : "Ready to record")], d.recording && d.levels ? [{
                        k: "levels",
                        v: d.levels
                    }] : small ? [] : [sub(d.clips + (d.clips === 1 ? " clip" : " clips")), d.latest ? text(d.latest.name + " · " + d.latest.len, 1) : null], [{
                        icon: d.recording ? "square" : "mic",
                        run: act(d.recording ? "stop" : "record")
                    }]);
        case "email":
            if (d.draft)
                return out([sub("Writing to"), title(d.draft.to), text(d.draft.subject || "(no subject)", 3)]);
            return out([{
                        k: "count",
                        v: d.unread,
                        label: "unread"
                    }], d.message ? [title(d.message.from, 1), text(d.message.subject, small ? 1 : 2), large ? sub(d.message.preview) : null] : []);
        case "messages":
            return out([{
                        k: "person",
                        v: d.name,
                        initials: d.initials,
                        tint: d.color
                    }, text(d.text === null ? "No messages yet" : (d.mine ? "You: " : "") + d.text, small ? 2 : fit(70, 18))], [sub(d.typing ? "typing…" : d.time)]);
        case "chat":
            return out([title("#" + d.channel, 1), sub(d.who), text(d.text ?? "No messages yet", small ? 2 : fit(60, 18))], small ? [] : [sub(d.count + " messages")]);
        case "contacts":
            if (d.name === null)
                return out([title("No matches")]);
            return out([small ? null : {
                        k: "badge",
                        v: d.initials,
                        tint: d.color
                    }, title(d.name), sub(d.call ? (d.call.ended ? "Call ended" : "Calling") + " · " + time(d.call.seconds) : d.role), large ? sub(d.email) : null], [], d.call && !d.call.ended ? [{
                        icon: "phone-off",
                        run: act("end")
                    }] : []);
        case "videocall":
            if (d.inCall)
                return out([big(d.clock), title(d.speaking, 1), sub("speaking")], small ? [] : [sub((d.muted ? "Mic muted" : "Mic on") + " · camera " + (d.camera ? "on" : "off"))], [{
                            icon: d.muted ? "mic-off" : "mic",
                            run: act("mute")
                        }]);
            return out([title("Roadmap sync"), sub(d.people + " people waiting")], small ? [] : [sub("Not in the call")], [{
                        icon: "phone",
                        run: act("join")
                    }]);
        case "tasks":
            return out([{
                        k: "count",
                        v: d.open,
                        label: "open · " + d.done + " done"
                    }, small ? d.next?.[0] ? text(d.next[0].title, 1) : null : list((d.next ?? []).slice(0, fit(48, 17)).map(t => (t.high ? "! " : "• ") + t.title))]);
        case "notes":
            return d.note ? out([title(d.title || "Untitled", 1), tail(d.tail, fit(small ? 18 : 24, small ? 15 : 18))]) : out([title("No note selected")]);
        case "text":
            return out([title(d.title || "Empty document", 1), tail(d.tail, fit(small ? 36 : 46, small ? 15 : 18))], [sub(d.words + " words")]);
        case "code":
            {
                const lines = d.lines ?? [];
                const shown = Math.min(lines.length, fit(26, 15));
                const from = Math.max(0, Math.min((d.selected ?? 1) - Math.ceil(shown / 2), lines.length - shown));
                return out([title(d.file, 1), list(lines.slice(from, from + shown).map((l, i) => (from + i + 1) + "  " + l), true)]);
            }
        case "terminal":
            return out([list((d.lines ?? []).slice(-Math.max(1, fit(16, 14))).concat([d.cwd + "$ " + (d.input ?? "") + "▋"]), true)], [], [], true);
        case "browser":
            return out([words(d.title), text(d.url, small ? 1 : 2)], small ? [] : [sub(d.loading ? "Loading…" : d.offline ? "Nothing was sent" : d.bookmarked ? "★ Bookmarked" : "Local page")]);
        case "calculator":
            return out([{
                        k: "figure",
                        v: d.expr || "0"
                    }, d.last ? {
                        k: "right",
                        v: d.last.error ? d.last.expr + ": " + d.last.error : d.last.expr + " = " + d.last.value
                    } : null, d.memory ? {
                        k: "right",
                        v: "Memory " + d.memory
                    } : null], [], [], false, true);
        case "calendar":
            {
                const top = [title(d.label, 1)];
                if (!d.events?.length)
                    top.push(sub("Nothing scheduled"));
                for (const e of (d.events ?? []).slice(0, small ? 1 : Math.max(1, fit(30, 34))))
                    top.push({
                        k: "event",
                        v: e.start + "–" + e.end,
                        title: e.title
                    });
                return out(top);
            }
        case "clock":
            if (d.tab === "clock")
                return out([big(d.time), small ? null : sub(d.date)], [], [], false, true);
            return out([big(d.stopwatch), sub("Stopwatch" + (d.laps ? " · " + d.laps + " laps" : ""))], [], [play(act("stopwatch"))], false, true);
        case "weather":
            return out([big(d.temp + "°" + d.unit), title(d.condition, 1), small ? null : sub(d.place)], [sub(d.day + " " + d.hi + "° / " + d.lo + "°")]);
        case "news":
            return out([title(d.title, small ? 3 : fit(40, 20))], small ? [] : [sub(d.source + " · " + d.time), sub(d.unread + " unread")]);
        case "files":
            return out([title("/" + d.path, 1), sub(d.selected ? "Selected: " + d.selected : d.count + (d.count === 1 ? " item" : " items")), small ? null : list((d.names ?? []).slice(0, fit(46, 17)).map(f => f.folder ? f.name + "/" : f.name))]);
        case "database":
            return out([{
                        k: "count",
                        v: d.rows,
                        label: "rows"
                    }, title(d.table, 1), d.error ? text(d.error, 3) : small ? null : list((d.first ?? []).slice(0, fit(66, 17)), true)]);
        case "disk":
            return out([title(d.name, 1), big((d.total - d.used) + " GB"), sub("free of " + d.total + " GB")], [{
                        k: "space",
                        v: d.parts
                    }, small ? null : sub(d.scan === null ? d.used + " GB used" : d.scan >= 100 ? "Verified: no errors" : "Verifying " + d.scan + "%")]);
        case "activity":
            return out([{
                        k: "pair",
                        v: [[d.cpu + "%", "CPU"], [d.mem + "%", "Memory"]]
                    }, small ? null : {
                        k: "spark",
                        v: d.samples
                    }], [sub(d.windows + " windows" + (d.paused ? " · paused" : ""))]);
        case "taskmgr":
            return out([sub("CPU"), big(d.cpu + "%"), bar(d.cpu), sub("Memory " + d.memory + " MB"), bar(d.memory / 2048 * 100)], small ? [] : [sub(d.count + " processes"), d.top ? text(d.top.name + " " + d.top.memory + " MB", 1) : null]);
        case "presentation":
            return out([words(d.title), small ? null : text(d.body, fit(58, 18))], [sub("Slide " + d.index + " of " + d.total)], [{
                        icon: "chevron-right",
                        run: act("next")
                    }]);
        case "tileconfig":
            return out([big(d.size), title(d.title, 1), sub(d.widgets + (d.widgets === 1 ? " widget" : " widgets") + " placed")], small ? [] : [sub("Tile being configured")]);
        case "about":
            return out([words(d.app ?? "Modern OS"), sub(d.app ? "About this app" : "A desktop on Hyprland and Quickshell")], small ? [] : [sub(d.windows + " windows · " + d.workspaces + " workspaces")]);
        }
        return null;
    }

    component W: Text {
        property real size: 11
        property real line: 16
        color: "white"
        font.family: Theme.font
        font.pixelSize: size
        textFormat: Text.PlainText
        elide: Text.ElideRight
        lineHeightMode: Text.FixedHeight
        lineHeight: line
        topPadding: Math.max(0, (line - size * 1.2) / 2)
        // a CSS line box: the padding centres the words, it does not add to them
        height: Math.max(1, lineCount) * line
    }

    component Meter: Rectangle {
        property real part: 0
        height: 6
        color: Qt.rgba(0, 0, 0, 0.3)
        Rectangle {
            width: parent.width * Math.max(0, Math.min(1, parent.part))
            height: parent.height
            color: "white"
        }
    }

    component Item_: Loader {
        id: slot
        required property var item
        width: parent?.width ?? 0

        sourceComponent: ({
                big: big_,
                title: title_,
                sub: sub_,
                text: text_,
                tail: tail_,
                right: right_,
                lines: lines_,
                bar: bar_,
                count: count_,
                pair: pair_,
                spark: spark_,
                levels: levels_,
                space: space_,
                track: track_,
                person: person_,
                badge: badge_,
                figure: figure_,
                event: event_
            })[item.k]

        Component {
            id: big_
            W {
                // A large face sets words as large as figures (the demo's CSS
                // gives the size rule more weight than the words one).
                size: root.large ? 46 : slot.item.words ? (root.mini ? 15 : 24) : root.mini ? 22 : 34
                line: root.large ? 54 : slot.item.words ? (root.mini ? 20 : 30) : root.mini ? 26 : 40
                font.weight: Font.Light
                text: slot.item.v
            }
        }
        Component {
            id: title_
            W {
                size: root.mini ? 12 : 15
                line: root.mini ? 16 : 20
                font.weight: Font.DemiBold
                wrapMode: Text.WrapAtWordBoundaryOrAnywhere
                maximumLineCount: slot.item.lines
                text: slot.item.v
            }
        }
        // the time and the name sit together, with no gap between them
        Component {
            id: event_
            Column {
                W {
                    width: parent.width
                    opacity: 0.9
                    text: slot.item.v
                }
                W {
                    width: parent.width
                    size: root.mini ? 11 : 13
                    line: root.mini ? 15 : 18
                    text: slot.item.title
                }
            }
        }

        Component {
            id: sub_
            W {
                opacity: 0.9
                text: slot.item.v
            }
        }
        Component {
            id: right_
            W {
                horizontalAlignment: Text.AlignRight
                opacity: 0.9
                text: slot.item.v
            }
        }
        Component {
            id: text_
            W {
                size: root.mini ? 11 : 13
                line: root.mini ? 15 : 18
                wrapMode: Text.WrapAtWordBoundaryOrAnywhere
                maximumLineCount: slot.item.lines
                text: slot.item.v
            }
        }
        Component {
            id: tail_
            Item {
                height: Math.min(words.height, slot.item.lines * words.line)
                clip: true

                W {
                    id: words
                    y: parent.height - height
                    width: parent.width
                    size: root.mini ? 11 : 13
                    line: root.mini ? 15 : 18
                    wrapMode: Text.WrapAtWordBoundaryOrAnywhere
                    elide: Text.ElideNone
                    text: slot.item.v
                }
            }
        }
        Component {
            id: figure_
            W {
                // Read whole: set smaller as it grows.
                readonly property int usual: root.mini ? 22 : root.large ? 46 : 34
                size: Math.max(14, Math.min(usual, Math.floor(width / (String(slot.item.v).length * 0.58))))
                line: size + 6
                font.weight: Font.Light
                horizontalAlignment: Text.AlignRight
                elide: Text.ElideLeft
                text: slot.item.v
            }
        }
        Component {
            id: lines_
            Column {
                Repeater {
                    model: slot.item.v
                    W {
                        required property var modelData
                        width: parent.width
                        size: slot.item.mono ? 11 : 12
                        line: slot.item.mono ? 15 : 17
                        font.family: slot.item.mono ? AppStore.mono : Theme.font
                        text: modelData
                    }
                }
            }
        }
        Component {
            id: bar_
            Item {
                height: 12
                Meter {
                    y: 2
                    width: parent.width
                    part: slot.item.v / 100
                }
            }
        }
        Component {
            id: count_
            Row {
                spacing: 6
                W {
                    id: number
                    size: root.mini ? 22 : root.large ? 46 : 34
                    line: root.mini ? 26 : root.large ? 54 : 40
                    font.weight: Font.Light
                    text: slot.item.v
                }
                W {
                    anchors.baseline: number.baseline
                    opacity: 0.9
                    text: slot.item.label
                }
            }
        }
        Component {
            id: pair_
            Row {
                spacing: 8
                Repeater {
                    model: slot.item.v
                    Column {
                        required property var modelData
                        width: (slot.width - 8) / 2
                        W {
                            width: parent.width
                            size: root.mini ? 22 : 34
                            line: root.mini ? 26 : 40
                            font.weight: Font.Light
                            text: modelData[0]
                        }
                        W {
                            opacity: 0.9
                            text: modelData[1]
                        }
                    }
                }
            }
        }
        Component {
            id: spark_
            Canvas {
                height: 30
                property var values: slot.item.v ?? []
                onValuesChanged: requestPaint()
                onWidthChanged: requestPaint()
                onPaint: {
                    const c = getContext("2d");
                    c.reset();
                    if (values.length < 2)
                        return;
                    c.strokeStyle = "white";
                    c.lineWidth = 2;
                    c.beginPath();
                    values.forEach((v, i) => c.lineTo(i / (values.length - 1) * width, 30 - Math.min(100, v) / 100 * 28));
                    c.stroke();
                }
            }
        }
        Component {
            id: levels_
            Row {
                height: 32
                spacing: 2
                Repeater {
                    model: slot.item.v
                    Rectangle {
                        required property var modelData
                        anchors.bottom: parent.bottom
                        width: Math.max(1, (slot.width - 2 * (slot.item.v.length - 1)) / slot.item.v.length)
                        height: 32 * modelData / 100
                        color: "white"
                    }
                }
            }
        }
        Component {
            id: space_
            Rectangle {
                height: 14
                color: Qt.rgba(0, 0, 0, 0.3)
                Row {
                    Repeater {
                        model: slot.item.v ?? []
                        Rectangle {
                            required property var modelData
                            width: slot.width * modelData.width / 100
                            height: 14
                            color: "white"
                            opacity: modelData.shade
                        }
                    }
                }
            }
        }
        Component {
            id: track_
            // The art beside the words on a wide tile, above them otherwise.
            Grid {
                columns: root.wide ? 2 : 1
                spacing: root.wide ? 8 : 6
                Rectangle {
                    visible: !root.mini
                    width: 48
                    height: 48
                    color: "#33ffffff"
                    W {
                        anchors.centerIn: parent
                        size: 22
                        text: slot.item.drawn ? "" : slot.item.v
                    }
                    Icon {
                        anchors.centerIn: parent
                        visible: !!slot.item.drawn
                        name: slot.item.drawn ? slot.item.v : ""
                        size: 26
                        color: "white"
                    }
                }
                Column {
                    width: slot.width - (root.wide && !root.mini ? 56 : 0)
                    W {
                        width: parent.width
                        size: root.mini ? 12 : 15
                        line: root.mini ? 16 : 20
                        font.weight: Font.DemiBold
                        wrapMode: Text.Wrap
                        maximumLineCount: 2
                        text: slot.item.title ?? ""
                    }
                    W {
                        width: parent.width
                        opacity: 0.9
                        text: slot.item.sub ?? ""
                    }
                }
            }
        }
        Component {
            id: badge_
            Item {
                height: 34
                Rectangle {
                    width: 34
                    height: 34
                    color: slot.item.tint ?? "#33ffffff"
                    border.color: "white"
                    border.width: 2
                    W {
                        anchors.centerIn: parent
                        size: 13
                        font.weight: Font.DemiBold
                        text: slot.item.v
                    }
                }
            }
        }
        Component {
            id: person_
            Row {
                spacing: 8
                Rectangle {
                    visible: !root.mini
                    width: 34
                    height: 34
                    color: slot.item.tint ?? "#33ffffff"
                    border.color: "white"
                    border.width: 2
                    W {
                        anchors.centerIn: parent
                        size: 13
                        font.weight: Font.DemiBold
                        text: slot.item.initials ?? ""
                    }
                }
                W {
                    anchors.verticalCenter: parent.verticalCenter
                    width: slot.width - (root.mini ? 0 : 42)
                    size: root.mini ? 12 : 15
                    line: root.mini ? 16 : 20
                    font.weight: Font.DemiBold
                    text: slot.item.v
                }
            }
        }
    }

    // A live tile's light from the top edge.
    Rectangle {
        anchors.fill: parent
        visible: !root.spec?.screen
        gradient: Gradient {
            GradientStop {
                position: 0
                color: "#1fffffff"
            }
            GradientStop {
                position: 0.42
                color: "#05ffffff"
            }
            GradientStop {
                position: 1
                color: "#1a000000"
            }
        }
    }

    Item {
        anchors.fill: parent
        anchors.leftMargin: root.mini ? 8 : 12
        anchors.rightMargin: root.mini ? 8 : 12
        anchors.topMargin: root.mini ? 6 : 10
        anchors.bottomMargin: actions.visible ? actions.height + root.footRoom : root.footRoom || (root.mini ? 4 : 8)
        clip: true

        Column {
            y: root.spec?.middle ? Math.round((parent.height - height) / 2) : 0
            width: parent.width
            spacing: root.mini ? 1 : 4

            Repeater {
                model: root.spec?.top ?? []

                Item_ {
                    required property var modelData
                    item: modelData
                }
            }
        }
        Column {
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 2
            width: parent.width
            spacing: root.mini ? 1 : 4

            Repeater {
                model: root.spec?.foot ?? []

                Item_ {
                    required property var modelData
                    item: modelData
                }
            }
        }
    }

    Row {
        id: actions
        visible: (root.spec?.actions.length ?? 0) > 0
        anchors.right: parent.right
        anchors.rightMargin: root.mini ? 4 : 6
        anchors.bottom: parent.bottom
        anchors.bottomMargin: root.footRoom
        height: root.mini ? 28 : 40
        topPadding: root.mini ? 1 : 4
        spacing: 6

        Repeater {
            model: root.spec?.actions ?? []

            Rectangle {
                id: button
                required property var modelData
                width: root.mini ? 24 : 30
                height: width
                radius: width / 2
                color: press.containsMouse ? "white" : "#33000000"
                border.color: "white"
                border.width: 2
                activeFocusOnTab: true
                Keys.onReturnPressed: modelData.run()

                Icon {
                    anchors.centerIn: parent
                    name: button.modelData.icon
                    size: 15
                    color: press.containsMouse ? "#111111" : "white"
                }
                MouseArea {
                    id: press
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: button.modelData.run()
                }
            }
        }
    }

    Rectangle {
        anchors.fill: parent
        color: "transparent"
        border.width: root.lit ? 3 : 1
        border.color: root.lit ? Theme.accent : "#40000000"
    }
}
