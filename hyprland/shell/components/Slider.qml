import QtQuick
import qs.services

// The browser's range control as the prototype shows it: a 4px track filled
// with the accent up to the value, and a round 15px thumb.
Item {
    id: root

    // 0 to 100.
    property real value: 0
    property string name
    readonly property bool dragging: mouse.pressed

    signal moved(real value)

    function put(next) {
        const bounded = Math.max(0, Math.min(100, Math.round(next)));
        if (bounded !== Math.round(value))
            moved(bounded);
    }

    implicitHeight: 15
    activeFocusOnTab: true
    opacity: enabled ? 1 : 0.4
    Accessible.role: Accessible.Slider
    Accessible.name: name

    Keys.onLeftPressed: put(value - 1)
    Keys.onDownPressed: put(value - 1)
    Keys.onRightPressed: put(value + 1)
    Keys.onUpPressed: put(value + 1)

    // A range control's other keys; a click focuses it without a ring.
    property bool byMouse: false
    onActiveFocusChanged: if (!activeFocus)
        byMouse = false
    Keys.onPressed: event => {
        byMouse = false;
        const to = event.key === Qt.Key_Home ? 0 : event.key === Qt.Key_End ? 100 : event.key === Qt.Key_PageUp ? value + 10 : event.key === Qt.Key_PageDown ? value - 10 : null;
        event.accepted = to !== null;
        if (to !== null)
            put(to);
    }

    Rectangle {
        y: (parent.height - height) / 2
        width: parent.width
        height: 4
        radius: Theme.radius.control
        color: Theme.border

        Rectangle {
            width: parent.width * Math.max(0, Math.min(100, root.value)) / 100
            height: parent.height
            radius: parent.radius
            color: Theme.accent
        }
    }

    Rectangle {
        x: (parent.width - width) * Math.max(0, Math.min(100, root.value)) / 100
        y: (parent.height - height) / 2
        width: 15
        height: 15
        radius: 7.5
        color: mouse.containsMouse || mouse.pressed ? Theme.accentHover : Theme.accent
        border.color: Theme.focusRing
        border.width: root.activeFocus && !root.byMouse ? 2 : 0
    }

    MouseArea {
        id: mouse

        function pick(x) {
            root.put((x - 7.5) / Math.max(1, width - 15) * 100);
        }

        anchors.fill: parent
        anchors.topMargin: -5
        anchors.bottomMargin: -5
        hoverEnabled: true
        preventStealing: true
        // As in the prototype: a hand over the thumb, closed while it is held.
        cursorShape: pressed ? Qt.ClosedHandCursor
            : Math.abs(mouseX - 7.5 - (width - 15) * Math.max(0, Math.min(100, root.value)) / 100) <= 7.5 ? Qt.OpenHandCursor : Qt.SizeHorCursor
        onPressed: event => {
            root.byMouse = true;
            root.forceActiveFocus(Qt.MouseFocusReason);
            pick(event.x);
        }
        onPositionChanged: event => {
            if (pressed)
                pick(event.x);
        }
        onWheel: event => root.put(root.value + (event.angleDelta.y > 0 ? 5 : -5))
    }
}
