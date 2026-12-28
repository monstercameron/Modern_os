import QtQuick
import QtQuick.Effects
import QtQuick.Shapes
import Quickshell
import Quickshell.Wayland
import qs.services

// What shows while a floating window is dragged: where the pointer has to go to
// snap it (dashed, faint) and where it would land (the accent rectangle).
PanelWindow {
    id: root

    required property var modelData
    readonly property var monitor: Desktop.monitorFor(modelData.name)
    readonly property bool mine: {
        const drag = Frames.drag;
        if (!drag || !monitor)
            return false;
        // The screen's size: a window that is not showing has none.
        return drag.x >= monitor.x && drag.x < monitor.x + modelData.width && drag.y >= monitor.y && drag.y < monitor.y + modelData.height;
    }
    readonly property bool wanted: mine && Frames.dragFloating
    readonly property string zone: mine ? Frames.zone : ""
    property bool shown: false
    // Where the window would go; kept while the rectangle fades out.
    property rect target

    readonly property int bar: Theme.size.bar
    readonly property var areas: {
        const w = width, h = height, edge = 12, corner = 64;
        const all = [["left", 0, bar + corner, edge, h - bar - 2 * corner], ["right", w - edge, bar + corner, edge, h - bar - 2 * corner],
            ["bottom", corner, h - edge, w - 2 * corner, edge], ["tl", 0, bar, edge, corner], ["tr", w - edge, bar, edge, corner],
            ["bl", 0, h - corner, edge, corner], ["bl", edge, h - edge, corner - edge, edge], ["br", w - edge, h - corner, edge, corner],
            ["br", w - corner, h - edge, corner - edge, edge]];
        return all.map(a => ({
                    zone: a[0],
                    x: a[1],
                    y: a[2],
                    w: a[3],
                    h: a[4]
                }));
    }

    function bounds(name) {
        const w = width, h = height - bar;
        const halfW = Math.floor(w / 2), halfH = Math.floor(h / 2);
        const left = ["left", "tl", "bl"].includes(name), right = ["right", "tr", "br"].includes(name);
        const top = ["tl", "tr"].includes(name), bottom = ["bottom", "bl", "br"].includes(name);
        return Qt.rect(right ? halfW : 0, bar + (bottom ? halfH : 0), left ? halfW : right ? w - halfW : w, top ? halfH : bottom ? h - halfH : h);
    }

    onZoneChanged: if (zone !== "") target = bounds(zone)
    onWantedChanged: {
        shown = false;
        if (wanted)
            delay.restart();
        else
            delay.stop();
    }

    Timer {
        id: delay
        interval: 100
        onTriggered: root.shown = true
    }

    screen: modelData
    visible: wanted || ghost.opacity > 0
    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }
    exclusionMode: ExclusionMode.Ignore
    color: "transparent"
    mask: Region {}
    WlrLayershell.namespace: "modern-snap"
    WlrLayershell.layer: WlrLayer.Overlay

    Repeater {
        model: root.areas

        Item {
            id: area
            required property var modelData
            readonly property bool over: root.zone === modelData.zone

            x: modelData.x
            y: modelData.y
            width: modelData.w
            height: modelData.h
            opacity: !root.shown ? 0 : over ? 0.15 : 0.08

            Behavior on opacity {
                NumberAnimation {
                    duration: Theme.ms(200)
                }
            }

            Shape {
                anchors.fill: parent

                ShapePath {
                    strokeColor: area.over ? Theme.accent : Theme.text
                    strokeWidth: 2
                    strokeStyle: ShapePath.DashLine
                    dashPattern: [3, 3]
                    capStyle: ShapePath.FlatCap
                    fillColor: area.over ? Theme.accent : "transparent"
                    startX: 1
                    startY: 1

                    PathLine {
                        x: area.width - 1
                        y: 1
                    }
                    PathLine {
                        x: area.width - 1
                        y: area.height - 1
                    }
                    PathLine {
                        x: 1
                        y: area.height - 1
                    }
                    PathLine {
                        x: 1
                        y: 1
                    }
                }
            }
        }
    }

    component Glide: Behavior {
        enabled: ghost.opacity > 0.05
        NumberAnimation {
            duration: Theme.ms(220)
            easing.type: Easing.OutCubic
        }
    }

    Item {
        id: ghost
        x: root.target.x
        y: root.target.y
        width: root.target.width
        height: root.target.height
        opacity: root.zone !== "" ? 0.3 : 0
        scale: root.zone !== "" ? 1 : 0.95

        Glide on x {}
        Glide on y {}
        Glide on width {}
        Glide on height {}
        Behavior on opacity {
            NumberAnimation {
                duration: Theme.ms(180)
            }
        }
        Behavior on scale {
            NumberAnimation {
                duration: Theme.ms(220)
                easing.type: Easing.OutCubic
            }
        }

        // Flattened first, so the glow does not show through the fill: the
        // faintness is the whole shape's, as in the prototype.
        Item {
            readonly property int reach: 48
            x: -reach
            y: -reach
            width: parent.width + 2 * reach
            height: parent.height + 2 * reach
            layer.enabled: true

            RectangularShadow {
                x: parent.reach
                y: parent.reach
                width: ghost.width
                height: ghost.height
                blur: 30
                spread: 6
                radius: 4
                color: Theme.accent
            }

            Rectangle {
                x: parent.reach
                y: parent.reach
                width: ghost.width
                height: ghost.height
                radius: 4
                color: Theme.accent
            }
        }
    }
}
