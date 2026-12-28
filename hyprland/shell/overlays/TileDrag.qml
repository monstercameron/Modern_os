import QtQuick
import QtQuick.Shapes
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.components

// What a tile drag adds to the screen: where the window would land, or what it
// would stack on, and a chip that follows the pointer. hyprland.lua does the
// carrying and says where.
PanelWindow {
    id: root

    required property var modelData
    readonly property var monitor: Desktop.monitorFor(modelData.name)
    readonly property var drag: Frames.drag && !Frames.dragFloating ? Frames.drag : null
    readonly property var window: drag ? Desktop.windows.find(w => w.address === drag.address) ?? null : null
    readonly property var look: window ? Apps.lookOfWindow(window) : null
    readonly property var preview: drag ? Frames.preview : null

    // The chip is on the screen the pointer is on; the zones on theirs.
    readonly property bool mine: !!drag && !!monitor && drag.x >= monitor.x && drag.x < monitor.x + width && drag.y >= monitor.y && drag.y < monitor.y + height

    function local(box) {
        return box && monitor ? Qt.rect(box.x - monitor.x, box.y - monitor.y, box.width, box.height) : null;
    }

    screen: modelData
    visible: !!drag && !!monitor
    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }
    exclusionMode: ExclusionMode.Ignore
    color: "transparent"
    mask: Region {}
    WlrLayershell.namespace: "modern-tile-drag"
    WlrLayershell.layer: WlrLayer.Overlay

    DropZone {
        id: slot
        box: root.preview ? root.local(root.preview.slot) : null

        Column {
            anchors.centerIn: parent
            spacing: 8

            Image {
                anchors.horizontalCenter: parent.horizontalCenter
                visible: source.toString() !== ""
                width: 28
                height: 28
                sourceSize: Qt.size(56, 56)
                source: root.look && !root.look.glyph ? Apps.iconPath(root.look.entry) : ""
            }
            Icon {
                anchors.horizontalCenter: parent.horizontalCenter
                visible: !!root.look?.glyph
                name: root.look?.glyph ?? ""
                size: 28
            }
            Label {
                anchors.horizontalCenter: parent.horizontalCenter
                height: 18
                verticalAlignment: Text.AlignVCenter
                text: root.look?.name ?? ""
                font.weight: Font.Medium
            }
        }
    }

    // Where a middle tile goes back out when there is no ring to drop it on.
    DropZone {
        box: root.preview?.strip ? root.local(root.preview.strip) : null
        opacity: root.preview?.stripOn ? 1 : 0.6

        Label {
            anchors.centerIn: parent
            width: parent.width - 16
            horizontalAlignment: Text.AlignHCenter
            wrapMode: Text.Wrap
            text: "Send to ring"
            font.weight: Font.Medium
        }
    }

    DropZone {
        box: root.preview ? root.local(root.preview.onto) : null

        Rectangle {
            anchors.centerIn: parent
            width: stack.implicitWidth + 26
            height: 38
            radius: Theme.radius.control
            color: Theme.elevated
            border.color: Theme.accent

            Shadow {
                z: -1
            }

            Row {
                id: stack
                anchors.centerIn: parent
                spacing: 8

                Icon {
                    anchors.verticalCenter: parent.verticalCenter
                    name: "layers"
                    size: 16
                }
                Label {
                    anchors.verticalCenter: parent.verticalCenter
                    text: root.preview?.label || "Stack here"
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                }
            }
        }
    }

    Rectangle {
        id: chip

        readonly property real at: root.drag && root.monitor ? root.drag.x - root.monitor.x : 0
        // Room to the right of the pointer, or it goes to the left of it.
        readonly property bool flip: at + 220 > root.width

        visible: root.mine
        x: flip ? at - 14 - width : at + 14
        y: (root.drag && root.monitor ? root.drag.y - root.monitor.y : 0) + 14
        width: words.implicitWidth + 22
        height: 32
        radius: Theme.radius.control
        color: Theme.elevated
        border.color: Theme.chromeBorder

        Shadow {
            z: -1
        }

        Row {
            id: words
            anchors.centerIn: parent
            spacing: 8

            Image {
                anchors.verticalCenter: parent.verticalCenter
                visible: source.toString() !== ""
                width: 14
                height: 14
                sourceSize: Qt.size(28, 28)
                source: root.look && !root.look.glyph ? Apps.iconPath(root.look.entry) : ""
            }
            Icon {
                anchors.verticalCenter: parent.verticalCenter
                visible: !!root.look?.glyph
                name: root.look?.glyph ?? ""
                size: 14
            }
            Label {
                anchors.verticalCenter: parent.verticalCenter
                text: root.look?.name ?? ""
                font.weight: Font.Medium
            }
            Label {
                anchors.verticalCenter: parent.verticalCenter
                visible: text !== ""
                text: root.preview?.note ?? ""
                color: Theme.textMuted
                font.weight: Font.Medium
            }
        }
    }
}
