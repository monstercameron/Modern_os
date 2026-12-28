import QtQuick
import qs.services
import qs.components

// A bordered surface. `pad` is its inner space; children fill its width.
Rectangle {
    id: root

    property bool accent: false
    property int pad: 0
    property bool pressable: false
    property string name
    default property alias content: body.data

    signal clicked
    signal doubleClicked

    implicitHeight: body.childrenRect.height + pad * 2 + 2
    height: implicitHeight
    color: pressable && mouse.containsMouse ? Qt.tint(Theme.surface, Theme.alpha(Theme.text, 0.08)) : Theme.surface
    border.color: accent ? Theme.accent : Theme.border
    radius: Theme.radius.control
    activeFocusOnTab: pressable
    Accessible.name: name

    property bool byMouse: false
    onActiveFocusChanged: if (!activeFocus && Window.active)
        byMouse = false
    Keys.onPressed: event => {
        byMouse = false;
        event.accepted = false;
    }

    Keys.onReturnPressed: if (pressable)
        clicked()
    Keys.onSpacePressed: if (pressable)
        clicked()

    MouseArea {
        id: mouse
        anchors.fill: parent
        enabled: root.pressable
        hoverEnabled: true
        cursorShape: root.pressable ? Qt.PointingHandCursor : Qt.ArrowCursor
        onPressed: {
            root.byMouse = true;
            root.forceActiveFocus(Qt.MouseFocusReason);
        }
        onClicked: root.clicked()
        onDoubleClicked: root.doubleClicked()
    }

    Item {
        id: body
        x: root.pad + 1
        y: root.pad + 1
        width: root.width - x * 2 + 0
        height: childrenRect.height
    }

    Rectangle {
        anchors.fill: parent
        anchors.margins: -2
        visible: root.activeFocus && !root.byMouse
        color: "transparent"
        border.color: Theme.focusRing
        border.width: 2
        radius: root.radius > 0 ? root.radius + 2 : 0
    }
}
