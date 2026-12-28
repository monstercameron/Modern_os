import QtQuick
import Quickshell.Io
import qs.services
import qs.components

// The prototype's key sheet (features/shortcuts/ShortcutHelper.jsx): held Super
// shows it to read, Super+/ keeps it up. The keys are Hyprland's live binds, so
// the list cannot drift from what the desktop does; their descriptions read
// "Section|What it does", in the prototype's own words.
Sheet {
    id: root

    property var sections: []

    // Keys that work inside a particular surface rather than everywhere.
    readonly property var inPlace: ({
            title: "In place",
            rows: [["Tab", "Move between controls; inside a window it stays there"], ["Menu or Shift+F10", "Open the context menu of what has focus"], ["Arrows", "Move around the start screen, menus and the taskbar"], ["Ctrl+click or Ctrl+Enter", "Open from the start screen and keep it up"], ["Hold a tile, or Shift+Enter", "Place it in the layout from the start screen"], ["Esc", "Close the topmost thing"]].map(row => ({
                        keys: [row[0]],
                        text: row[1]
                    }))
        })

    // The order the prototype's sheet lists them in.
    readonly property var order: ["Switch to workspace", "Move window to workspace", "Save this workspace", "Focus the window right", "Focus the window left", "Focus the window down", "Focus the window up", "Open the focused snapshot", "Up a layer", "Close focused window", "Hide focused window", "Unhide the last", "Pick a hidden", "Toggle maximize", "Toggle tiling", "Center the floating", "Bring floating", "Focus view: one", "Toggle split", "Rotate the", "Equalize", "Next window split", "Stack with", "Next window in the stack", "Previous window in the stack", "Move the window left", "Move the window right", "Move the window up", "Move the window down", "Focus next window", "Focus previous window", "Resize mode", "Reset all settings", "Focus view: add", "Go to the taskbar", "The same, backwards", "Show keyboard", "Open the focused app", "Open the desktop agent", "Toggle the start screen", "Open Task Manager"]
    readonly property var keyNames: ({
            slash: "/",
            backslash: "\\",
            period: ".",
            comma: ",",
            grave: "`",
            Space: "Space",
            Escape: "Esc",
            left: "←",
            right: "→",
            up: "↑",
            down: "↓",
            "switch:on:Lid Switch": "Lid closed",
            XF86PowerOff: "Power button",
            Print: "Print"
        })

    function modifiers(mask) {
        return [[64, "Super"], [4, "Ctrl"], [8, "Alt"], [1, "Shift"]].filter(m => mask & m[0]).map(m => m[1]);
    }

    function place(text) {
        const at = order.findIndex(start => text.startsWith(start));
        return at < 0 ? order.length : at;
    }

    // Binds that differ only by a digit share one row; resize mode has its own
    // bar on screen.
    function group(binds) {
        const rows = new Map();
        for (const bind of binds) {
            const [section, text] = bind.description.split("|");
            if (!text || section === "Resize")
                continue;
            const digit = /^[1-9]$/.test(bind.key);
            const what = digit ? text.replace(/ \d$/, " 1–9") : text;
            const key = digit ? "1–9" : keyNames[bind.key] ?? bind.key.toUpperCase();
            const keys = modifiers(bind.modmask).concat(key);
            // An action with several chords shows its shortest.
            const had = rows.get(what);
            if (!had || keys.length < had.keys.length)
                rows.set(what, {
                    keys: keys,
                    text: what
                });
        }
        const all = [...rows.values()].sort((a, b) => place(a.text) - place(b.text));
        const workspaces = all.filter(row => /workspace/i.test(row.text));
        const windows = all.filter(row => !workspaces.includes(row) && /window|maximize|tiling|snap|unhide|resize/i.test(row.text));
        const desktop = all.filter(row => !workspaces.includes(row) && !windows.includes(row));
        return [["Workspaces", workspaces], ["Windows", windows], ["Desktop", desktop]].filter(s => s[1].length).map(s => ({
                    title: s[0],
                    rows: s[1]
                }));
    }

    open: Ui.keysOpen || Ui.keysHeld
    passive: !Ui.keysOpen
    title: "Keyboard"
    hint: passive ? "Holding Super · release to dismiss" : "Esc to close"
    footer: "In resize mode the arrows size the window and Alt+arrows move it. The desktop agent is an app you can tile like any other."
    contentHeight: flow.implicitHeight + 32
    onDismissed: Ui.keysOpen = false
    onOpenChanged: {
        if (open) {
            query.running = true;
            view.contentY = 0;
        }
    }
    onKeyed: event => {
        const step = {
            [Qt.Key_Down]: 60,
            [Qt.Key_Up]: -60,
            [Qt.Key_PageDown]: view.height * 0.8,
            [Qt.Key_PageUp]: -view.height * 0.8
        }[event.key];
        if (step) {
            view.contentY = Math.max(0, Math.min(view.contentHeight - view.height, view.contentY + step));
            event.accepted = true;
        }
    }

    Process {
        id: query
        command: ["hyprctl", "-j", "binds"]
        stdout: StdioCollector {
            onStreamFinished: root.sections = root.group(JSON.parse(text))
        }
    }

    Flickable {
        id: view
        anchors.fill: parent
        contentHeight: flow.implicitHeight + 32
        boundsBehavior: Flickable.StopAtBounds

        // As many columns of at least 260 as fit, filled along the rows.
        Grid {
            id: flow
            x: 16
            y: 16
            columnSpacing: 32
            rowSpacing: 16
            columns: Math.max(1, Math.floor((view.width - 32 + 32) / (260 + 32)))

            readonly property real columnWidth: (view.width - 32 - (columns - 1) * 32) / columns

            Repeater {
                model: root.sections.concat([root.inPlace])

                Column {
                    id: section
                    required property var modelData

                    width: flow.columnWidth
                    spacing: 6

                    Label {
                        text: section.modelData.title.toUpperCase()
                        color: Theme.textMuted
                        font.pixelSize: 10
                        font.weight: Font.DemiBold
                        font.letterSpacing: 0.5
                        lineHeightMode: Text.FixedHeight
                        lineHeight: 15
                        bottomPadding: 2
                    }

                    Repeater {
                        model: section.modelData.rows

                        Item {
                            id: line
                            required property var modelData

                            width: section.width
                            height: Math.max(caps.implicitHeight, what.implicitHeight + what.y)

                            Row {
                                id: caps
                                spacing: 4

                                Repeater {
                                    model: line.modelData.keys

                                    Row {
                                        id: chord
                                        required property var modelData
                                        required property int index

                                        spacing: 4

                                        Label {
                                            visible: chord.index > 0
                                            anchors.verticalCenter: parent.verticalCenter
                                            text: "+"
                                            color: Theme.textMuted
                                            font.pixelSize: 9
                                        }

                                        KeyCap {
                                            implicitHeight: 21
                                            text: chord.modelData
                                        }
                                    }
                                }
                            }

                            Label {
                                id: what
                                x: caps.width + 12
                                y: 2
                                width: parent.width - x
                                text: line.modelData.text
                                color: Theme.textMuted
                                wrapMode: Text.Wrap
                                elide: Text.ElideNone
                                lineHeightMode: Text.FixedHeight
                                lineHeight: 15
                            }
                        }
                    }
                }
            }
        }
    }
}
