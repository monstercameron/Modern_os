import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.components

// A latched mode must say so: what the keys do now, and how to leave.
PanelWindow {
    screen: Desktop.screenNamed(Desktop.focusedMonitor?.name)
    visible: Desktop.submap === "resize"
    WlrLayershell.namespace: "modern-resize"
    WlrLayershell.layer: WlrLayer.Overlay
    exclusionMode: ExclusionMode.Ignore
    anchors.bottom: true
    margins.bottom: 53
    implicitWidth: Math.ceil(row.implicitWidth) + 2 * Theme.space.md + 6
    implicitHeight: 38
    color: "transparent"
    // The pointer goes through.
    mask: Region {}

    Rectangle {
        anchors.fill: parent
        color: Theme.accentSoft
        radius: Theme.radius.panel
    }

    Rectangle {
        anchors.fill: parent
        anchors.margins: 3
        color: Theme.elevated
        border.color: Theme.accent
        radius: Theme.radius.panel

        Row {
            id: row
            anchors.centerIn: parent
            spacing: Theme.space.sm + 2

            Icon {
                anchors.verticalCenter: parent.verticalCenter
                name: "move"
                size: 13
                color: Theme.accent
            }

            Label {
                anchors.verticalCenter: parent.verticalCenter
                text: "Resize"
                font.weight: Font.Medium
            }

            Label {
                anchors.verticalCenter: parent.verticalCenter
                text: "arrows size the window · Alt+arrows move it · Esc to leave"
                color: Theme.textMuted
                font.pixelSize: 11
            }
        }
    }
}
