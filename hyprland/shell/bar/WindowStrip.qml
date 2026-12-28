import QtQuick
import QtQuick.Shapes
import qs.services
import qs.components

// This desktop's windows. Full names while they all fit, then icons, then icons
// that scroll. Press: switch to it, or hide the one in use, or bring a hidden
// one back. Middle press closes; right press opens its menu.
Item {
    id: root

    required property int desktop
    required property var barWindow
    required property var preview
    // Right press on a button: the bar opens its menu there.
    signal menuAsked(var window, real x, real y)

    // A window carried to another desktop belongs to it only once it is let go.
    readonly property var windows: Desktop.windowsOn(desktop).filter(w => w.address !== Desktop.mark
        && !(Frames.drag?.address === w.address && desktop !== Frames.dragFrom)).map(w => {
        const look = Apps.lookOfWindow(w);
        return {
            address: w.address,
            title: w.title,
            name: look.name,
            glyph: look.glyph,
            icon: Apps.iconPath(look.entry),
            hidden: Desktop.isHidden(w),
            floating: w.floating,
            // Dropped behind the tiles (hyprland.lua, modern.go_to).
            behind: w.floating && (w.tags ?? []).indexOf("below") >= 0,
            maximized: w.fullscreen !== 0
        };
    })

    readonly property real labelsWidth: windows.reduce((sum, w) => sum + Math.min(metrics.advanceWidth(w.name), 192) + (w.behind ? 18 : 0) + 26 + Theme.space.xs, 0)
    readonly property bool labels: Prefs.showLabels && labelsWidth <= width - 4
    readonly property bool scrolls: !labels && windows.length * (Theme.size.pill + Theme.space.xs) > width - 4
    // The arrow and the 2px beside it.
    readonly property int arrow: scrolls ? 22 : 0
    // A button cut off at an edge fades out, at an end there is something past.
    readonly property real fade: Math.min(16, view.width * 0.14)

    function reveal() {
        const at = windows.findIndex(w => w.address === Desktop.activeAddress);
        const item = at >= 0 ? repeater.itemAt(at) : null;
        if (!item)
            return;
        if (item.x < view.contentX + 16)
            view.contentX = Math.max(0, item.x - 16);
        else if (item.x + item.width > view.contentX + view.width - 16)
            view.contentX = Math.max(0, Math.min(view.contentWidth - view.width, item.x + item.width - view.width + 16));
    }

    function step(way) {
        preview.close();
        const to = view.contentX + way * Math.max(32, view.width * 0.8);
        view.contentX = Math.max(0, Math.min(view.contentWidth - view.width, to));
    }

    onScrollsChanged: if (!scrolls) view.contentX = 0
    onWindowsChanged: settle.restart()
    onWidthChanged: settle.restart()

    // Reveal once the row has laid its buttons out.
    Timer {
        id: settle
        interval: 40
        onTriggered: root.reveal()
    }

    Connections {
        target: Desktop

        function onActiveAddressChanged() {
            settle.restart();
        }
    }

    FontMetrics {
        id: metrics
        font.family: Theme.font
        font.pixelSize: 12
        font.weight: Font.Medium
    }

    IconButton {
        visible: root.scrolls
        anchors.verticalCenter: parent.verticalCenter
        size: 20
        iconSize: 14
        skipStop: true
        icon: "chevron-left"
        enabled: view.contentX > 1
        onClicked: root.step(-1)
    }

    Flickable {
        id: view
        x: root.arrow
        width: root.width - 2 * root.arrow
        height: root.height
        contentWidth: row.width + 4
        contentHeight: height
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        interactive: false

        Behavior on contentX {
            NumberAnimation {
                duration: Theme.ms(Theme.motion.normal)
                easing.type: Easing.OutCubic
            }
        }

        Row {
            id: row
            x: 2
            height: parent.height
            spacing: Theme.space.xs

            Repeater {
                id: repeater
                model: root.windows.length

                Item {
                    id: slot
                    required property int index

                    readonly property var window: root.windows[index] ?? null
                    readonly property bool active: !!window && !window.hidden && window.address === (Ui.startOpen && Ui.behind ? Ui.behind : Desktop.activeAddress)
                    readonly property color ink: active ? Theme.accentText : window?.hidden ? Theme.textMuted : Theme.text

                    width: root.labels ? name.width + 26 + (window?.behind ? 18 : 0) : Theme.size.pill
                    height: row.height

                    // The halo round the window in use.
                    Rectangle {
                        anchors.fill: pill
                        anchors.margins: -2
                        visible: slot.active
                        color: Theme.accentSoft
                        radius: Theme.radius.control
                    }

                    Rectangle {
                        id: pill
                        anchors.verticalCenter: parent.verticalCenter
                        width: parent.width
                        height: Theme.size.pill
                        radius: Theme.radius.control
                        color: slot.active ? (mouse.containsMouse ? Theme.accentHover : Theme.accent)
                            : mouse.containsMouse ? Theme.controlHover : slot.window?.hidden ? "transparent" : Theme.controlBg
                        border.width: slot.window?.hidden ? 0 : 1
                        border.color: slot.active ? Theme.accent : Theme.controlBorder

                        // Put away: its border is dashed.
                        Shape {
                            anchors.fill: parent
                            visible: !!slot.window?.hidden

                            ShapePath {
                                strokeColor: Theme.controlBorder
                                strokeWidth: 1
                                strokeStyle: ShapePath.DashLine
                                dashPattern: [3, 2]
                                fillColor: "transparent"

                                PathRectangle {
                                    x: 0.5
                                    y: 0.5
                                    width: pill.width - 1
                                    height: pill.height - 1
                                    radius: pill.radius
                                }
                            }
                        }

                        Behavior on color {
                            ColorAnimation {
                                duration: Theme.ms(Theme.motion.fast)
                            }
                        }

                        Label {
                            id: name
                            visible: root.labels
                            anchors.centerIn: parent
                            anchors.horizontalCenterOffset: slot.window?.behind ? -9 : 0
                            width: Math.min(implicitWidth, 192)
                            text: slot.window?.name ?? ""
                            color: slot.ink
                            font.weight: Font.Medium
                            font.italic: !!slot.window?.hidden
                        }

                        Icon {
                            visible: !root.labels && !!slot.window && slot.window.glyph !== ""
                            anchors.centerIn: parent
                            name: slot.window?.glyph ?? ""
                            color: slot.ink
                        }

                        Image {
                            visible: !root.labels && slot.window?.glyph === ""
                            anchors.centerIn: parent
                            width: 16
                            height: 16
                            sourceSize: Qt.size(32, 32)
                            source: slot.window?.icon ?? ""
                            opacity: slot.window?.hidden ? 0.5 : 1
                        }

                        // Still open, only out of sight behind the tiles.
                        Icon {
                            visible: !!slot.window?.behind
                            x: root.labels ? name.x + name.width + 6 : parent.width - width - 1
                            y: root.labels ? (parent.height - height) / 2 : parent.height - height - 1
                            name: "layers-2"
                            size: root.labels ? 12 : 9
                            color: slot.ink
                        }
                    }

                    MouseArea {
                        id: mouse
                        readonly property int barRank: slot.active ? 2 : 0
                        readonly property bool barAccent: slot.active
                        function barStop() {
                            const window = slot.window;
                            const under = Ui.startOpen && !window.hidden;
                            Ui.closeStart();
                            Desktop.act(under ? "raise" : "activate", window.address);
                        }
                        function barMenu() {
                            root.preview.close();
                            const at = slot.mapToItem(null, slot.width / 2, slot.height);
                            root.menuAsked(slot.window, at.x, at.y);
                        }
                        anchors.fill: parent
                        hoverEnabled: true
                        acceptedButtons: Qt.LeftButton | Qt.RightButton | Qt.MiddleButton
                        cursorShape: Qt.PointingHandCursor
                        onEntered: root.preview.show(slot.window, slot.mapToItem(null, slot.width / 2, 0).x)
                        onExited: root.preview.leave(250)
                        onClicked: event => {
                            const window = slot.window;
                            if (event.button === Qt.MiddleButton) {
                                Desktop.act("close", window.address);
                            } else if (event.button === Qt.RightButton) {
                                root.preview.close();
                                const at = slot.mapToItem(null, event.x, event.y);
                                root.menuAsked(window, at.x, at.y);
                            } else if (Ui.startOpen && !window.hidden) {
                                // Under the start screen a press only brings the window up.
                                Ui.closeStart();
                                Desktop.act("raise", window.address);
                            } else {
                                Ui.closeStart();
                                Desktop.act("activate", window.address);
                            }
                        }
                        PressFeedback {
                            radius: Theme.radius.control
                        }
                    }
                }
            }
        }
    }

    Repeater {
        model: 2

        Rectangle {
            required property int index

            visible: root.scrolls && (index ? view.contentX < view.contentWidth - view.width - 1 : view.contentX > 1)
            x: index ? view.x + view.width - width : view.x
            width: root.fade
            height: root.height
            gradient: Gradient {
                orientation: Gradient.Horizontal
                GradientStop {
                    position: index
                    color: Theme.surface
                }
                GradientStop {
                    position: 1 - index
                    color: Qt.alpha(Theme.surface, 0)
                }
            }
        }
    }

    IconButton {
        visible: root.scrolls
        anchors.verticalCenter: parent.verticalCenter
        anchors.right: parent.right
        size: 20
        iconSize: 14
        skipStop: true
        icon: "chevron-right"
        enabled: view.contentX < view.contentWidth - view.width - 1
        onClicked: root.step(1)
    }

    // A wheel turns up and down; the strip runs side to side.
    WheelHandler {
        acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
        onWheel: event => {
            if (!root.scrolls)
                return;
            const delta = event.angleDelta.x || event.angleDelta.y;
            view.contentX = Math.max(0, Math.min(view.contentWidth - view.width, view.contentX - delta / 2));
        }
    }
}
