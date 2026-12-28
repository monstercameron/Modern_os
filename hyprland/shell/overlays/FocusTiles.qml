pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Wayland
import Quickshell.Hyprland
import qs.services
import qs.apps
import qs.components

// The focus view's ring: each window a small live picture with its name under
// it, and the dividers of a shared middle. It lies under the windows, so
// anything floating covers it, as in the prototype.
PanelWindow {
    id: root

    required property var modelData
    readonly property var monitor: Desktop.monitorFor(modelData.name)
    // A monitor not in use keeps its own desktop's view up.
    readonly property bool inUse: !!monitor && monitor.id === Desktop.focusedMonitor?.id
    readonly property var side: !monitor || inUse ? null : FocusView.beside[monitor.activeWorkspace.id] ?? null
    readonly property bool shown: inUse ? FocusView.on : !!side
    readonly property var view: !shown ? null : inUse ? FocusView : side
    readonly property var ring: view?.ring ?? []
    readonly property var places: view?.places ?? ({})
    readonly property var dividers: view?.dividers ?? []

    screen: modelData
    visible: shown
    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }
    exclusionMode: ExclusionMode.Ignore
    color: "transparent"
    WlrLayershell.namespace: "modern-focus-tiles"
    WlrLayershell.layer: WlrLayer.Bottom
    WlrLayershell.keyboardFocus: shown && inUse && FocusView.keyed ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None

    // It takes the pointer only where something of the view is (each small
    // window with its name, each divider), so what shows of a floating window
    // behind the view can still be pressed.
    mask: Region {
        regions: hits.instances
    }

    // Pictures taken one at a time need the screen to draw for each.
    CapturePulse {
        on: Pace.software && root.shown && !FocusView.scaled
    }

    Variants {
        id: hits
        model: root.ring.map(address => root.places[address]?.slot).filter(slot => !!slot).map(slot => ({
                    x: slot.x,
                    y: slot.y,
                    w: slot.w,
                    h: slot.h + 22
                })).concat(root.dividers.map(divider => divider.handle))

        Region {
            required property var modelData
            x: modelData.x
            y: modelData.y
            width: modelData.w
            height: modelData.h
        }
    }

    Item {
        anchors.fill: parent
        focus: true
        Keys.onPressed: event => FocusView.key(event)

        Repeater {
            model: ScriptModel {
                values: root.ring
            }

            SmallTile {}
        }

        Repeater {
            model: root.dividers

            Divider {}
        }
    }

    component Glide: NumberAnimation {
        duration: Theme.ms(367)
        easing.type: Easing.BezierSpline
        easing.bezierCurve: [0.1, 0.9, 0.2, 1, 1, 1]
    }

    component SmallTile: Item {
        id: tile

        required property string modelData
        readonly property var place: FocusView.tried[modelData] ?? root.places[modelData] ?? null
        readonly property var window: Desktop.windows.find(w => w.address === modelData) ?? null
        readonly property var toplevel: Hyprland.toplevels.values.find(t => "0x" + t.address === tile.modelData) ?? null
        readonly property var look: window ? Apps.lookOfWindow(window) : null
        readonly property int count: root.view?.stacks[modelData] ?? 1
        readonly property bool lit: area.containsMouse || FocusView.keyed === modelData

        // Where it last showed, to glide in from.
        property rect start: Qt.rect(0, 0, 0, 0)
        property bool settled: false
        readonly property rect goal: place ? Qt.rect(place.slot.x, place.slot.y, place.slot.w, place.slot.h) : start
        // The size the window is laid out at, shown scaled into the slot.
        readonly property real boxW: place?.box.w ?? 1
        readonly property real boxH: place?.box.h ?? 1
        readonly property real scaled: width / boxW

        x: settled ? goal.x : start.x
        y: settled ? goal.y : start.y
        width: settled ? goal.width : start.width
        height: settled ? goal.height : start.height
        // The tile in hand is unseen until it is let go.
        opacity: FocusView.drag?.id === modelData ? 0 : 1

        Component.onCompleted: {
            const was = FocusView.from[modelData] ?? place?.slot;
            if (was)
                start = Qt.rect(was.x, was.y, was.w, was.h);
            Qt.callLater(() => tile.settled = true);
        }

        Behavior on x { Glide {} }
        Behavior on y { Glide {} }
        Behavior on width { Glide {} }
        Behavior on height { Glide {} }

        // The window: its frame, its title bar and a live picture of its app.
        // Not drawn where the compositor shows the window itself.
        Item {
            id: picture
            visible: !FocusView.scaled

            readonly property int edge: Theme.look.borderWidth
            readonly property int bar: FocusView.bars[tile.modelData] ?? Theme.size.bar

            width: tile.boxW
            height: tile.boxH
            transform: Scale {
                xScale: tile.scaled
                yScale: tile.height / tile.boxH
            }

            Rectangle {
                anchors.fill: parent
                radius: Theme.look.radius
                color: picture.bar > 0 ? Theme.surfaceAlt : Theme.surface
                border.width: picture.edge
                border.color: Theme.border
            }

            Label {
                visible: picture.bar > 0
                x: picture.edge + 12
                y: picture.edge + (picture.bar - height) / 2
                width: Math.max(0, parent.width / 2 - 76)
                text: tile.window?.title ?? ""
                font.pixelSize: 13
                font.weight: Font.DemiBold
            }

            Rectangle {
                visible: picture.bar > 0
                x: picture.edge
                y: picture.edge + picture.bar - 1
                width: parent.width - 2 * picture.edge
                height: 1
                color: Theme.border
            }

            ScreencopyView {
                id: view

                x: picture.edge
                y: picture.edge + picture.bar
                width: parent.width - 2 * picture.edge
                height: parent.height - 2 * picture.edge - picture.bar
                captureSource: FocusView.scaled ? null : tile.toplevel?.wayland ?? null
                live: !Pace.software
            }

            // Without a GPU, a picture a few times a second.
            Timer {
                interval: 400
                repeat: true
                running: Pace.software && root.shown && !FocusView.scaled && view.hasContent
                onTriggered: view.captureFrame()
            }

            // Until the first picture: the app's glyph, as the loading face has it.
            Icon {
                visible: !view.hasContent
                anchors.centerIn: view
                name: tile.look?.glyph || "app-window"
                size: 56
                color: Theme.textMuted
            }

            // A capture that failed is asked for again.
            Timer {
                interval: 500
                repeat: true
                running: root.shown && !FocusView.scaled && !view.hasContent && !!tile.toplevel
                onTriggered: {
                    view.captureSource = null;
                    view.captureSource = Qt.binding(() => tile.toplevel?.wayland ?? null);
                }
            }
        }

        // The face: a hairline, or the accent under the pointer.
        Rectangle {
            id: face
            anchors.fill: parent
            color: "transparent"
            border.width: tile.lit ? 3 : 1
            border.color: tile.lit ? Theme.accent : Theme.border
            opacity: 0

            SequentialAnimation on opacity {
                PauseAnimation {
                    duration: Theme.ms(367)
                }
                NumberAnimation {
                    to: 1
                    duration: Theme.ms(Theme.motion.fast)
                    easing.type: Easing.OutQuad
                }
            }

            Rectangle {
                id: strip

                y: parent.height
                width: parent.width
                height: 22
                color: tile.lit ? Theme.accent : Theme.elevated

                readonly property color ink: tile.lit ? Theme.accentText : Theme.text

                Icon {
                    id: glyph
                    x: 7
                    anchors.verticalCenter: parent.verticalCenter
                    name: tile.look?.glyph || "app-window"
                    size: 12
                    color: strip.ink
                }

                Label {
                    x: glyph.x + glyph.width + 5
                    anchors.verticalCenter: parent.verticalCenter
                    width: Math.max(0, (counted.visible ? counted.x - 5 : strip.width - 7) - x)
                    text: tile.window?.title ?? ""
                    font.pixelSize: 11
                    color: strip.ink
                }

                Rectangle {
                    id: counted
                    visible: tile.count > 1
                    x: parent.width - width - 7
                    anchors.verticalCenter: parent.verticalCenter
                    width: number.implicitWidth + 12
                    height: 18
                    color: "transparent"
                    border.color: strip.ink

                    Label {
                        id: number
                        anchors.centerIn: parent
                        text: tile.count
                        font.pixelSize: 11
                        color: strip.ink
                    }
                }
            }
        }

        // All of it is one button; a press that travels drags it.
        MouseArea {
            id: area

            property point pressed
            property bool dragging: false

            width: parent.width
            height: parent.height + 22
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            acceptedButtons: Qt.LeftButton | Qt.RightButton

            function global(mouse) {
                const at = mapToItem(null, mouse.x, mouse.y);
                return Qt.point(Math.round(at.x + root.monitor.x), Math.round(at.y + root.monitor.y));
            }

            onPressed: mouse => {
                pressed = global(mouse);
                dragging = false;
                FocusView.keyed = "";
                Ui.closePopovers();
            }
            onPositionChanged: mouse => {
                if (dragging || !(mouse.buttons & Qt.LeftButton))
                    return;
                const at = global(mouse);
                if (Math.hypot(at.x - pressed.x, at.y - pressed.y) < 6)
                    return;
                // The plugin carries it from here, past anything that moves under it.
                dragging = true;
                Desktop.lua("modern.tile_take('" + tile.modelData + "', " + at.x + ", " + at.y + ")");
            }
            onReleased: mouse => {
                const at = global(mouse);
                if (mouse.button === Qt.RightButton)
                    Frames.menu(tile.modelData, at.x, at.y);
                // (a button on an app's summary face takes its own press)
                else if (!dragging && containsMouse && !AppStore.pressFace(tile.window?.title, mouse.x, mouse.y))
                    FocusView.pick(tile.modelData);
                dragging = false;
            }
            onCanceled: dragging = false
            PressFeedback {
                draggable: true
            }
        }
    }

    // Between two windows that share the middle.
    component Divider: MouseArea {
        id: divider

        required property var modelData
        readonly property bool across: modelData.dir === "v"

        x: modelData.handle.x
        y: modelData.handle.y
        width: modelData.handle.w
        height: modelData.handle.h
        hoverEnabled: true
        cursorShape: across ? Qt.SizeHorCursor : Qt.SizeVerCursor

        onPositionChanged: mouse => {
            if (!pressed)
                return;
            const at = mapToItem(null, mouse.x, mouse.y);
            const area = modelData.area;
            const gap = Theme.look.windowGap;
            const ratio = across ? (at.x - area.x - gap / 2) / Math.max(1, area.w - gap) : (at.y - area.y - gap / 2) / Math.max(1, area.h - gap);
            FocusView.setDivider(modelData.path, ratio);
        }
        onDoubleClicked: FocusView.setDivider(modelData.path, 0.5)

        Rectangle {
            anchors.centerIn: parent
            width: divider.across ? 2 : parent.width
            height: divider.across ? parent.height : 2
            color: Theme.accent
            opacity: divider.containsMouse || divider.pressed ? 1 : 0

            Behavior on opacity {
                NumberAnimation {
                    duration: Theme.ms(150)
                }
            }
        }
    }
}
