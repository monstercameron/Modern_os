pragma ComponentBehavior: Bound

import QtQuick
import QtQuick.Shapes
import qs.services
import qs.components
import qs.apps
import qs.start

// What one of the prototype's apps shows on its tile, one face per app
// (features/tiles/content).
Item {
    id: root

    required property var tile
    required property var live
    property bool hovered: false
    property bool focused: false
    property int unread: 0

    readonly property string app: tile.app
    readonly property var entry: Feeds.state[app] ?? null
    readonly property var data_: entry?.data ?? null
    // Read by the tile for its status light and progress line.
    readonly property var feed: data_
    property bool overControl: false

    readonly property int tier: live.tier
    readonly property bool shownControls: tier === 3 || (tier === 2 && (hovered || focused))
    readonly property bool small: live.localHeight < 120
    readonly property int lines: tier < 2 || (shownControls && small) ? 1 : 2
    readonly property bool extras: tier === 3
    readonly property string layout: live.layout

    readonly property color ink: Theme.tileText
    function soft(amount) {
        return Theme.alpha(Theme.tileText, amount);
    }

    function quick(intent) {
        AppStore.run(app, intent);
        Ui.closeStart();
    }

    function markRead() {
        Notifications.readApp(tile.id);
    }

    readonly property var channel: app === "music" || app === "video" || app === "podcast" ? Playback.state[app] : null
    readonly property var item: channel ? Playback.itemOf(app, channel.id) : null

    function media() {
        return [
            {
                icon: "skip-back",
                rank: 2,
                run: () => Playback.skip(app, -1)
            },
            {
                icon: channel.playing ? "pause" : "play",
                text: channel.playing ? "Pause" : "Play",
                rank: 0,
                run: () => Playback.toggle(app)
            },
            {
                icon: "skip-forward",
                rank: 1,
                run: () => Playback.skip(app, 1)
            }
        ];
    }

    readonly property var read: ({
            icon: "check",
            run: () => markRead()
        })

    readonly property var controls: {
        const one = (icon, text, intent) => ({
                    icon: icon,
                    text: text,
                    run: () => quick(intent)
                });
        switch (app) {
        case "email":
            return [one("pen-line", "Compose", {
                    action: "compose"
                })].concat(unread > 0 ? [read] : []);
        case "messages":
            return unread > 0 ? [one("reply", "Reply to Sarah", {
                    action: "reply",
                    contact: "Sarah Johnson"
                }), read] : [];
        case "chat":
            return [one("messages-square", "Open Chat", {
                    action: "openChat",
                    chat: "team-standup"
                })].concat(unread > 0 ? [read] : []);
        case "calendar":
            return [one("plus", "Add Event", {
                    action: "addEvent"
                })];
        case "tasks":
            return [one("plus", "Add Task", {
                    action: "addTask"
                })];
        case "notes":
            return [one("plus", "New Note", {
                    action: "newNote"
                })];
        case "music":
        case "podcast":
            return media();
        case "video":
            return media().concat([Object.assign(one("external-link", "", {
                        action: "resume",
                        video: "nature-doc"
                    }), {
                    rank: 3
                })]);
        case "maps":
            return [one("navigation", "Start Navigation", {
                    action: "navigate",
                    destination: root.destination
                })];
        case "terminal":
            return [one("refresh-cw", "Re-run Command", {
                    action: "rerun",
                    command: "npm run dev"
                })];
        case "browser":
            return [one("globe", "MSN", {
                    url: "https://www.msn.com"
                }), one("newspaper", "News", {
                    url: "https://news.google.com"
                })];
        case "code":
            return [one("file-code", "Open Recent", {
                    action: "openRecent",
                    file: "App.jsx"
                })];
        case "pdf":
            return [one("book-open", "Continue Reading", {
                    action: "continue",
                    file: "Q3-report.pdf",
                    page: 12
                })];
        case "contacts":
            return [one("phone", "Call", {
                    action: "call",
                    contact: "Sarah Johnson"
                }), one("message-square", "Text", {
                    action: "message",
                    contact: "Sarah Johnson"
                })];
        }
        return [];
    }
    // Trimmed to what the tile holds, the most wanted kept.
    readonly property var kept: {
        const best = controls.slice().map((c, i) => ({
                    c: c,
                    key: (c.rank ?? 0) * 100 + i
                })).sort((a, b) => a.key - b.key).slice(0, live.maxControls).map(x => x.c);
        return controls.filter(c => best.includes(c));
    }

    readonly property string destination: {
        const hour = new Date().getHours();
        return hour >= 17 ? "Home" : hour >= 8 ? "Work" : "Coffee Shop";
    }

    // How many times this app's feed has moved since the face appeared.
    property int beat: 0
    onEntryChanged: beat++

    // ------------------------------------------------------------- pieces

    component T: Text {
        property real size: 11
        color: root.ink
        font.family: Theme.font
        font.pixelSize: size
        textFormat: Text.PlainText
        elide: Text.ElideRight
        height: Math.round(size * 1.5)
        verticalAlignment: Text.AlignVCenter
    }
    component Title: T {
        size: 16
        bottomPadding: 2 // sits where the browser's line box puts it
        font.weight: Font.DemiBold
        text: root.tile.name
    }
    component Glyph: Icon {
        name: root.tile.glyph
        size: 24
        color: root.ink
        opacity: 0.9
    }
    component Count: Rectangle {
        visible: root.unread > 0
        width: visible ? number.implicitWidth + 12 : 0
        height: 20
        radius: 4
        color: root.soft(0.3)

        T {
            id: number
            anchors.centerIn: parent
            size: 12
            text: root.unread
        }
    }
    component Hint: Rectangle {
        property alias text: words.text
        property bool mono: false
        visible: root.extras && text !== ""
        width: parent ? parent.width : 0
        height: visible ? 21 : 0
        color: Qt.rgba(0, 0, 0, 0.2)

        T {
            id: words
            x: 8
            y: 4
            width: parent.width - 16
            size: 9
            color: root.soft(0.8)
            font.family: parent.mono ? AppStore.mono : Theme.font
        }
    }
    component Chip: Rectangle {
        property alias text: words.text
        property real dim: 1
        width: parent ? parent.width : 0
        height: 17
        color: Qt.rgba(0, 0, 0, 0.2)

        T {
            id: words
            x: 4
            y: 2
            width: parent.width - 8
            size: 9
            height: 13
            font.family: AppStore.mono
            opacity: parent.dim
        }
    }
    component Progress: Rectangle {
        property real part: 0
        width: parent ? parent.width : 0
        height: 4
        radius: 2
        color: Qt.rgba(0, 0, 0, 0.3)

        Rectangle {
            width: parent.width * parent.part
            height: 4
            radius: 2
            color: root.soft(0.8)
        }
    }
    // The newest word of a feed, coming in as the feed asks.
    component LiveLine: Column {
        id: line
        property string headline: root.data_?.headline ?? ""
        property string sub: root.data_?.sub ?? ""
        width: parent ? parent.width : 0

        onHeadlineChanged: if (Theme.allows("tileContent"))
            arrive.restart()

        transform: Translate {
            id: shift
        }
        ParallelAnimation {
            id: arrive
            NumberAnimation {
                target: shift
                property: root.entry?.effect === "slide" ? "x" : "y"
                from: 8
                to: 0
                duration: Theme.ms(300)
                easing.type: Easing.OutCubic
            }
            NumberAnimation {
                target: line
                property: "opacity"
                from: 0
                to: 1
                duration: Theme.ms(300)
            }
        }

        T {
            width: parent.width
            size: 10
            font.weight: Font.Medium
            text: line.headline
        }
        T {
            width: parent.width
            visible: root.lines > 1 && text !== ""
            size: 10
            color: root.soft(0.7)
            text: line.sub
        }
    }

    component Controls: Flow {
        id: strip
        visible: root.shownControls && root.kept.length > 0
        width: parent ? parent.width : 0
        spacing: 4
        flow: root.layout === "vertical-stack" ? Flow.TopToBottom : Flow.LeftToRight

        readonly property bool labels: (root.layout === "horizontal-strip" || root.layout === "toolbar") && root.live.localWidth >= 260
        readonly property bool stacked: root.layout === "vertical-stack"
        readonly property int worded: root.kept.filter(c => labels && c.text).length
        readonly property real fixed: {
            let sum = 0;
            for (const c of root.kept)
                if (!(labels && c.text))
                    sum += 29 + 4;
            return sum;
        }

        Repeater {
            model: root.kept.length

            TileControl {
                required property int index
                readonly property var spec: root.kept[index] ?? ({})
                icon: spec.icon ?? "check"
                text: strip.labels ? spec.text ?? "" : ""
                round: root.layout === "icon-pill"
                width: strip.stacked ? strip.width : text !== "" && root.layout !== "icon-pill" ? (strip.width - strip.fixed - 4 * (strip.worded - 1)) / strip.worded : implicitWidth
                onUsed: spec.run()
                onHoveredChanged: root.overControl = hovered
            }
        }
    }

    // ------------------------------------------------------------- faces

    Loader {
        anchors.fill: parent
        sourceComponent: ({
                email: mail,
                messages: mail,
                music: music,
                photos: photos,
                news: news,
                weather: weather,
                contacts: contacts,
                text: note,
                calendar: calendar,
                chat: plain,
                tasks: plain,
                notes: plain,
                video: plain,
                podcast: plain,
                maps: plain,
                files: plain,
                terminal: plain,
                browser: plain,
                code: plain,
                pdf: plain
            })[root.app] ?? other
    }

    // Name and words at the top, the icon beside them, controls at the foot.
    component Head: Item {
        default property alias words: column.data
        width: parent ? parent.width : 0
        height: column.height

        Column {
            id: column
            width: parent.width - 32
        }
        Glyph {
            anchors.right: parent.right
        }
    }

    Component {
        id: mail

        Item {
            Head {
                Row {
                    spacing: 8

                    Title {}
                    Count {
                        anchors.verticalCenter: parent.verticalCenter
                    }
                }
                Item {
                    width: 1
                    height: 4
                    visible: root.unread > 0
                }
                LiveLine {
                    visible: root.unread > 0 && headline !== ""
                }
                T {
                    visible: root.app === "email" && root.unread > 0 && !root.data_
                    size: 10
                    color: root.soft(0.7)
                    text: "Nothing new"
                }
            }
            Column {
                anchors.bottom: parent.bottom
                width: parent.width
                spacing: 4

                Hint {
                    text: root.app === "messages" && root.unread > 0 ? "⏰ 2 min ago" : ""
                }
                Controls {}
            }
        }
    }

    Component {
        id: plain

        Item {
            id: face
            readonly property string first: ({
                    chat: "Team Standup",
                    video: root.item?.title ?? "",
                    maps: "📍 " + root.destination,
                    pdf: "Q3 Report.pdf"
                })[root.app] ?? ""
            readonly property string second: ({
                    chat: "Alex: \"Let's sync up at 3pm\"",
                    video: root.app === "video" ? "⏱️ " + Playback.clockTime(Playback.positionOf(Playback.state, "video", root.channel.id)) + " / " + Playback.clockTime(root.item.duration) + (root.channel.playing ? " · Playing" : "") : "",
                    maps: "🚗 " + (root.destination === "Home" ? "15 min" : root.destination === "Work" ? "12 min" : "5 min") + " via Market St",
                    pdf: "📄 Page 12 of 24"
                })[root.app] ?? ""
            // One quiet line under the name, at 11px.
            readonly property string under: ({
                    tasks: "Pending: " + (root.data_?.value ?? 7) + " tasks",
                    notes: "12 notes",
                    podcast: root.app === "podcast" ? (root.item?.title ?? "") + (root.channel.playing ? " · Playing" : "") : "",
                    files: "Quick access",
                    browser: "Bookmarks"
                })[root.app] ?? ""

            Head {
                Title {
                    width: parent.width
                }
                Item {
                    width: 1
                    height: 4
                }
                T {
                    visible: text !== ""
                    width: parent.width
                    color: root.soft(0.7)
                    text: face.under
                }
                T {
                    visible: text !== ""
                    width: parent.width
                    size: 10
                    font.weight: Font.Medium
                    text: face.first
                }
                T {
                    visible: text !== "" && root.lines > 1
                    width: parent.width
                    size: 10
                    color: root.soft(0.7)
                    text: face.second
                }
                Chip {
                    visible: root.app === "terminal"
                    text: "$ npm run dev"
                }
                Chip {
                    visible: root.app === "code"
                    text: "📄 App.jsx:142"
                }
                Item {
                    width: 1
                    height: 2
                    visible: root.app === "code"
                }
                Chip {
                    visible: root.app === "code" && root.lines > 1
                    text: "📄 utils.js:56"
                    dim: 0.7
                }
            }
            Column {
                anchors.bottom: parent.bottom
                width: parent.width
                spacing: 4

                Hint {
                    text: ({
                            chat: "👥 12 members • 5 new",
                            tasks: "✓ Finish presentation",
                            notes: "📝 Meeting notes...",
                            maps: "Traffic: Light",
                            terminal: "✓ Exit code: 0"
                        })[root.app] ?? ""
                    mono: root.app === "terminal"
                }
                Hint {
                    visible: root.app === "files" && !root.small && root.tier >= 2
                    height: visible ? 21 : 0
                    text: "📄 " + (Media.documents[0] ? Media.name(Media.documents[0]) : "Project.docx")
                }
                Hint {
                    visible: root.app === "files" && !root.small && root.tier >= 2
                    height: visible ? 21 : 0
                    text: "📊 " + (Media.documents[1] ? Media.name(Media.documents[1]) : "Report.xlsx")
                }
                Progress {
                    visible: root.app === "video" ? !(root.shownControls && root.small) : root.app === "pdf" && root.extras
                    part: root.app === "video" ? Playback.positionOf(Playback.state, "video", root.channel.id) / root.item.duration : 0.5
                }
                Controls {}
            }
        }
    }

    Component {
        id: calendar

        Item {
            // What is next on the front, today on the back, turning over
            // with each update.
            readonly property bool back: root.beat % 2 === 1 && !root.hovered && !root.focused && Theme.allows("tileContent")
            readonly property date today: new Date()

            Head {
                Row {
                    visible: back
                    spacing: 8

                    T {
                        id: day
                        size: 36
                        height: 36
                        font.weight: Font.Light
                        text: today.getDate()
                    }
                    T {
                        anchors.baseline: day.baseline
                        color: root.soft(0.8)
                        text: today.toLocaleDateString(Qt.locale("en_US"), "dddd")
                    }
                }
                Title {
                    visible: !back
                    width: parent.width
                }
                Item {
                    width: 1
                    height: 4
                    visible: !back
                }
                T {
                    visible: !back
                    width: parent.width
                    color: root.soft(0.7)
                    text: root.data_ ? root.data_.headline + " " + root.data_.sub : "Today: 3 events"
                }
            }
            Column {
                anchors.bottom: parent.bottom
                width: parent.width
                spacing: 4

                Hint {
                    text: "9:00 Team Meeting"
                }
                Controls {}
            }
        }
    }

    Component {
        id: music

        Item {
            Row {
                width: parent.width
                spacing: 12

                Rectangle {
                    id: art
                    visible: root.live.localWidth >= 200
                    width: 40
                    height: 40
                    color: root.soft(0.3)

                    T {
                        anchors.centerIn: parent
                        size: 10
                        text: "🎵"
                    }
                }
                Column {
                    width: parent.width - (art.visible ? 52 : 0)

                    Title {
                        width: parent.width
                        text: root.item?.title ?? ""
                    }
                    T {
                        width: parent.width
                        color: root.soft(0.7)
                        text: (root.item?.artist ?? "") + (root.channel.playing ? " · Playing" : "")
                    }
                }
            }
            Controls {
                anchors.bottom: parent.bottom
            }
        }
    }

    // A drawn picture; there are no photos to ship.
    component Scene: Shape {
        id: scene
        property int index: 0
        readonly property var scenes: [
            {
                sky: ["#f6a65a", "#f9d29d"],
                sun: [120, 30, 14, "#fff3c4"],
                land: [["M0 62Q45 40 90 62T180 56V90H0Z", "#c9713f"], ["M0 76Q60 54 110 74T180 70V90H0Z", "#8f4527"]]
            },
            {
                sky: ["#2b3a67", "#e8836b"],
                sun: [80, 52, 17, "#ffd27d"],
                land: [["M0 54H180V90H0Z", "#1f4e6b"], ["M0 68Q45 62 90 68T180 68V90H0Z", "#133247"]]
            },
            {
                sky: ["#5b8fc7", "#cfe3f2"],
                sun: [34, 22, 9, "#ffffff"],
                land: [["M0 72L48 26L78 58L112 18L180 74V90H0Z", "#46617d"], ["M0 80L40 58L86 78L132 52L180 80V90H0Z", "#27394d"]]
            },
            {
                sky: ["#1f6f6b", "#a8d8b9"],
                sun: [142, 24, 10, "#f4ffe0"],
                land: [["M0 58L12 40L24 58L36 36L50 60L66 42L80 62L96 34L112 60L128 44L142 62L158 38L180 60V90H0Z", "#17513f"], ["M0 76Q60 62 120 76T180 74V90H0Z", "#0d3328"]]
            },
            {
                sky: ["#0d1033", "#4a3a78"],
                sun: [138, 22, 8, "#e8e6ff"],
                land: [["M0 90V54H20V40H38V62H54V30H70V58H90V46H108V66H124V36H142V56H160V48H180V90Z", "#14132b"], ["M0 90Z", "#14132b"]]
            }
        ]
        readonly property var one: scenes[((index % 5) + 5) % 5]
        // Covers the tile as "slice" does.
        readonly property real cover: Math.max(parent.width / 180, parent.height / 90)

        width: 180
        height: 90
        x: (parent.width - 180 * cover) / 2
        y: (parent.height - 90 * cover) / 2
        transform: Scale {
            xScale: scene.cover
            yScale: scene.cover
        }

        ShapePath {
            strokeColor: "transparent"
            fillGradient: LinearGradient {
                y2: 90
                GradientStop {
                    position: 0
                    color: scene.one.sky[0]
                }
                GradientStop {
                    position: 1
                    color: scene.one.sky[1]
                }
            }
            PathRectangle {
                width: 180
                height: 90
            }
        }
        ShapePath {
            strokeColor: "transparent"
            fillColor: scene.one.sun[3]
            PathAngleArc {
                centerX: scene.one.sun[0]
                centerY: scene.one.sun[1]
                radiusX: scene.one.sun[2]
                radiusY: scene.one.sun[2]
                sweepAngle: 360
            }
        }
        ShapePath {
            strokeColor: "transparent"
            fillColor: scene.one.land[0][1]
            PathSvg {
                path: scene.one.land[0][0]
            }
        }
        ShapePath {
            strokeColor: "transparent"
            fillColor: scene.one.land[1][1]
            PathSvg {
                path: scene.one.land[1][0]
            }
        }
    }

    component Scrim: Rectangle {
        anchors.fill: parent
        gradient: Gradient {
            GradientStop {
                position: 0
                color: "transparent"
            }
            GradientStop {
                position: 0.5
                color: Qt.rgba(0, 0, 0, 0.1)
            }
            GradientStop {
                position: 1
                color: Qt.rgba(0, 0, 0, 0.65)
            }
        }
    }

    // How far the art reaches past the face, to the tile's edges.
    readonly property real edge: live.padding / live.faceZoom

    Component {
        id: photos

        Item {
            Item {
                anchors.fill: parent
                anchors.margins: -root.edge
                clip: true

                // The next picture pushes the last one off the top.
                Item {
                    id: roll
                    width: parent.width
                    height: parent.height

                    Scene {
                        index: root.beat
                    }
                    // The one being pushed out rides above it.
                    Scene {
                        y: -roll.height
                        visible: push.running
                        index: Math.max(0, root.beat - 1)
                    }

                    Connections {
                        target: root
                        function onBeatChanged() {
                            if (Theme.allows("tileContent"))
                                push.restart();
                        }
                    }
                    NumberAnimation {
                        id: push
                        target: roll
                        property: "y"
                        from: roll.height
                        to: 0
                        duration: Theme.ms(700)
                        easing.type: Easing.OutExpo
                    }
                }
                Scrim {}
            }
            Column {
                anchors.bottom: parent.bottom
                width: parent.width - 26

                Title {}
                T {
                    visible: root.lines > 1
                    color: root.soft(0.8)
                    text: (root.data_?.value ?? (Media.pictures.length || 1234)).toLocaleString(Qt.locale("en_US"), "f", 0) + " photos"
                }
            }
            Glyph {
                anchors.right: parent.right
                anchors.bottom: parent.bottom
                size: 18
            }
        }
    }

    Component {
        id: news

        Item {
            // One update scrolls up to read a story, the next back to a picture.
            readonly property bool up: !!root.data_?.headline && (root.beat % 2 === 1 || !Theme.allows("tileContent"))

            Item {
                anchors.fill: parent
                anchors.margins: -root.edge
                clip: true

                Column {
                    width: parent.width
                    y: up ? -parent.height : 0

                    Behavior on y {
                        NumberAnimation {
                            duration: Theme.ms(800)
                            easing.type: Easing.OutExpo
                        }
                    }

                    Item {
                        width: parent.width
                        height: parent.parent.height
                        clip: true

                        Scene {
                            index: root.data_?.headline?.length ?? 4
                        }
                        Scrim {}
                        Title {
                            x: root.edge
                            y: parent.height - height - root.edge
                        }
                        Glyph {
                            x: parent.width - width - root.edge
                            y: parent.height - height - root.edge
                            size: 18
                        }
                    }
                    Item {
                        width: parent.width
                        height: parent.parent.height

                        T {
                            x: root.edge
                            y: root.edge
                            width: parent.width - 2 * root.edge
                            height: Math.min(implicitHeight, 51)
                            size: 13
                            font.weight: Font.Light
                            wrapMode: Text.Wrap
                            maximumLineCount: 3
                            verticalAlignment: Text.AlignTop
                            text: root.data_?.headline ?? ""
                        }
                        T {
                            x: root.edge
                            y: parent.height - height - root.edge
                            width: parent.width - 2 * root.edge
                            size: 10
                            color: root.soft(0.75)
                            text: root.tile.name + " · " + (root.data_?.sub ?? "")
                        }
                    }
                }
            }
        }
    }

    Component {
        id: weather

        Item {
            Head {
                Title {}
                Item {
                    width: 1
                    height: 4
                }
                T {
                    visible: root.lines > 1
                    color: root.soft(0.7)
                    text: root.data_?.sub ?? "San Francisco"
                }
            }
            Column {
                anchors.bottom: parent.bottom
                width: parent.width

                T {
                    size: 30
                    height: 30
                    font.weight: Font.Bold
                    text: (root.data_?.value ?? 72) + "°"
                }
                T {
                    visible: root.extras
                    color: root.soft(0.8)
                    text: root.data_?.headline ?? "Partly cloudy"
                }
            }
        }
    }

    Component {
        id: contacts

        Item {
            id: wall
            readonly property var people: ["SC", "MW", "PR", "TA", "DO", "SJ", "MC", "AL", "JK", "RB", "NV", "EH", "LM", "KS", "FY", "GB", "IT", "CW", "OP", "ZH", "AV", "BD", "QU", "YN", "HR", "WE", "UG", "XI", "VK", "ML", "DS", "PF"]
            readonly property var shades: [root.soft(0.28), Qt.rgba(0, 0, 0, 0.18), root.soft(0.14), Qt.rgba(0, 0, 0, 0.06), root.soft(0.06)]
            readonly property int columns: Math.min(8, Math.max(3, Math.round(root.live.pixelWidth / 46)))
            readonly property int rows: Math.min(8, Math.max(1, Math.round((root.live.pixelHeight - 24 - root.live.padding) / 36)))
            // Two squares turn over at each update.
            property var turns: ({})

            Connections {
                target: root
                function onBeatChanged() {
                    const count = Math.min(wall.columns * wall.rows, 32);
                    const next = Object.assign({}, wall.turns);
                    for (const square of [(root.beat * 7 + 3) % count, (root.beat * 11 + 8) % count])
                        next[square] = (next[square] ?? 0) + 1;
                    wall.turns = next;
                }
            }

            Grid {
                x: -root.edge
                y: -root.edge
                columns: wall.columns

                Repeater {
                    model: Math.min(wall.columns * wall.rows, 32)

                    Rectangle {
                        id: square
                        required property int index
                        readonly property int person: (index + (wall.turns[index] ?? 0) * 13) % 32
                        width: (wall.width + 2 * root.edge) / wall.columns
                        // At any zoom but 1 the browser lets the mosaic run the
                        // whole tile, with the footer over its last row.
                        height: Math.max(0, wall.height + (root.live.faceZoom === 1 ? root.edge - 24 : 2 * root.edge)) / wall.rows
                        color: wall.shades[person % 5]

                        onPersonChanged: if (Theme.allows("tileContent"))
                            turn.restart()
                        transform: Rotation {
                            id: spin
                            origin.x: square.width / 2
                            origin.y: square.height / 2
                            axis {
                                x: 0
                                y: 1
                                z: 0
                            }
                        }
                        NumberAnimation {
                            id: turn
                            target: spin
                            property: "angle"
                            from: -180
                            to: 0
                            duration: Theme.ms(600)
                            easing.type: Easing.OutExpo
                        }

                        T {
                            anchors.centerIn: parent
                            font.weight: Font.Light
                            text: wall.people[square.person]
                        }
                    }
                }
            }
            // A solid strip, so controls never sit on the initials.
            Rectangle {
                x: -root.edge
                width: parent.width + 2 * root.edge
                anchors.bottom: parent.bottom
                anchors.bottomMargin: -root.edge
                height: foot.height + 4 + root.edge
                color: Theme.tileColor(root.tile.color)

                Column {
                    id: foot
                    x: root.edge
                    y: 4
                    width: parent.width - 2 * root.edge
                    spacing: 4

                    Item {
                        width: parent.width
                        height: 20

                        Title {
                            width: parent.width - 24
                            height: 20
                            // While the controls are up, this says who they call.
                            text: root.shownControls ? "Sarah Johnson" : root.tile.name
                        }
                        Glyph {
                            anchors.right: parent.right
                            anchors.verticalCenter: parent.verticalCenter
                            size: 16
                        }
                    }
                    Controls {}
                }
            }
        }
    }

    Component {
        id: note

        Item {
            Glyph {
                size: 28
            }
            Column {
                anchors.bottom: parent.bottom
                width: parent.width
                spacing: 8
                transform: Translate {
                    x: nudge.value * 6
                }

                Spring {
                    id: nudge
                    to: root.hovered ? 1 : 0
                    mass: 0.8
                }

                Title {}
                Rectangle {
                    width: parent.width
                    height: 30
                    color: Qt.rgba(0, 0, 0, 0.15)

                    T {
                        x: 8
                        width: parent.width - 16
                        anchors.verticalCenter: parent.verticalCenter
                        size: 10
                        color: root.soft(0.8)
                        font.family: AppStore.mono
                        text: "project.md — \"Metro OS design...\""
                    }
                }
            }
        }
    }

    // Any other app: its icon, and what its feed says.
    Component {
        id: other

        // Stacked from the top: the icon with the name under it.
        Column {
            Glyph {
                size: 28
            }
            Column {
                width: parent.width
                transform: Translate {
                    x: push.value * 6
                }

                Spring {
                    id: push
                    to: root.hovered ? 1 : 0
                    mass: 0.8
                }

                Title {
                    width: parent.width
                }
                Row {
                    visible: root.data_?.value !== undefined
                    spacing: 4

                    T {
                        id: value
                        size: 20
                        height: 20
                        font.weight: Font.Bold
                        text: root.data_?.value ?? ""
                    }
                    T {
                        anchors.baseline: value.baseline
                        color: root.soft(0.7)
                        text: root.data_?.unit ?? ""
                    }
                    T {
                        visible: root.tier > 1
                        leftPadding: 4
                        anchors.baseline: value.baseline
                        size: 10
                        color: root.soft(0.6)
                        text: root.data_?.headline ?? ""
                    }
                }
                LiveLine {
                    visible: root.data_?.value === undefined && headline !== ""
                }
            }
        }
    }
}
