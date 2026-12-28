import QtQuick
import qs.services

// The browser's own range control with the accent as its colour, as the
// prototype's Settings shows it: an 8px outlined track and a 16px thumb.
Item {
    id: root

    property real from: 0
    property real to: 100
    property real step: 1
    property real value: 0
    property string name

    readonly property real part: Math.max(0, Math.min(1, (value - from) / Math.max(0.0001, to - from)))
    readonly property bool dark: Theme.mode === "dark"

    signal moved(real value)

    function put(next) {
        const stepped = Math.max(from, Math.min(to, from + Math.round((next - from) / step) * step));
        if (Math.abs(stepped - value) > step / 1000)
            moved(Math.round(stepped * 1000) / 1000);
    }

    implicitHeight: 16
    opacity: enabled ? 1 : 0.4
    activeFocusOnTab: true
    Accessible.role: Accessible.Slider
    Accessible.name: name

    Keys.onLeftPressed: put(value - step)
    Keys.onDownPressed: put(value - step)
    Keys.onRightPressed: put(value + step)
    Keys.onUpPressed: put(value + step)
    Keys.onPressed: event => {
        if (event.key === Qt.Key_Home)
            put(from);
        else if (event.key === Qt.Key_End)
            put(to);
        else if (event.key === Qt.Key_PageUp)
            put(value + (to - from) / 10);
        else if (event.key === Qt.Key_PageDown)
            put(value - (to - from) / 10);
        else
            return;
        event.accepted = true;
    }

    Rectangle {
        anchors.fill: parent
        anchors.margins: -2
        visible: root.activeFocus && !mouse.used
        color: "transparent"
        border.color: Theme.focusRing
        border.width: 2
        radius: 10
    }

    Rectangle {
        y: 4
        width: parent.width
        height: 8
        radius: 4
        color: root.dark ? "#3b3b3b" : "#efefef"
        border.color: root.dark ? "#858585" : "#b2b2b2"

        Rectangle {
            x: 1
            y: 1
            width: Math.max(6, root.part * (parent.width - 16) + 7)
            height: 6
            radius: 3
            color: Theme.accent
        }
    }

    Rectangle {
        x: root.part * (parent.width - width)
        width: 16
        height: 16
        radius: 8
        color: mouse.pressed ? Qt.darker(Theme.accent, 1.15) : mouse.containsMouse ? Theme.accentHover : Theme.accent
    }

    MouseArea {
        id: mouse

        property bool used

        function pick(x) {
            root.put(root.from + (x - 8) / Math.max(1, width - 16) * (root.to - root.from));
        }

        anchors.fill: parent
        hoverEnabled: true
        preventStealing: true
        cursorShape: pressed ? Qt.ClosedHandCursor
            : Math.abs(mouseX - 8 - root.part * (width - 16)) <= 8 ? Qt.OpenHandCursor : Qt.SizeHorCursor
        onPressed: event => {
            used = true;
            root.forceActiveFocus();
            pick(event.x);
        }
        onPositionChanged: event => {
            if (pressed)
                pick(event.x);
        }
    }

    onActiveFocusChanged: if (!activeFocus)
        mouse.used = false
}
