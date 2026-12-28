import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.components

// Says where the next window will land, for as long as that has been chosen.
PanelWindow {
    id: root

    readonly property string where: ({
            v: "beside",
            h: "below"
        })[Frames.split] ?? ""
    // Kept while the box fades out.
    property string said: ""

    onWhereChanged: if (where !== "") said = where

    screen: Desktop.screenNamed(Desktop.focusedMonitor?.name)
    visible: where !== "" || box.opacity > 0
    WlrLayershell.namespace: "modern-split"
    WlrLayershell.layer: WlrLayer.Top
    exclusionMode: ExclusionMode.Ignore
    anchors.bottom: true
    margins.bottom: 4
    implicitWidth: box.width
    implicitHeight: box.height + 8
    color: "transparent"
    mask: Region {}

    Rectangle {
        id: box

        width: Math.ceil(words.implicitWidth) + 22
        height: 26
        y: root.where !== "" ? 4 : 8
        opacity: root.where !== "" ? 1 : 0
        radius: Theme.radius.window
        color: Theme.surface
        border.color: Theme.accent

        Behavior on y {
            NumberAnimation {
                duration: Theme.ms(160)
                easing.type: Easing.OutCubic
            }
        }
        Behavior on opacity {
            NumberAnimation {
                duration: Theme.ms(160)
            }
        }

        Label {
            id: words
            anchors.centerIn: parent
            text: "Next window: " + root.said
            font.pixelSize: 11
        }
    }
}
