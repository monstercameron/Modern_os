import QtQuick
import qs.services
import qs.components

// A tile's part in its app's windows: the mark that says there are some, and
// on hover a small bar of window controls.
Item {
    id: root

    required property var tile
    required property var live
    property var windows: []
    property bool hovered: false
    property bool hidden: false

    signal open
    signal openFloating
    signal act(string op, string address)

    property string picked: ""
    readonly property int count: windows.length
    readonly property bool several: count > 1
    // The one a control acts on: the picked one, else the one last used.
    readonly property var target: {
        const chosen = windows.find(w => w.address === picked);
        if (chosen)
            return chosen;
        const rank = w => (Desktop.home(w) === Desktop.workspace ? 2 : 0) + (Desktop.isHidden(w) ? 0 : 1);
        return [...windows].sort((a, b) => rank(b) - rank(a) || a.focusHistoryID - b.focusHistoryID)[0] ?? null;
    }
    readonly property int number: target ? windows.indexOf(target) + 1 : 0
    readonly property int room: several ? live.buttonsBesidePicker : live.buttons
    readonly property bool shown: !hidden && room > 0 && hovered
    readonly property string place: target ? live.place : "top"
    property bool overControl: false

    onShownChanged: {
        if (!shown) {
            picked = "";
            overControl = false;
        }
    }

    function mode(window) {
        if (Desktop.isHidden(window))
            return "minimized";
        if (window.fullscreen)
            return "maximized";
        return window.floating ? "floating" : "tiled";
    }

    readonly property var buttons: {
        if (!target)
            return [
                {
                    rank: 0,
                    icon: "arrow-up-right",
                    tip: "Open",
                    op: "open"
                },
                {
                    rank: 1,
                    icon: "move",
                    tip: "Open floating",
                    op: "openFloating"
                }
            ];
        const suffix = several ? " window " + number : "";
        const max = !!target.fullscreen;
        const hiddenNow = Desktop.isHidden(target);
        return [
            {
                rank: 1,
                icon: "app-window",
                tip: "Focus" + suffix,
                op: "focus"
            },
            target.floating && !max ? {
                rank: 3,
                icon: "layout-grid",
                tip: "Tile" + suffix,
                op: "tile"
            } : {
                rank: 3,
                icon: "move",
                tip: "Float" + suffix,
                op: "float"
            },
            hiddenNow ? {
                rank: 2,
                icon: "chevron-up",
                tip: "Restore" + suffix,
                op: "restore"
            } : {
                rank: 2,
                icon: "chevron-down",
                tip: "Minimize" + suffix,
                op: "minimize"
            },
            max ? {
                rank: 4,
                icon: "minimize-2",
                tip: "Restore size of" + suffix,
                op: "unmaximize"
            } : {
                rank: 4,
                icon: "maximize-2",
                tip: "Maximize" + suffix,
                op: "maximize"
            },
            {
                rank: 0,
                icon: "x",
                tip: "Close" + suffix,
                op: "close",
                danger: true
            }
        ];
    }
    readonly property var kept: {
        const best = [...buttons].sort((a, b) => a.rank - b.rank).slice(0, room);
        return buttons.filter(b => best.includes(b));
    }

    component Panel: Rectangle {
        color: Theme.elevated
        border.color: Theme.chromeBorder
    }

    // The mark: windows are open.
    Panel {
        readonly property bool small: root.live.padding < 12
        readonly property bool allHidden: root.count > 0 && root.windows.every(w => Desktop.isHidden(w))

        visible: root.count > 0 && !root.shown
        x: small ? 0 : 1
        y: small ? 0 : 1
        width: Math.max(small ? 10 : 14, markRow.width + (small ? 2 : 4))
        height: small ? 10 : 14
        border.color: allHidden ? "transparent" : Theme.chromeBorder

        // Dashed when every window is put away.
        Repeater {
            model: parent.allHidden ? Math.floor((parent.width + parent.height) / 3) : 0

            Rectangle {
                required property int index

                readonly property real along: index * 6
                readonly property real w: parent.width
                readonly property real h: parent.height

                x: along < w ? along : along < w + h ? w - 1 : along < 2 * w + h ? 2 * w + h - along : 0
                y: along < w ? 0 : along < w + h ? along - w : along < 2 * w + h ? h - 1 : 2 * (w + h) - along
                width: along < w || (along >= w + h && along < 2 * w + h) ? 3 : 1
                height: width === 1 ? 3 : 1
                color: Theme.textMuted
            }
        }

        Row {
            id: markRow
            anchors.centerIn: parent
            spacing: 2

            Icon {
                anchors.verticalCenter: parent.verticalCenter
                visible: !parent.parent.small
                name: "app-window"
                size: 9
                color: parent.parent.allHidden ? Theme.textMuted : Theme.text
            }

            Label {
                visible: root.several
                text: root.count
                color: parent.parent.allHidden ? Theme.textMuted : Theme.text
                font.pixelSize: parent.parent.small ? 8 : 9
                font.weight: Font.Bold
            }
        }
    }

    Panel {
        id: bar

        visible: root.shown
        width: row.width + 6
        height: 26
        x: root.place === "top" ? root.width - 18 - width : root.place === "middle" ? (root.width - width) / 2 : 2
        y: root.place === "top" ? 2 : root.place === "middle" ? (root.height - height) / 2 : root.height - 4 - height
        radius: Theme.radius.window

        // Presses between the buttons stay off the tile.
        MouseArea {
            anchors.fill: parent
        }

        Row {
            id: row
            x: 3
            y: 3
            spacing: 2

            Rectangle {
                id: picker
                visible: root.several
                width: 28
                height: 20
                color: pick.containsMouse ? Theme.controlHover : "transparent"
                radius: Theme.radius.control

                Label {
                    anchors.centerIn: parent
                    text: root.number + "/" + root.count
                    color: pick.containsMouse ? Theme.text : Theme.textMuted
                    font.pixelSize: 10
                    font.weight: Font.DemiBold
                }

                MouseArea {
                    id: pick
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onContainsMouseChanged: root.overControl = containsMouse
                    onClicked: root.picked = root.windows[root.number % root.count].address
                    PressFeedback {}
                }

                Tooltip {
                    target: picker
                    shown: pick.containsMouse
                    text: root.target ? "Window " + root.number + " of " + root.count + ": Desktop "
                        + Desktop.home(root.target) + ", " + root.mode(root.target) : ""
                }
            }

            Repeater {
                model: root.kept

                Rectangle {
                    id: button
                    required property var modelData

                    readonly property bool danger: !!modelData.danger

                    width: 20
                    height: 20
                    color: !over.containsMouse ? "transparent"
                        : danger ? Theme.alpha(Theme.danger, over.pressed ? 0.28 : 0.18)
                        : over.pressed ? Theme.controlActive : Theme.controlHover
                    radius: Theme.radius.control

                    Icon {
                        anchors.centerIn: parent
                        name: button.modelData.icon
                        size: 12
                        strokeWidth: 3
                        color: !over.containsMouse ? Theme.textMuted : button.danger ? Theme.danger : Theme.text
                    }

                    MouseArea {
                        id: over
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onContainsMouseChanged: root.overControl = containsMouse
                        onClicked: {
                            const op = button.modelData.op;
                            // Acting pins the window, or hiding it would move the
                            // controls to another.
                            if (root.target)
                                root.picked = root.target.address;
                            if (op === "open")
                                root.open();
                            else if (op === "openFloating")
                                root.openFloating();
                            else
                                root.act(op, root.target.address);
                        }
                        PressFeedback {}
                    }

                    Tooltip {
                        target: button
                        shown: over.containsMouse
                        text: button.modelData.tip
                    }
                }
            }
        }
    }

    Panel {
        visible: root.shown && root.several && root.live.caption
        width: Math.min(captionLabel.implicitWidth + 14, parent.width - 22)
        height: 18
        x: root.place === "top" ? root.width - 18 - width : (root.width - width) / 2
        y: root.place === "top" ? 30 : root.height / 2 - 31 - height
        radius: Theme.radius.control

        Label {
            id: captionLabel
            anchors.fill: parent
            anchors.leftMargin: 7
            anchors.rightMargin: 7
            verticalAlignment: Text.AlignVCenter
            text: root.target ? "Window " + root.number + " · Desktop " + Desktop.home(root.target) + ", " + root.mode(root.target) : ""
            font.pixelSize: 10
        }
    }
}
