import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.components

// "2 hidden", in the corner of a desktop that has windows put away.
PanelWindow {
    id: root

    required property var modelData
    readonly property var monitor: Desktop.monitorFor(modelData.name)
    readonly property int count: {
        const desktop = monitor?.activeWorkspace.id ?? 0;
        return Desktop.hidden.filter(w => Desktop.home(w) === desktop).length;
    }

    screen: modelData
    visible: count > 0 && !Ui.startOn(monitor) && !FocusView.views[monitor?.activeWorkspace.id ?? 0]
    WlrLayershell.namespace: "modern-hidden-chip"
    WlrLayershell.layer: WlrLayer.Top
    // The last stop for Super+F6: Return opens the list.
    readonly property bool keys: visible && Ui.region === "chip" && monitor?.name === Desktop.focusedMonitor?.name
    WlrLayershell.keyboardFocus: keys ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    onKeysChanged: if (keys) keyhole.forceActiveFocus()
    exclusionMode: ExclusionMode.Ignore
    anchors {
        bottom: true
        left: true
    }
    margins {
        bottom: 4
        left: 4
    }
    implicitWidth: chip.width
    implicitHeight: chip.height
    color: "transparent"

    Rectangle {
        id: chip

        width: Math.ceil(row.implicitWidth) + 18
        height: 26
        radius: Theme.radius.window
        color: Theme.surface
        border.color: Theme.border
        opacity: area.containsMouse ? 1 : 0.8

        Row {
            id: row
            anchors.centerIn: parent
            spacing: 6

            Icon {
                anchors.verticalCenter: parent.verticalCenter
                name: "eye-off"
                size: 12
                color: Theme.textMuted
            }
            // Two items in the prototype, so the gap falls between them too.
            Repeater {
                model: [String(root.count), "hidden"]

                Label {
                    required property string modelData
                    anchors.verticalCenter: parent.verticalCenter
                    text: modelData
                    font.pixelSize: 11
                    color: Theme.textMuted
                }
            }
        }

        Item {
            id: keyhole
            focus: true
            Keys.onPressed: event => {
                if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter || event.key === Qt.Key_Space) {
                    Ui.region = "";
                    Ui.hiddenOpen = true;
                } else if (event.key === Qt.Key_Escape) {
                    Ui.region = "";
                } else {
                    return;
                }
                event.accepted = true;
            }
        }

        Rectangle {
            anchors.fill: parent
            visible: root.keys
            radius: parent.radius
            color: "transparent"
            border.color: Theme.focusRing
            border.width: 2
        }

        MouseArea {
            id: area
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: Ui.hiddenOpen = true
            PressFeedback {}
        }
    }
}
