import QtQuick
import QtQuick.Shapes
import qs.services
import qs.components

// One cell per desktop: accent for the one on screen, a dot when it holds
// windows, dashed and dim when empty. Five always, more when they are in use.
// A dragged window can be dropped on a cell, or rested there until that desktop
// comes up.
Item {
    id: root

    required property int current
    required property var monitor

    readonly property int count: Math.max(5, current, ...Desktop.windows.map(w => Desktop.home(w)).filter(n => n <= 9))

    // The cell under a window in hand.
    readonly property int over: {
        const drag = Frames.drag;
        if (!drag || !monitor || Frames.inView)
            return 0;
        const x = drag.x - monitor.x;
        const y = drag.y - monitor.y;
        if (y < 0 || y >= Theme.size.bar)
            return 0;
        for (let i = 0; i < cells.count; i++) {
            const cell = cells.itemAt(i);
            if (!cell)
                continue;
            const at = cell.mapToItem(null, 0, 0);
            if (x >= at.x && x < at.x + cell.width && y >= at.y && y < at.y + cell.height)
                return i + 1;
        }
        return 0;
    }

    onOverChanged: {
        if (Frames.drag)
            Frames.overDesktop = over;
        wait.stop();
        if (over > 0 && over !== current)
            wait.start();
    }

    Timer {
        id: wait
        interval: 450
        onTriggered: Desktop.goTo(root.over)
    }

    implicitWidth: row.implicitWidth
    implicitHeight: 24

    Row {
        id: row
        spacing: 4

        Repeater {
            id: cells
            model: root.count

            Rectangle {
                id: cell
                required property int index

                readonly property int desktop: index + 1
                readonly property bool isCurrent: desktop === root.current
                readonly property int held: Desktop.windowsOn(desktop).length
                // Not while a window is carried: the prototype captures the pointer.
                readonly property real lift: mouse.containsMouse && !Frames.drag ? 1.25 : 1

                width: 24
                height: 24
                radius: Theme.radius.control
                // The press wash lies under the label and is brightened with the rest.
                color: isCurrent ? Theme.brighter(press.held ? Qt.tint(Theme.accent, Theme.alpha(Theme.accentText, 0.14)) : Theme.accent, lift) : "transparent"
                border.width: isCurrent || held > 0 ? 1 : 0
                border.color: Theme.brighter(isCurrent ? Theme.accent : Theme.border, lift)

                Shape {
                    anchors.fill: parent
                    visible: !cell.isCurrent && cell.held === 0

                    ShapePath {
                        strokeColor: Theme.brighter(Theme.border, cell.lift)
                        strokeWidth: 1
                        strokeStyle: ShapePath.DashLine
                        dashPattern: [3, 2]
                        fillColor: "transparent"

                        PathRectangle {
                            x: 0.5
                            y: 0.5
                            width: cell.width - 1
                            height: cell.height - 1
                            radius: cell.radius
                        }
                    }
                }

                // Fills over the wait, so it is plain that resting here does something.
                Rectangle {
                    visible: root.over === cell.desktop && !cell.isCurrent
                    anchors.bottom: parent.bottom
                    width: parent.width
                    color: Theme.accent
                    opacity: 0.4

                    NumberAnimation on height {
                        running: root.over === cell.desktop && !cell.isCurrent
                        from: 0
                        to: 24
                        duration: 450
                    }
                }

                Rectangle {
                    visible: root.over === cell.desktop
                    anchors.fill: parent
                    anchors.margins: -3
                    color: "transparent"
                    border.width: 2
                    border.color: Theme.accent
                    radius: Theme.radius.control
                }

                Label {
                    anchors.centerIn: parent
                    text: cell.desktop
                    font.pixelSize: 10
                    font.weight: Font.Medium
                    color: Theme.brighter(cell.isCurrent ? Theme.accentText : cell.held > 0 ? Theme.text : Theme.textMuted, cell.lift)
                }

                Rectangle {
                    visible: !cell.isCurrent && cell.held > 0
                    anchors.horizontalCenter: parent.horizontalCenter
                    anchors.bottom: parent.bottom
                    anchors.bottomMargin: 2
                    width: 4
                    height: 4
                    radius: 2
                    color: Theme.accent
                }

                MouseArea {
                    id: mouse
                    readonly property int barRank: cell.isCurrent ? 1 : 0
                    readonly property bool barAccent: cell.isCurrent
                    readonly property bool barStays: true
                    function barStop() {
                        clicked(null);
                    }
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    // The desktop in use brings up the start screen, or puts it away.
                    onClicked: cell.isCurrent ? Ui.toggleStart() : Desktop.goTo(cell.desktop)
                    PressFeedback {
                        id: press
                        ink: cell.isCurrent ? Theme.accentText : Theme.text
                        wash: !cell.isCurrent
                    }
                }

                Tooltip {
                    target: cell
                    shown: mouse.containsMouse && !mouse.pressed && !Frames.drag
                    text: {
                        const counts = {};
                        for (const window of Desktop.windowsOn(cell.desktop)) {
                            const name = Apps.lookOfWindow(window).name;
                            counts[name] = (counts[name] ?? 0) + 1;
                        }
                        const names = Object.entries(counts).map(([name, n]) => n > 1 ? name + " ×" + n : name);
                        return "Workspace " + cell.desktop + ": " + (names.join(", ") || "empty") + " (Super+" + cell.desktop + ")";
                    }
                }
            }
        }
    }

    // Scrolling over the cells steps through them, stopping at the ends.
    WheelHandler {
        acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
        property real turned: 0

        onWheel: event => {
            turned += event.angleDelta.y || event.angleDelta.x;
            if (Math.abs(turned) < 120)
                return;
            const next = root.current + (turned < 0 ? 1 : -1);
            turned = 0;
            if (next >= 1 && next <= root.count)
                Desktop.goTo(next);
        }
    }
}
