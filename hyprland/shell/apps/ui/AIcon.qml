import QtQuick
import qs.services
import qs.components

// A bare icon that is a button: the prototype's unstyled <button> with an icon.
Item {
    id: root

    property string icon
    property int size: 12
    property color color: Theme.text
    property bool filled: false
    property string name
    property int pad: 0
    // Focused by the app and not by the keyboard: no ring until focus moves.
    property bool quiet: false
    property color hoverFill: Theme.alpha(root.color, 0.09)

    signal clicked

    implicitWidth: size + pad * 2
    implicitHeight: size + pad * 2
    opacity: enabled ? 1 : 0.3
    activeFocusOnTab: enabled
    Accessible.role: Accessible.Button
    Accessible.name: name

    Keys.onReturnPressed: clicked()
    Keys.onSpacePressed: clicked()

    Rectangle {
        anchors.fill: parent
        visible: mouse.containsMouse
        color: root.hoverFill
        radius: 4
    }

    Icon {
        anchors.centerIn: parent
        name: root.filled ? root.icon + "-filled" : root.icon
        size: root.size
        color: root.color
    }

    Rectangle {
        anchors.fill: parent
        anchors.margins: -2
        visible: root.activeFocus && !mouse.pressedLast && !root.quiet
        color: "transparent"
        border.color: Theme.focusRing
        border.width: 2
    }

    Keys.onPressed: event => {
        mouse.pressedLast = false;
        event.accepted = false;
    }

    onActiveFocusChanged: if (!activeFocus && Window.active) {
        mouse.pressedLast = false;
        quiet = false;
    }

    MouseArea {
        id: mouse
        property bool pressedLast: false

        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onPressed: {
            pressedLast = true;
            root.forceActiveFocus(Qt.MouseFocusReason);
        }
        onClicked: root.clicked()

        PressFeedback {}
    }
}
