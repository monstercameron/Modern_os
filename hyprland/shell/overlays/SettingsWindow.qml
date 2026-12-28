pragma ComponentBehavior: Bound

import QtQuick
import QtQuick.Dialogs
import Quickshell
import Quickshell.Io
import Quickshell.Bluetooth
import Quickshell.Services.Pipewire
import qs.services
import qs.session
import qs.components
import qs.apps

// The prototype's Settings app as a window of the shell's own, working on the
// shell's settings and this computer's sound, network, radios and backlight.
FloatingWindow {
    id: win

    title: "Settings"
    implicitWidth: 900
    implicitHeight: 600
    color: Theme.surface
    onClosed: Prefs.windowOpen = false

    readonly property var sections: ["System", "Display", "Network", "Sound", "Personalization", "Apps", "Privacy", "Data & Storage"]
    readonly property string section: sections.includes(Prefs.section) ? Prefs.section : "Personalization"
    // What the last data action did, said in place.
    property string status
    property string themeNote
    property bool cleared
    property bool confirming
    property bool askedByPointer
    property bool forgetting // "Clear Saved Session" has been pressed once

    onSectionChanged: {
        status = "";
        cleared = false;
        themeNote = "";
        body.contentY = 0;
        refresh();
    }

    Component.onCompleted: refresh()

    // The machine.
    readonly property var sink: Pipewire.defaultAudioSink
    readonly property var sinks: Pipewire.nodes.values.filter(n => n.isSink && !n.isStream && n.audio)
    readonly property var adapter: Bluetooth.defaultAdapter
    property string wifi // "enabled", "disabled", or "" where it cannot be told
    property int brightness: -1
    property var networks: []
    property string asking // the network waiting for its password
    property string joining
    property string joinError
    property bool hasWifi: true

    function refresh() {
        radios.running = true;
        light.running = true;
        if (section === "Network")
            scan.running = true;
    }

    function setWifi(on) {
        wifi = on ? "enabled" : "disabled";
        switcher.command = ["nmcli", "radio", "wifi", on ? "on" : "off"];
        switcher.running = true;
    }

    function join(name, password) {
        const network = networks.find(n => n.name === name);
        joinError = "";
        // A new network with a lock on it: ask before trying.
        if (!password && network?.secured && !network.saved) {
            asking = name;
            return;
        }
        // A wrong password must not leave a connection behind.
        connector.fresh = !network?.saved;
        joining = name;
        joinError = "";
        // The password goes in on standard input, not on the command line.
        connector.secret = password;
        connector.command = ["nmcli", "--wait", "30"].concat(password ? ["--ask"] : [], ["device", "wifi", "connect", name]);
        connector.stdinEnabled = true;
        connector.running = true;
    }

    Timer {
        interval: 5000
        repeat: true
        running: win.visible && (win.section === "System" || win.section === "Network")
        onTriggered: win.refresh()
    }

    PwObjectTracker {
        objects: win.sinks
    }

    Process {
        id: radios
        command: ["sh", "-c", "nmcli radio wifi 2>/dev/null; nmcli -t -f TYPE device 2>/dev/null | grep -qx wifi && echo adapter"]
        stdout: StdioCollector {
            onStreamFinished: {
                const lines = text.split("\n");
                win.wifi = lines[0] === "enabled" || lines[0] === "disabled" ? lines[0] : "";
                win.hasWifi = lines.includes("adapter");
            }
        }
    }

    Process {
        id: light
        command: ["sh", "-c", "ls /sys/class/backlight 2>/dev/null | grep -q . && brightnessctl -m 2>/dev/null"]
        stdout: StdioCollector {
            onStreamFinished: {
                const found = text.match(/,(\d+)%,/);
                win.brightness = found ? Number(found[1]) : -1;
            }
        }
    }

    Process {
        id: switcher
        onExited: win.refresh()
    }

    Process {
        id: scan
        // The connections already known, then the networks in range.
        command: ["sh", "-c", "nmcli -t -f NAME connection show; echo; nmcli -t -f IN-USE,SECURITY,SSID device wifi list"]
        stdout: StdioCollector {
            onStreamFinished: {
                const plain = value => value.replace(/\\:/g, ":").replace(/\\\\/g, "\\");
                const lines = text.split("\n");
                const gap = lines.indexOf("");
                const known = lines.slice(0, gap).map(plain);
                const seen = new Map();
                for (const line of lines.slice(gap + 1)) {
                    const [use, security, ...rest] = line.split(":");
                    const name = plain(rest.join(":"));
                    if (name)
                        seen.set(name, {
                            active: !!seen.get(name)?.active || use === "*",
                            secured: security !== "" && security !== "--",
                            saved: known.indexOf(name) >= 0
                        });
                }
                const found = [...seen].map(([name, state]) => Object.assign({
                            name: name
                        }, state)).slice(0, 20);
                // Signal strength reorders every scan. A list with the same
                // networks stays as it is, so a password being typed is not lost.
                const key = list => list.map(n => [n.name, n.active, n.secured, n.saved].join()).sort().join("\n");
                if (key(found) !== key(win.networks))
                    win.networks = found;
            }
        }
    }

    Process {
        id: connector
        property string secret
        property bool fresh

        // Closed once the password is in: a second prompt then ends the attempt
        // rather than wait for an answer that will not come.
        onStarted: {
            if (secret)
                write(secret + "\n");
            stdinEnabled = false;
        }
        onExited: code => {
            // Without a password, a refusal only means one is needed.
            const tried = secret !== "";
            secret = "";
            if (code === 0) {
                win.asking = "";
            } else {
                win.joinError = tried ? "Could not connect to " + win.joining + "." : "";
                win.asking = win.joining;
                if (fresh)
                    Quickshell.execDetached(["nmcli", "connection", "delete", "id", win.joining]);
            }
            win.joining = "";
            scan.running = true;
        }
    }

    // What an export holds.
    function everything() {
        return {
            theme: Theme.choice,
            preferences: Prefs.saved,
            start: Apps.saved
        };
    }

    function exportSettings() {
        const name = "modern-shell-settings-" + Date.now() + ".json";
        exporter.named = name;
        exporter.command = ["sh", "-c", "mkdir -p \"$HOME/Downloads\" && printf '%s\\n' \"$1\" > \"$HOME/Downloads/$2\"", "sh", JSON.stringify(everything(), null, 2), name];
        exporter.running = true;
    }

    function importSettings(text) {
        let data = null;
        try {
            data = JSON.parse(text);
        } catch (error) {}
        if (!data || typeof data.theme !== "object" || typeof data.preferences !== "object") {
            status = "That file is not a settings export.";
            return;
        }
        Theme.keep(Theme.sane(data.theme));
        Prefs.put(data.preferences);
        if (data.start)
            Apps.restore(data.start);
        status = "Settings imported.";
    }

    Process {
        id: exporter
        property string named

        onExited: code => win.status = code === 0 ? "Settings exported to Downloads/" + named + "." : "The settings could not be written."
    }

    FileDialog {
        id: chooser
        title: "Import Settings"
        nameFilters: ["Settings export (*.json)"]
        // (a URL: spaces and the like come escaped)
        onAccepted: imported.path = decodeURIComponent(String(selectedFile).replace("file://", ""))
    }

    FileView {
        id: imported
        printErrors: false
        onLoaded: {
            win.importSettings(text());
            path = "";
        }
        onLoadFailed: win.status = "That file is not a settings export."
    }

    Item {
        id: root
        anchors.fill: parent

        ChromeStop {}

        readonly property Item focused: Window.activeFocusItem
        // Keeps what the keyboard is on in view.
        onFocusedChanged: {
            if (!focused || !page.item)
                return;
            let inside = false;
            for (let item = focused; item; item = item.parent)
                inside = inside || item === page.item;
            if (!inside)
                return;
            const at = focused.mapToItem(body.contentItem, 0, 0);
            if (at.y < body.contentY + 8)
                body.contentY = Math.max(0, at.y - 24);
            else if (at.y + focused.height > body.contentY + body.height - 8)
                body.contentY = Math.min(body.contentHeight - body.height, at.y + focused.height + 24 - body.height);
        }

        // The pages' list, four twelfths of the window.
        Item {
            id: side
            width: Math.round(win.width * 4 / 12)
            height: parent.height

            Rectangle {
                anchors.right: parent.right
                width: 1
                height: parent.height
                color: Theme.border
            }

            Column {
                x: 16
                y: 16
                width: side.width - 33
                spacing: 4

                Repeater {
                    id: nav
                    model: win.sections

                    Rectangle {
                        id: entry
                        required property string modelData
                        readonly property bool current: win.section === modelData

                        width: parent.width
                        height: 40
                        radius: 4
                        color: current ? Theme.accentSoft : over.containsMouse ? Theme.controlHover : "transparent"
                        activeFocusOnTab: true
                        Accessible.role: Accessible.Button
                        Accessible.name: modelData

                        function pick() {
                            Prefs.set("section", modelData);
                        }

                        Keys.onReturnPressed: pick()
                        Keys.onEnterPressed: pick()
                        Keys.onSpacePressed: pick()
                        Keys.onUpPressed: nav.itemAt(Math.max(0, win.sections.indexOf(modelData) - 1)).forceActiveFocus()
                        Keys.onDownPressed: nav.itemAt(Math.min(win.sections.length - 1, win.sections.indexOf(modelData) + 1)).forceActiveFocus()

                        // The wash the prototype lays over the page in use under the pointer.
                        Rectangle {
                            anchors.fill: parent
                            radius: parent.radius
                            visible: entry.current && over.containsMouse
                            color: Theme.alpha(Theme.text, 0.08)
                        }

                        Item {
                            width: 2
                            height: parent.height
                            clip: true
                            visible: entry.current

                            Rectangle {
                                width: 8
                                height: parent.height
                                radius: 4
                                color: Theme.accent
                            }
                        }

                        Label {
                            x: 12
                            anchors.verticalCenter: parent.verticalCenter
                            width: parent.width - 36
                            text: entry.modelData
                            font.pixelSize: Prefs.compactMode ? 14 : 16
                        }

                        Label {
                            anchors.right: parent.right
                            anchors.rightMargin: 12
                            anchors.verticalCenter: parent.verticalCenter
                            text: "›"
                            font.pixelSize: 16
                            color: Theme.textMuted
                        }

                        Rectangle {
                            anchors.fill: parent
                            visible: entry.activeFocus && !over.used
                            color: "transparent"
                            border.color: Theme.focusRing
                            border.width: 2
                            radius: parent.radius
                        }

                        onActiveFocusChanged: if (!activeFocus)
                            over.used = false

                        MouseArea {
                            id: over
                            property bool used

                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onPressed: used = true
                            onClicked: entry.pick()

                            PressFeedback {}
                        }
                    }
                }
            }
        }

        Flickable {
            id: body
            x: side.width
            width: parent.width - side.width
            height: parent.height
            contentWidth: width
            contentHeight: page.height + 48
            boundsBehavior: Flickable.StopAtBounds
            acceptedButtons: Qt.NoButton
            clip: true

            Loader {
                id: page
                x: 24
                y: 24
                width: body.width - 48
                height: item ? item.implicitHeight : 0
                sourceComponent: ({
                        "System": systemPage,
                        "Display": displayPage,
                        "Network": networkPage,
                        "Sound": soundPage,
                        "Personalization": lookPage,
                        "Apps": appsPage,
                        "Privacy": privacyPage,
                        "Data & Storage": dataPage
                    })[win.section]
            }
        }

        // Where the lists of the selects go.
        Item {
            id: lists
            anchors.fill: parent
            z: 20
        }

        ColorPopup {
            id: picker
            anchors.fill: parent
        }

        // Reset All asks first.
        Loader {
            anchors.fill: parent
            z: 70
            active: win.confirming
            sourceComponent: confirmDialog
        }
    }

    Component {
        id: systemPage

        Column {
            spacing: 24

            Heading {
                text: "System Settings"
            }

            IdleSettings {
                host: lists
                z: 1
            }

            Column {
                width: parent.width

                Subheading {
                    text: "Quick Settings"
                }
                Gap {
                    height: 12
                }

                Column {
                    width: parent.width
                    spacing: 12

                    Line {
                        height: 40
                        text: "Wi-Fi"

                        Switch {
                            name: "Wi-Fi"
                            enabled: win.wifi !== ""
                            checked: win.wifi === "enabled"
                            onToggled: on => win.setWifi(on)
                        }
                    }

                    Line {
                        height: 40
                        text: "Bluetooth"

                        Switch {
                            name: "Bluetooth"
                            enabled: !!win.adapter
                            checked: !!win.adapter?.enabled
                            onToggled: on => win.adapter.enabled = on
                        }
                    }

                    Level {
                        text: "Volume"
                        available: !!win.sink?.audio
                        value: Math.round((win.sink?.audio?.volume ?? 0) * 100)
                        onMoved: value => {
                            win.sink.audio.muted = false;
                            win.sink.audio.volume = value / 100;
                        }
                    }

                    Level {
                        text: "Brightness"
                        available: win.brightness >= 0
                        value: Math.max(0, win.brightness)
                        onMoved: value => {
                            win.brightness = value;
                            Quickshell.execDetached(["brightnessctl", "-q", "set", Math.max(1, value) + "%"]);
                        }
                    }
                }
            }
        }
    }

    Component {
        id: displayPage

        Column {
            spacing: 24

            Heading {
                text: "Display Settings"
            }

            Column {
                width: parent.width

                Subheading {
                    text: "Layout"
                }
                Gap {
                    height: 12
                }

                Column {
                    width: parent.width
                    spacing: 12

                    Line {
                        height: 56
                        text: "Show Labels"
                        note: "Window names on the taskbar"

                        Switch {
                            name: "Show Labels"
                            checked: Prefs.showLabels
                            onToggled: on => Prefs.set("showLabels", on)
                        }
                    }

                    Line {
                        height: 56
                        text: "Compact Mode"
                        note: "Tighter rows and headers in apps"

                        Switch {
                            name: "Compact Mode"
                            checked: Prefs.compactMode
                            onToggled: on => Prefs.set("compactMode", on)
                        }
                    }
                }
            }
        }
    }

    Component {
        id: networkPage

        Column {
            spacing: 20

            Title {
                text: "Network"
                hint: "Networks in range of this computer."
            }

            Line {
                height: 32
                text: "Wi-Fi"

                Switch {
                    name: "Wi-Fi"
                    enabled: win.wifi !== ""
                    checked: win.wifi === "enabled"
                    onToggled: on => win.setWifi(on)
                }
            }

            Note {
                visible: win.wifi !== "enabled" || !win.hasWifi || win.networks.length === 0
                text: win.wifi === "" ? "NetworkManager is not running." : !win.hasWifi ? "No Wi-Fi adapter was found." : win.wifi !== "enabled" ? "Wi-Fi is off." : "No networks in range."
            }

            Column {
                width: parent.width
                spacing: 4
                visible: win.wifi === "enabled" && win.hasWifi

                Repeater {
                    model: win.networks

                    Column {
                        id: network
                        required property var modelData

                        width: parent.width
                        spacing: 4

                        Line {
                            height: 38
                            text: network.modelData.name

                            Action {
                                height: 30
                                pad: 13
                                textSize: 14
                                enabled: !network.modelData.active && win.joining === ""
                                text: network.modelData.active ? "Connected" : win.joining === network.modelData.name ? "Connecting…" : "Connect"
                                onClicked: win.join(network.modelData.name, win.asking === network.modelData.name ? secret.text : "")
                            }
                        }

                        Row {
                            visible: win.asking === network.modelData.name
                            spacing: 8

                            Rectangle {
                                width: 260
                                height: 30
                                radius: 4
                                color: Theme.surfaceAlt
                                border.color: secret.activeFocus ? Theme.focusRing : Theme.border

                                TextInput {
                                    id: secret
                                    anchors.fill: parent
                                    anchors.leftMargin: 8
                                    anchors.rightMargin: 8
                                    verticalAlignment: TextInput.AlignVCenter
                                    activeFocusOnTab: true
                                    echoMode: TextInput.Password
                                    color: Theme.text
                                    font.family: Theme.font
                                    font.pixelSize: 14
                                    clip: true
                                    onVisibleChanged: if (visible) forceActiveFocus()
                                    Component.onCompleted: if (visible) forceActiveFocus()
                                    onAccepted: win.join(network.modelData.name, text)

                                    Label {
                                        anchors.verticalCenter: parent.verticalCenter
                                        visible: !secret.text
                                        text: "Password"
                                        font.pixelSize: 14
                                        color: Theme.textMuted
                                    }
                                }
                            }

                            Label {
                                anchors.verticalCenter: parent.verticalCenter
                                text: win.joinError
                                color: Theme.dangerInk
                                font.pixelSize: 14
                            }
                        }
                    }
                }
            }
        }
    }

    Component {
        id: soundPage

        Column {
            spacing: 20

            Title {
                text: "Sound"
                hint: "This computer's output, and how notifications reach you."
            }

            Column {
                width: parent.width

                Line {
                    height: 32
                    text: "Volume"

                    Note {
                        width: implicitWidth
                        text: Math.round((win.sink?.audio?.volume ?? 0) * 100) + "%"
                    }
                }

                Item {
                    width: parent.width
                    height: 24

                    Range {
                        y: 1
                        width: parent.width
                        name: "Volume"
                        enabled: !!win.sink?.audio
                        value: Math.round((win.sink?.audio?.volume ?? 0) * 100)
                        onMoved: value => {
                            win.sink.audio.muted = false;
                            win.sink.audio.volume = value / 100;
                        }
                    }
                }
            }

            Line {
                height: 36
                text: "Output"

                Select {
                    name: "Output"
                    textSize: 14
                    host: lists
                    width: Math.min(360, implicitWidth)
                    enabled: win.sinks.length > 0
                    options: win.sinks.map(n => n.id)
                    labels: win.sinks.map(n => n.description || n.nickname || n.name)
                    value: win.sink?.id
                    onPicked: id => Pipewire.preferredDefaultAudioSink = win.sinks.find(n => n.id === id)
                }
            }

            Line {
                height: 32
                text: "Notifications"

                Switch {
                    name: "Notifications"
                    checked: Prefs.notifications
                    onToggled: on => Prefs.set("notifications", on)
                }
            }

            Line {
                height: 32
                text: "Do not disturb"

                Switch {
                    name: "Do not disturb"
                    checked: Prefs.doNotDisturb
                    onToggled: on => Prefs.set("doNotDisturb", on)
                }
            }

            Line {
                height: 32
                text: "Demo notifications"

                Switch {
                    name: "Demo notifications"
                    checked: Prefs.demoNotifications
                    onToggled: on => Prefs.set("demoNotifications", on)
                }
            }
        }
    }

    Component {
        id: lookPage

        Column {
            id: looks
            spacing: 24

            Heading {
                text: "Theme Customization"
            }

            Column {
                width: parent.width
                spacing: 16

                Column {
                    width: parent.width
                    spacing: 12

                    Subheading {
                        text: "Light / Dark Mode"
                    }

                    Row {
                        spacing: 12

                        Action {
                            icon: Theme.mode === "light" ? "moon" : "sun"
                            text: Theme.mode === "light" ? "Switch to Dark" : "Switch to Light"
                            onClicked: Theme.toggleLightDark()
                        }

                        Action {
                            id: restore
                            icon: "refresh-cw"
                            text: "Reset Theme"
                            onClicked: {
                                Theme.resetTheme();
                                win.themeNote = "Default theme restored.";
                            }

                            Tooltip {
                                target: restore
                                shown: restore.hovered
                                text: "Reset to the default dark theme"
                            }
                        }

                        Row {
                            anchors.verticalCenter: parent.verticalCenter
                            spacing: 8

                            Rectangle {
                                anchors.verticalCenter: parent.verticalCenter
                                width: 8
                                height: 8
                                radius: 4
                                color: Theme.accent
                            }

                            Label {
                                text: Theme.look.name
                                font.pixelSize: 14
                                color: Theme.textMuted
                            }
                        }

                        Label {
                            anchors.verticalCenter: parent.verticalCenter
                            text: win.themeNote
                            color: Theme.textMuted
                        }
                    }
                }

                Column {
                    width: parent.width
                    spacing: 12

                    Subheading {
                        text: "Theme Presets"
                    }

                    Grid {
                        width: parent.width
                        columns: 2
                        spacing: 8

                        Repeater {
                            model: Theme.order

                            Choice {
                                id: card
                                required property string modelData
                                readonly property var preset: Theme.presets[modelData]

                                width: (looks.width - 8) / 2
                                height: 49
                                kind: "card"
                                chosen: Theme.preset === modelData
                                name: preset.name
                                onClicked: Theme.setPreset(modelData)

                                Rectangle {
                                    id: mini
                                    x: 9
                                    anchors.verticalCenter: parent.verticalCenter
                                    width: 32
                                    height: 24
                                    color: card.preset.colors.background
                                    border.color: card.preset.colors.border

                                    Rectangle {
                                        x: 3
                                        y: 9
                                        width: 16
                                        height: 12
                                        color: card.preset.colors.surface
                                    }

                                    Rectangle {
                                        x: 21
                                        y: 9
                                        width: 8
                                        height: 12
                                        color: Theme.choice.accent || card.preset.colors.accent
                                    }
                                }

                                Column {
                                    x: 49
                                    y: 9
                                    width: parent.width - 58

                                    Label {
                                        width: parent.width
                                        height: 16
                                        verticalAlignment: Text.AlignVCenter
                                        text: card.preset.name
                                        font.weight: Font.Medium
                                    }

                                    Label {
                                        width: parent.width
                                        height: 15
                                        verticalAlignment: Text.AlignVCenter
                                        text: card.preset.radius + "px radius · " + card.preset.shadow + " shadow"
                                        font.pixelSize: 10
                                        color: Theme.textMuted
                                    }
                                }
                            }
                        }
                    }
                }

                Column {
                    width: parent.width

                    Subheading {
                        text: "Accent Color"
                    }
                    Gap {
                        height: 4
                    }
                    Note {
                        font.pixelSize: 12
                        height: 16
                        text: "Kept when you switch themes. Label text adjusts for contrast."
                    }
                    Gap {
                        height: 12
                    }

                    Flow {
                        width: parent.width
                        spacing: 6

                        Repeater {
                            model: Theme.accents

                            Choice {
                                id: swatch
                                required property var modelData
                                readonly property bool picked: (Theme.choice.accent ?? "").toLowerCase() === modelData.value

                                width: 24
                                height: 24
                                kind: "swatch"
                                fill: modelData.value
                                hoverFill: modelData.value
                                border.color: picked ? Theme.text : Theme.controlBorder
                                name: modelData.name
                                onClicked: Theme.setAccent(modelData.value)

                                Icon {
                                    anchors.centerIn: parent
                                    visible: swatch.picked
                                    name: "check"
                                    size: 13
                                    strokeWidth: 3
                                    color: picker.readable(swatch.modelData.value)
                                }

                                Tooltip {
                                    target: swatch
                                    text: swatch.modelData.name
                                    shown: swatch.hovered
                                }
                            }
                        }

                        Choice {
                            id: own
                            width: ownRow.width + 18
                            height: 24
                            chosen: !Theme.choice.accent
                            name: "Theme"
                            onClicked: Theme.setAccent(null)

                            Tooltip {
                                target: own
                                shown: own.hovered
                                text: "Use the theme's own accent"
                            }

                            Row {
                                id: ownRow
                                anchors.centerIn: parent
                                spacing: 6

                                Rectangle {
                                    anchors.verticalCenter: parent.verticalCenter
                                    width: 10
                                    height: 10
                                    color: Theme.presets[Theme.preset].colors.accent
                                    border.color: own.ink
                                }

                                Label {
                                    text: "Theme"
                                    font.pixelSize: 11
                                    color: own.ink
                                }
                            }
                        }

                        Choice {
                            id: custom
                            readonly property bool used: !!Theme.choice.accent && !Theme.accents.some(a => a.value === Theme.choice.accent.toLowerCase())

                            width: customRow.width + 14
                            height: 24
                            kind: "swatch"
                            border.color: used ? Theme.accent : Theme.controlBorder
                            name: "Custom accent color"
                            onClicked: picker.show(input, String(Theme.accent), value => Theme.setAccent(value))

                            Row {
                                id: customRow
                                anchors.centerIn: parent
                                spacing: 6

                                Icon {
                                    anchors.verticalCenter: parent.verticalCenter
                                    name: "pipette"
                                    size: 12
                                }

                                Well {
                                    id: input
                                    anchors.verticalCenter: parent.verticalCenter
                                    width: 20
                                    height: 16
                                    inset: 2
                                    value: Theme.accent
                                }

                                Label {
                                    anchors.verticalCenter: parent.verticalCenter
                                    text: picker.hexOf(Theme.accent)
                                    font.family: Theme.mono
                                    font.pixelSize: 11
                                }
                            }
                        }
                    }
                }

                Column {
                    width: parent.width
                    spacing: 12

                    Subheading {
                        text: "Colors"
                    }

                    Column {
                        width: parent.width
                        spacing: 12

                        Repeater {
                            model: [["accentText", "Accent Text"], ["background", "Background"], ["surface", "Surface"], ["surfaceAlt", "Surface (alt)"], ["text", "Text"], ["textMuted", "Muted Text"], ["border", "Borders"]]

                            Item {
                                id: tint
                                required property var modelData
                                readonly property string value: Theme.look.colors[modelData[0]]

                                width: parent.width
                                height: 48

                                Label {
                                    anchors.verticalCenter: parent.verticalCenter
                                    text: tint.modelData[1]
                                    font.pixelSize: 14
                                }

                                Row {
                                    anchors.right: parent.right
                                    anchors.verticalCenter: parent.verticalCenter
                                    spacing: 8

                                    Rectangle {
                                        id: field
                                        width: 32
                                        height: 32
                                        color: "transparent"
                                        border.color: activeFocus ? Theme.focusRing : Theme.border
                                        activeFocusOnTab: true
                                        Accessible.role: Accessible.Button
                                        Accessible.name: tint.modelData[1]

                                        function choose() {
                                            const token = tint.modelData[0];
                                            picker.show(sample, tint.value, value => Theme.setColor(token, value));
                                        }

                                        Keys.onReturnPressed: choose()
                                        Keys.onSpacePressed: choose()

                                        Well {
                                            id: sample
                                            x: 3
                                            y: 5
                                            width: 26
                                            height: 22
                                            value: tint.value
                                        }

                                        MouseArea {
                                            anchors.fill: parent
                                            cursorShape: Qt.PointingHandCursor
                                            onClicked: field.choose()
                                        }
                                    }

                                    Label {
                                        anchors.verticalCenter: parent.verticalCenter
                                        text: tint.value
                                        font.family: Theme.mono
                                        font.pixelSize: 12
                                        color: Theme.textMuted
                                    }
                                }
                            }
                        }
                    }
                }

                Column {
                    width: parent.width
                    spacing: 12

                    Subheading {
                        text: "Shape & Depth"
                    }

                    Column {
                        width: parent.width
                        spacing: 16

                        Row {
                            spacing: 6

                            Repeater {
                                model: Theme.corners

                                Choice {
                                    id: corner
                                    required property var modelData

                                    width: (looks.width - 12) / 3
                                    height: 27
                                    chosen: Theme.radius.window === modelData.value
                                    name: modelData.name
                                    onClicked: Theme.setRadius(modelData.value)

                                    Label {
                                        anchors.centerIn: parent
                                        text: corner.modelData.name + " " + corner.modelData.value + "px"
                                        font.pixelSize: 11
                                        color: corner.ink
                                    }
                                }
                            }
                        }

                        Measure {
                            text: "Corner radius"
                            to: 24
                            value: Theme.radius.window
                            onMoved: value => Theme.setRadius(value)
                        }

                        Measure {
                            text: "Border width"
                            to: 6
                            value: Theme.borderWidth
                            hint: "A focused window thickens its border only above 1px"
                            onMoved: value => Theme.setShape("borderWidth", value)
                        }

                        Measure {
                            text: "Tile gap"
                            to: 24
                            value: Theme.tileGap
                            onMoved: value => Theme.setShape("tileGap", value)
                        }

                        Measure {
                            text: "Window gap"
                            to: 32
                            value: Theme.windowGap
                            hint: "Space between tiled windows"
                            onMoved: value => Theme.setShape("windowGap", value)
                        }

                        Column {
                            spacing: 8

                            Small {
                                text: "Shadow"
                            }

                            Row {
                                spacing: 8

                                Repeater {
                                    model: Theme.shadowLevels

                                    Level3 {
                                        required property string modelData

                                        value: modelData
                                        chosen: Theme.shadowLevel === modelData
                                        onClicked: Theme.setShape("shadow", modelData)
                                    }
                                }
                            }
                        }
                    }
                }

                Column {
                    width: parent.width

                    Subheading {
                        text: "Motion"
                    }
                    Gap {
                        height: 12
                    }
                    Note {
                        font.pixelSize: 12
                        height: 16
                        text: "Your system’s reduce-motion setting is a floor: if it is on, Full behaves as Reduced."
                    }
                    Gap {
                        height: 12
                    }

                    Column {
                        width: parent.width
                        spacing: 16

                        Column {
                            spacing: 8

                            Small {
                                text: "Level"
                            }

                            Row {
                                spacing: 8

                                Repeater {
                                    model: Theme.motionLevels

                                    Level3 {
                                        required property string modelData

                                        value: modelData
                                        chosen: Theme.motion.chosen === modelData
                                        onClicked: Theme.setMotion({
                                            level: modelData
                                        })
                                    }
                                }
                            }

                            Note {
                                width: implicitWidth
                                height: 16
                                font.pixelSize: 12
                                text: ({
                                        full: "Everything animates, including tile tilt and gloss.",
                                        reduced: "Movement and fades only. No tilt, gloss or flourish.",
                                        none: "Nothing animates. Every change is instant."
                                    })[Theme.motion.chosen]
                            }
                        }

                        Measure {
                            text: "Speed"
                            from: 0.25
                            to: 3
                            step: 0.25
                            value: Theme.motion.speed
                            shown: Theme.motion.speed.toFixed(2) + "×"
                            enabled: Theme.motion.chosen !== "none"
                            hint: "Lower is quicker. 1× is the default pace."
                            onMoved: value => Theme.setMotion({
                                speed: value
                            })
                        }

                        Column {
                            spacing: 8

                            Small {
                                text: "Individual effects"
                            }

                            Repeater {
                                model: Object.keys(Theme.motionEffects)

                                Check {
                                    required property string modelData

                                    text: Theme.motionEffects[modelData]
                                    enabled: Theme.motion.chosen !== "none"
                                    checked: Theme.motion.effects[modelData] !== false
                                    onToggled: on => Theme.setEffect(modelData, on)
                                }
                            }
                        }
                    }
                }

                Column {
                    width: parent.width
                    spacing: 12

                    Subheading {
                        text: "Behaviour"
                    }

                    Check {
                        text: "Focus follows mouse"
                        checked: Prefs.focusFollowsMouse
                        onToggled: on => Prefs.set("focusFollowsMouse", on)
                    }
                }
            }
        }
    }

    Component {
        id: appsPage

        Column {
            id: list
            spacing: 20

            readonly property var apps: Apps.appTiles.filter(t => !Apps.unlisted.includes(t.id))

            function sizesFor(current) {
                return [...new Set(["1x1", "2x1", "2x2", "3x2", current])];
            }

            Title {
                text: "Apps"
                hint: list.apps.length + " apps. Choose how big each one's tile is, or open it."
            }

            Column {
                width: parent.width
                spacing: 4

                Repeater {
                    model: list.apps

                    Item {
                        id: app
                        required property var modelData
                        readonly property string size: Apps.sizeOf(modelData)

                        width: parent.width
                        height: 34

                        Icon {
                            anchors.verticalCenter: parent.verticalCenter
                            visible: app.modelData.glyph !== ""
                            name: app.modelData.glyph
                            size: 16
                        }

                        Image {
                            anchors.verticalCenter: parent.verticalCenter
                            visible: app.modelData.glyph === ""
                            width: 16
                            height: 16
                            sourceSize: Qt.size(32, 32)
                            source: app.modelData.glyph === "" ? Apps.iconPath(app.modelData.entry) : ""
                        }

                        Label {
                            x: 24
                            anchors.verticalCenter: parent.verticalCenter
                            width: choose.x - 32
                            text: app.modelData.name
                            font.pixelSize: Prefs.compactMode ? 14 : 16
                        }

                        Select {
                            id: choose
                            anchors.right: launch.left
                            anchors.rightMargin: 8
                            anchors.verticalCenter: parent.verticalCenter
                            name: app.modelData.name + " tile size"
                            host: lists
                            options: list.sizesFor(app.size)
                            value: app.size
                            onPicked: size => Apps.setSize(app.modelData.id, size)
                        }

                        Action {
                            id: launch
                            anchors.right: parent.right
                            anchors.verticalCenter: parent.verticalCenter
                            height: 26
                            pad: 9
                            textSize: 12
                            text: "Open"
                            name: "Open " + app.modelData.name
                            onClicked: {
                                const open = Apps.windowsOf(app.modelData.id)[0];
                                if (open)
                                    Desktop.show(open);
                                else
                                    Apps.launch(app.modelData);
                            }
                        }
                    }
                }
            }
        }
    }

    Component {
        id: privacyPage

        Column {
            spacing: 20

            Title {
                text: "Privacy"
                hint: "Everything stays on this computer. No camera, microphone or location is requested."
            }

            Line {
                height: 32
                text: "Show message previews in notifications"

                Switch {
                    name: "Show message previews"
                    checked: Prefs.showPreviews
                    onToggled: on => Prefs.set("showPreviews", on)
                }
            }

            Column {
                spacing: 8

                Action {
                    text: "Clear notification history"
                    onClicked: {
                        Notifications.clear();
                        win.cleared = true;
                    }
                }

                Label {
                    visible: win.cleared
                    text: "Notification history cleared."
                    font.pixelSize: 14
                }
            }
        }
    }

    Component {
        id: dataPage

        Column {
            id: storage
            spacing: 24

            Heading {
                text: "Data & Storage"
            }

            Column {
                width: parent.width
                spacing: 16

                Column {
                    spacing: 12

                    Subheading {
                        text: "Settings Management"
                    }

                    Action {
                        accent: true
                        icon: "download"
                        text: "Export Settings"
                        onClicked: win.exportSettings()
                    }

                    Action {
                        icon: "upload"
                        text: "Import Settings"
                        onClicked: chooser.open()
                    }

                    Label {
                        visible: win.status !== ""
                        text: win.status
                        font.pixelSize: 14
                    }
                }

                Part {
                    id: examples
                    property bool asking: false
                    property string said

                    width: parent.width

                    Subheading {
                        text: "Example data"
                    }
                    Gap {
                        height: 4
                    }
                    Note {
                        width: parent.width
                        wrapMode: Text.Wrap
                        text: "Mail, notes, tasks, files and the rest remember what you change. This puts the originals back."
                    }
                    Gap {
                        height: 12
                    }
                    Action {
                        visible: !examples.asking
                        icon: "refresh-cw"
                        text: "Reset Example Data"
                        onClicked: {
                            examples.said = "";
                            examples.asking = true;
                        }
                    }
                    Flow {
                        visible: examples.asking
                        width: parent.width
                        spacing: 8

                        Label {
                            height: 42
                            verticalAlignment: Text.AlignVCenter
                            text: "What you wrote in those apps will be lost."
                            font.pixelSize: 14
                        }

                        Action {
                            danger: true
                            text: "Reset"
                            onClicked: {
                                Example.reset();
                                examples.asking = false;
                                examples.said = "Example data is back to its originals.";
                            }
                        }

                        Action {
                            text: "Keep it"
                            onClicked: examples.asking = false
                        }
                    }
                    Note {
                        visible: text !== ""
                        height: visible ? 28 : 0
                        color: Theme.text
                        text: examples.said
                    }
                }

                Part {
                    width: parent.width

                    Subheading {
                        text: "Saved session"
                    }
                    Gap {
                        height: 4
                    }
                    Note {
                        height: 20
                        text: "Open windows and their layout come back after a restart."
                    }
                    Gap {
                        height: 12
                    }
                    Action {
                        visible: !win.forgetting
                        icon: "rotate-ccw"
                        text: "Clear Saved Session"
                        onClicked: win.forgetting = true
                    }
                    Flow {
                        visible: win.forgetting
                        width: parent.width
                        spacing: 8

                        Label {
                            height: 42
                            verticalAlignment: Text.AlignVCenter
                            text: "Every window will close and the desktop will reload."
                            font.pixelSize: 14
                        }

                        Action {
                            danger: true
                            text: "Forget windows and reload"
                            onClicked: Session.clear()
                        }

                        Action {
                            text: "Keep them"
                            onClicked: win.forgetting = false
                        }
                    }
                }

                Part {
                    width: parent.width

                    Subheading {
                        text: "Danger Zone"
                        color: Theme.dangerInk
                    }
                    Gap {
                        height: 12
                    }
                    Note {
                        height: 20
                        text: "Reset all settings to their default values. This action cannot be undone."
                    }
                    Gap {
                        height: 12
                    }
                    Action {
                        danger: true
                        icon: "trash-2"
                        text: "Reset All Settings"
                        onClicked: {
                            win.askedByPointer = byPointer;
                            win.confirming = true;
                        }
                    }
                    Gap {
                        height: 12
                    }

                    Rectangle {
                        width: parent.width
                        height: 46
                        color: Theme.accentSoft
                        border.color: Theme.accent
                        radius: Theme.radius.control

                        Row {
                            x: 13
                            anchors.verticalCenter: parent.verticalCenter
                            spacing: 4

                            Icon {
                                anchors.verticalCenter: parent.verticalCenter
                                name: "triangle-alert"
                                color: Theme.accent
                            }

                            Item {
                                width: 0
                                height: 1
                            }

                            Label {
                                anchors.verticalCenter: parent.verticalCenter
                                text: "Keyboard shortcut:"
                                font.pixelSize: 14
                                font.weight: Font.Bold
                            }

                            Label {
                                anchors.verticalCenter: parent.verticalCenter
                                text: "Press"
                                font.pixelSize: 14
                            }

                            Rectangle {
                                anchors.verticalCenter: parent.verticalCenter
                                width: keys.implicitWidth + 16
                                height: 22
                                radius: 4
                                color: Theme.surface
                                border.color: Theme.border

                                Label {
                                    id: keys
                                    anchors.centerIn: parent
                                    text: "Super+Alt+R"
                                    font.family: Theme.mono
                                }
                            }

                            Label {
                                anchors.verticalCenter: parent.verticalCenter
                                text: "for emergency reset"
                                font.pixelSize: 14
                            }
                        }
                    }
                }

                Part {
                    width: parent.width

                    Subheading {
                        text: "Current Settings"
                    }
                    Gap {
                        height: 12
                    }

                    Rectangle {
                        width: parent.width
                        height: Math.min(256, dump.implicitHeight + 32)
                        radius: 4
                        color: Theme.surfaceAlt

                        Flickable {
                            anchors.fill: parent
                            anchors.margins: 16
                            contentWidth: width
                            contentHeight: dump.implicitHeight
                            boundsBehavior: Flickable.StopAtBounds
                            clip: true

                            Label {
                                id: dump
                                text: JSON.stringify(win.everything(), null, 2)
                                font.family: Theme.mono
                                lineHeight: 16
                                lineHeightMode: Text.FixedHeight
                                elide: Text.ElideNone
                            }
                        }
                    }
                }
            }
        }
    }

    Component {
        id: confirmDialog

        Rectangle {
            color: Theme.overlay
            focus: true

            Keys.onEscapePressed: win.confirming = false
            Component.onCompleted: {
                cancel.quietFocus = win.askedByPointer;
                cancel.forceActiveFocus();
            }

            MouseArea {
                anchors.fill: parent
                acceptedButtons: Qt.AllButtons
                onWheel: {}
            }

            Shadow {
                target: card
            }

            Rectangle {
                id: card
                anchors.centerIn: parent
                width: Math.min(448, parent.width - 32)
                height: words.height + 50
                color: Theme.elevated
                border.color: Theme.border
                radius: Theme.radius.panel

                Column {
                    id: words
                    x: 25
                    y: 25
                    width: parent.width - 50
                    spacing: 16

                    Item {
                        width: parent.width
                        height: detail.height

                        Icon {
                            name: "triangle-alert"
                            size: 24
                            color: Theme.danger
                        }

                        Column {
                            id: detail
                            x: 36
                            width: parent.width - 36

                            Label {
                                height: 28
                                text: "Reset All Settings?"
                                font.pixelSize: 18
                                font.weight: Font.DemiBold
                                verticalAlignment: Text.AlignVCenter
                            }
                            Gap {
                                height: 8
                            }

                            Note {
                                text: "This will reset all settings to their default values, including:"
                                wrapMode: Text.WordWrap
                            }
                            Gap {
                                height: 8
                            }
                            Repeater {
                                model: ["Theme and appearance", "Layout preferences", "System settings", "Notification preferences", "App configurations"]

                                Item {
                                    id: bullet
                                    required property string modelData

                                    width: parent.width
                                    height: 20

                                    Rectangle {
                                        x: 1
                                        y: 8
                                        width: 4
                                        height: 4
                                        radius: 2
                                        color: Theme.textMuted
                                    }

                                    Note {
                                        x: 19
                                        height: 20
                                        width: implicitWidth
                                        text: bullet.modelData
                                    }
                                }
                            }
                            Gap {
                                height: 12
                            }
                            Label {
                                height: 20
                                text: "This action cannot be undone."
                                font.pixelSize: 14
                                font.weight: Font.Medium
                                color: Theme.dangerInk
                            }
                        }
                    }

                    Row {
                        anchors.right: parent.right
                        spacing: 12

                        Action {
                            id: cancel
                            text: "Cancel"
                            KeyNavigation.tab: agree
                            KeyNavigation.backtab: agree
                            onClicked: win.confirming = false
                        }

                        Action {
                            id: agree
                            danger: true
                            text: "Reset All Settings"
                            KeyNavigation.tab: cancel
                            KeyNavigation.backtab: cancel
                            onClicked: {
                                win.confirming = false;
                                Prefs.reset();
                                win.status = "All settings have been reset to defaults.";
                            }
                        }
                    }
                }
            }
        }
    }

    component Heading: Label {
        height: 28
        topPadding: 2
        verticalAlignment: Text.AlignVCenter
        font.pixelSize: 20
        font.weight: Font.DemiBold
    }

    component Subheading: Label {
        height: 28
        topPadding: 2
        verticalAlignment: Text.AlignVCenter
        font.pixelSize: 18
        font.weight: Font.Medium
    }

    component Small: Label {
        height: 20
        verticalAlignment: Text.AlignVCenter
        font.pixelSize: 14
        font.weight: Font.Medium
    }

    component Note: Label {
        width: parent ? parent.width : implicitWidth
        verticalAlignment: Text.AlignVCenter
        font.pixelSize: 14
        color: Theme.textMuted
    }

    component Gap: Item {
        width: 1
    }

    // A page's name with what it is about under it.
    component Title: Column {
        property string text
        property string hint

        width: parent ? parent.width : 0
        spacing: 4

        Heading {
            text: parent.text
        }

        Note {
            height: 16
            font.pixelSize: 12
            text: parent.hint
        }
    }

    // A section under a line.
    component Part: Column {
        Rectangle {
            width: parent.width
            height: 1
            color: Theme.border
        }

        Gap {
            height: 16
        }
    }

    // A name, with its control at the far end.
    component Line: Item {
        property string text
        property string note
        default property alias control: slot.data

        width: parent ? parent.width : 0

        Column {
            anchors.verticalCenter: parent.verticalCenter
            width: parent.width - slot.width - 12

            Label {
                width: parent.width
                height: 24
                verticalAlignment: Text.AlignVCenter
                text: parent.parent.text
                font.pixelSize: Prefs.compactMode ? 14 : 16
            }

            Label {
                visible: text !== ""
                width: parent.width
                height: 16
                verticalAlignment: Text.AlignVCenter
                text: parent.parent.note
                color: Theme.textMuted
            }
        }

        Item {
            id: slot
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            width: childrenRect.width
            height: childrenRect.height
        }
    }

    // Volume and brightness: name and figure over a slider.
    component Level: Item {
        id: level
        property string text
        property bool available: true
        property int value

        signal moved(int value)

        width: parent ? parent.width : 0
        height: 72

        Label {
            y: 8
            height: 24
            verticalAlignment: Text.AlignVCenter
            text: level.text
            font.pixelSize: 16
        }

        Label {
            y: 8
            height: 20
            anchors.right: parent.right
            verticalAlignment: Text.AlignVCenter
            text: level.available ? level.value + "%" : "Not available"
            font.pixelSize: 14
            color: Theme.textMuted
        }

        Range {
            y: 41
            width: parent.width
            name: level.text
            enabled: level.available
            value: level.value
            onMoved: next => level.moved(Math.round(next))
        }
    }

    // A labelled slider for a number of the theme.
    component Measure: Column {
        id: measure
        property string text
        property string hint
        property real from: 0
        property real to: 100
        property real step: 1
        property real value
        property string shown: value + "px"

        signal moved(real value)

        width: parent ? parent.width : 0

        Item {
            width: parent.width
            height: 20

            Small {
                text: measure.text
            }

            Label {
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                text: measure.shown
                color: Theme.textMuted
            }
        }

        Gap {
            height: 4
        }

        Item {
            width: parent.width
            height: 24

            Range {
                y: 1
                width: parent.width
                name: measure.text
                from: measure.from
                to: measure.to
                step: measure.step
                value: measure.value
                onMoved: next => measure.moved(next)
            }
        }

        Note {
            visible: measure.hint !== ""
            height: 20
            topPadding: 4
            font.pixelSize: 12
            text: measure.hint
        }
    }

    // The prototype's labelled button, plain, in the accent or in red.
    component Action: Choice {
        id: action
        property string icon
        property string text
        property bool accent
        property bool danger
        property int pad: 17
        property int textSize: 16

        width: row.width + 2 * pad
        height: 42
        chosen: accent
        fill: danger ? Theme.danger : Theme.controlBg
        hoverFill: danger ? Qt.darker(Theme.danger, 1.08) : Theme.controlHover
        border.color: danger ? Theme.danger : accent ? Theme.accent : Theme.controlBorder
        name: text

        Row {
            id: row
            anchors.centerIn: parent
            spacing: 8

            Icon {
                anchors.verticalCenter: parent.verticalCenter
                visible: action.icon !== ""
                name: action.icon
                size: 18
                color: action.danger ? Theme.dangerText : action.ink
            }

            Label {
                anchors.verticalCenter: parent.verticalCenter
                text: action.text
                font.pixelSize: action.textSize
                color: action.danger ? Theme.dangerText : action.ink
            }
        }
    }

    // One of a short row of choices: shadow strength and motion level.
    component Level3: Choice {
        id: three
        property string value

        width: word.implicitWidth + 26
        height: 34
        radius: 4
        fill: "transparent"
        border.color: chosen ? Theme.accent : Theme.border
        name: value

        Label {
            id: word
            anchors.centerIn: parent
            text: three.value.charAt(0).toUpperCase() + three.value.slice(1)
            font.pixelSize: 14
            color: three.ink
        }
    }

    // A colour as the browser's colour field shows it.
    component Well: Rectangle {
        property color value
        property int inset: 1

        color: value
        border.color: "#777777"
    }
}
