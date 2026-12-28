import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services

// A menu opened at a point of the screen. A press anywhere else puts it away.
// It has a full-screen surface of its own rather than a popup: menus also open
// from the window frames, where the shell has had no input to grab with.
Scope {
    id: root

    // The window whose screen it opens on; openAt takes screen coordinates.
    required property var parentWindow
    property var items: []
    property point at
    property bool visible: false

    function openAt(x, y, rows, bare) {
        list.ringed = bare ?? false;
        items = rows;
        at = Qt.point(x, y);
        visible = true;
        list.replay();
        list.forceActiveFocus();
    }

    function close() {
        visible = false;
    }

    PanelWindow {
        id: window

        visible: root.visible
        screen: root.parentWindow.screen
        anchors {
            top: true
            bottom: true
            left: true
            right: true
        }
        exclusionMode: ExclusionMode.Ignore
        color: "transparent"
        WlrLayershell.namespace: "modern-menu"
        WlrLayershell.layer: WlrLayer.Overlay
        WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive

        MouseArea {
            anchors.fill: parent
            acceptedButtons: Qt.AllButtons
            onPressed: root.visible = false
        }

        MenuList {
            id: list
            x: Math.max(8, Math.min(root.at.x, window.width - width - 8))
            y: Math.max(8, Math.min(root.at.y, window.height - height - 8))
            width: implicitWidth
            height: implicitHeight
            focus: true
            items: root.items
            onPicked: root.visible = false
            onBack: root.visible = false
        }
    }
}
