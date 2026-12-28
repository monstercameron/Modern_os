import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.components

// What a desktop with nothing on it says once Start has been shut. Words only:
// it takes no pointer.
PanelWindow {
    id: root

    required property var modelData
    readonly property var monitor: Desktop.monitorFor(modelData.name)
    readonly property int desktop: monitor ? monitor.activeWorkspace.id : 1

    screen: modelData
    visible: Desktop.loaded && !Ui.startOn(monitor) && !Frames.drag && !Desktop.windows.some(w => w.workspace.id === desktop)
    color: "transparent"
    WlrLayershell.namespace: "modern-empty"
    WlrLayershell.layer: WlrLayer.Bottom
    mask: Region {}
    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }

    Row {
        anchors.centerIn: parent
        spacing: 4

        Label {
            anchors.verticalCenter: parent.verticalCenter
            text: "Press Start"
            font.pixelSize: 14
            color: Theme.textMuted
            elide: Text.ElideNone
        }

        Icon {
            anchors.verticalCenter: parent.verticalCenter
            name: "layout-grid"
            size: 14
            color: Theme.textMuted
        }

        Label {
            anchors.verticalCenter: parent.verticalCenter
            text: "or Super+Space to open apps"
            font.pixelSize: 14
            color: Theme.textMuted
            elide: Text.ElideNone
        }
    }
}
