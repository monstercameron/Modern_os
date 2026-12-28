import QtQuick
import qs.services

// A selectable row in a list: a 2px accent edge and a soft fill when chosen.
Rectangle {
    id: root

    property bool selected: false
    property bool pressable: true
    property bool underline: false
    property int pad: 8 // above and below
    property int inset: 12 // left of the contents, past the edge
    property string name
    default property alias content: body.data

    signal clicked
    signal doubleClicked

    width: parent ? parent.width : 0
    height: body.childrenRect.height + pad * 2 + (underline ? 1 : 0)
    color: selected ? Theme.accentSoft : pressable && mouse.containsMouse ? Theme.alpha(Theme.text, 0.06) : "transparent"
    activeFocusOnTab: pressable
    Accessible.role: pressable ? Accessible.Button : Accessible.StaticText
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
    Rectangle {
        width: 2
        height: parent.height
        color: root.selected ? Theme.accent : "transparent"
    }

    Rectangle {
        visible: root.underline
        anchors.bottom: parent.bottom
        width: parent.width
        height: 1
        color: Theme.border
    }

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
        x: 2 + root.inset
        y: root.pad
        width: root.width - x - root.inset
        height: childrenRect.height
    }

    Rectangle {
        anchors.fill: parent
        visible: root.activeFocus && !root.byMouse
        color: "transparent"
        border.color: Theme.focusRing
        border.width: 2
    }
}
