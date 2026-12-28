pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Wayland
import Quickshell.Hyprland
import qs.services
import qs.apps
import qs.apps.faces

// The desktop inside a snapshot, drawn small: a live picture of each window
// where it stands, with its name. As in the prototype, a snapshot inside it is
// blocks of colour, and a window drawn under 0.6 of its size shows its app's
// summary face where it has one.
Rectangle {
    id: root

    required property int roomId
    property bool named: true
    // Standing in for a desktop itself: its snapshot tiles look like tiles,
    // not the blocks of colour a picture inside a picture is.
    property bool literal: false
    // Off while nothing can be seen of the picture.
    property bool pulsing: true
    readonly property var windows: Rooms.inside(roomId)
    readonly property var screenArea: Desktop.focusedMonitor ? Layouts.area() : null
    readonly property real kx: screenArea ? width / screenArea.w : 0
    readonly property real ky: screenArea ? height / screenArea.h : 0
    readonly property int strip: 25 // the plugin's STRIP_HEIGHT

    // A window's place on a picture `w` by `h`: its frame, title bar and
    // console strip included.
    function place(window, w, h) {
        const area = screenArea;
        if (!window || !area)
            return Qt.rect(0, 0, 0, 0);
        const seat = FocusView.rings[window.address];
        if (seat)
            return Qt.rect((seat.x - area.x) * w / area.w, (seat.y - area.y) * h / area.h, seat.width * w / area.w, seat.height * h / area.h);
        const bar = barOf(window);
        return Qt.rect((window.at[0] - area.x) * w / area.w, (window.at[1] - bar - area.y) * h / area.h, window.size[0] * w / area.w, (window.size[1] + bar + stripOf(window)) * h / area.h);
    }

    function barOf(window) {
        return !window || FocusView.rings[window.address] || Layouts.ownHeader.test(window.class) ? 0 : Theme.size.bar;
    }

    function stripOf(window) {
        return window && !FocusView.rings[window.address] && !Rooms.tileAt(window.address) ? strip : 0;
    }

    // Of a stack, the one last used is in front.
    function shown(list) {
        return list.filter(w => !(w.grouped?.length > 1) || list.every(o => !w.grouped.includes(o.address) || o.focusHistoryID >= w.focusHistoryID)).map(w => w.address);
    }

    CapturePulse {
        on: root.visible && root.pulsing && root.windows.length > 0
    }

    color: Theme.background
    clip: true

    // Every window has a picture to show.
    function drawn() {
        for (let i = 0; i < panes.count; i++)
            if (!panes.itemAt(i)?.drawn)
                return false;
        return panes.count === shown(windows).length;
    }

    Repeater {
        id: panes
        model: ScriptModel {
            values: root.shown(root.windows)
        }

        Rectangle {
            id: pane
            required property string modelData

            readonly property var window: Desktop.windows.find(w => w.address === modelData) ?? null
            readonly property var look: window ? Apps.lookOfWindow(window) : null
            // The snapshot this window is the tile of, when it is one.
            readonly property var nested: window && !root.literal ? Rooms.tileAt(modelData) : null
            readonly property var toplevel: Hyprland.toplevels.values.find(t => "0x" + t.address === pane.modelData) ?? null
            readonly property int bar: root.barOf(window)
            readonly property rect at: root.place(window, root.width, root.height)
            readonly property var own: window ? AppStore.appOf(window) : null
            // A small window of a focus view in here: shown whole in its slot.
            readonly property bool small: !!FocusView.rings[modelData]
            readonly property bool drawn: !!nested || view.hasContent

            x: at.x
            y: at.y
            width: at.width
            height: at.height
            z: window?.rawFloating ? 1 : 0
            clip: true
            color: nested ? Theme.background : Theme.surface

            // The title bar is the compositor's, outside the picture it gives.
            Rectangle {
                visible: pane.bar > 0 && !pane.nested
                width: parent.width
                height: pane.bar * root.ky
                color: Theme.surfaceAlt
            }

            // Standing in for the desktop, it has the title bar's line and name.
            Item {
                visible: root.literal && pane.bar > 0 && !pane.nested
                width: pane.window?.size[0] ?? 0
                height: pane.bar
                transform: Scale {
                    xScale: root.kx
                    yScale: root.ky
                }

                Rectangle {
                    y: parent.height - 1
                    width: parent.width
                    height: 1
                    color: Theme.border
                }

                Label {
                    x: 12
                    y: 21.5 - height / 2
                    width: Math.max(0, parent.width / 2 - 76)
                    visible: width >= 44
                    text: pane.window?.title ?? ""
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                }
            }

            ScreencopyView {
                id: view
                visible: !pane.nested
                y: pane.bar * root.ky
                width: parent.width
                height: pane.small ? pane.height : (pane.window?.size[1] ?? 0) * root.ky
                captureSource: pane.nested ? null : pane.toplevel?.wayland ?? null
                live: !Pace.software
            }

            // Without a GPU, a picture a few times a second.
            Timer {
                interval: 400
                repeat: true
                running: Pace.software && root.visible && root.pulsing && !pane.nested && view.hasContent
                onTriggered: view.captureFrame()
            }

            Timer {
                interval: 500
                repeat: true
                running: root.visible && !pane.nested && !view.hasContent && !!pane.toplevel
                onTriggered: {
                    view.captureSource = null;
                    view.captureSource = Qt.binding(() => pane.toplevel?.wayland ?? null);
                }
            }

            // The console's resting strip is the compositor's too.
            Rectangle {
                visible: !pane.nested && !!pane.window && !pane.small
                y: view.y + view.height
                width: pane.window?.size[0] ?? 0
                height: root.strip
                color: Theme.surfaceAlt
                transform: Scale {
                    xScale: root.kx
                    yScale: root.ky
                }

                Rectangle {
                    width: parent.width
                    height: 1
                    color: Theme.border
                }

                Icon {
                    x: 12
                    y: 7.5
                    name: "terminal"
                    size: 11
                    color: Theme.textMuted
                }

                Row {
                    x: 29
                    y: 6
                    spacing: 3

                    Label {
                        text: "Press"
                        font.pixelSize: 10
                        color: Theme.textMuted
                    }

                    Label {
                        text: "Super+`"
                        font.family: Theme.mono
                        font.pixelSize: 10
                        font.weight: Font.DemiBold
                        color: Theme.textMuted
                    }

                    Label {
                        text: "to ask " + ({ "Email": "Mail", "Podcast": "Podcasts" }[pane.look?.name] ?? pane.look?.name ?? "") + " something"
                        font.pixelSize: 10
                        color: Theme.textMuted
                    }
                }
            }

            Loader {
                anchors.fill: parent
                active: !root.literal && !pane.nested && !!pane.own && root.kx < 0.6 && !!AppStore.widgets[pane.window.title]
                // A Loader sizes what it loads, so the face sits one level in.
                sourceComponent: Item {
                    SummaryFace {
                        anchors.fill: parent
                        visible: usable
                        footRoom: 22
                        appId: pane.own?.id ?? ""
                        entry: AppStore.widgets[pane.window?.title] ?? null
                    }
                }
            }

            Loader {
                anchors.fill: parent
                active: !!pane.nested
                sourceComponent: Item {
                    id: blocks
                    Repeater {
                        model: ScriptModel {
                            values: root.shown(Rooms.inside(pane.nested.roomId))
                        }

                        Rectangle {
                            id: block
                            required property string modelData
                            readonly property var window: Desktop.windows.find(w => w.address === modelData) ?? null
                            readonly property var look: window ? Apps.lookOfWindow(window) : null
                            readonly property rect at: root.place(window, blocks.width, blocks.height)

                            x: at.x
                            y: at.y
                            width: at.width
                            height: at.height
                            z: window?.rawFloating ? 1 : 0
                            clip: true
                            color: Theme.tileColor(look?.color ?? "emerald")

                            // Over the fill, as CSS draws a translucent border.
                            Rectangle {
                                anchors.fill: parent
                                color: "transparent"
                                border.color: Qt.rgba(1, 1, 1, 0.4)
                            }

                            Icon {
                                anchors.centerIn: parent
                                name: Rooms.tileAt(block.modelData) ? "layers" : block.look?.glyph || "app-window"
                                size: 10
                                color: "#ffffff"
                            }
                        }
                    }
                }
            }

            Rectangle {
                anchors.fill: parent
                visible: !pane.nested
                color: "transparent"
                border.color: Theme.border
            }

            // Its name, over the bottom corner.
            Rectangle {
                visible: root.named && root.width > 220 && (pane.nested || pane.height >= 44)
                anchors.bottom: parent.bottom
                width: Math.min(parent.width, chip.implicitWidth + 12)
                height: 18
                color: Theme.elevated

                Row {
                    id: chip
                    x: 6
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 4

                    Icon {
                        anchors.verticalCenter: parent.verticalCenter
                        name: pane.nested ? "layers" : pane.look?.glyph || "app-window"
                        size: 11
                        color: Theme.text
                    }

                    Label {
                        width: Math.min(implicitWidth, pane.width - 27)
                        text: pane.look?.name ?? ""
                        font.pixelSize: 11
                    }
                }
            }
        }
    }

    Label {
        anchors.centerIn: parent
        width: parent.width - 16
        visible: root.windows.length === 0
        text: "Empty. Open it, then add apps."
        color: Theme.textMuted
        horizontalAlignment: Text.AlignHCenter
        wrapMode: Text.Wrap
    }
}
