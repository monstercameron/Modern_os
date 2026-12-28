import QtQuick
import qs.services
import qs.components

// The ringed button at the start of the start screen's header, with its label.
Item {
    id: root

    property string icon
    property string label
    property int iconSize: 16
    readonly property bool hovered: mouse.containsMouse

    signal clicked

    implicitWidth: ring.width + (label ? 8 + words.implicitWidth : 0)
    implicitHeight: Theme.size.startControl

    Rectangle {
        id: ring
        width: Theme.size.startControl
        height: width
        radius: width / 2
        color: mouse.pressed ? Theme.controlActive : mouse.containsMouse ? Theme.controlHover : "transparent"
        border.color: Theme.text
        border.width: 2

        Icon {
            anchors.centerIn: parent
            name: root.icon
            size: root.iconSize
        }
    }

    Label {
        id: words
        x: ring.width + 8
        anchors.verticalCenter: parent.verticalCenter
        text: root.label
        elide: Text.ElideNone
    }

    MouseArea {
        id: mouse
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: root.clicked()
        PressFeedback {
            wash: false
        }
    }
}
