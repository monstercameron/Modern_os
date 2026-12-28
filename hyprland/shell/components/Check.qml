import QtQuick
import qs.services

// The browser's checkbox in the accent colour, with its label.
Item {
    id: root

    property bool checked
    property string text

    signal toggled(bool checked)

    implicitWidth: 25 + words.implicitWidth
    implicitHeight: 20
    opacity: enabled ? 1 : 0.5
    activeFocusOnTab: true
    Accessible.role: Accessible.CheckBox
    Accessible.name: text
    Accessible.checked: checked

    Keys.onSpacePressed: toggled(!checked)

    Rectangle {
        anchors.fill: box
        anchors.margins: -3
        visible: root.activeFocus
        color: "transparent"
        border.color: Theme.focusRing
        border.width: 2
        radius: 4
    }

    Rectangle {
        id: box
        y: 4
        width: 13
        height: 13
        radius: 2
        color: root.checked ? Theme.accent : Theme.mode === "dark" ? "#3b3b3b" : "#ffffff"
        border.color: root.checked ? Theme.accent : "#858585"

        Icon {
            anchors.centerIn: parent
            visible: root.checked
            name: "check"
            size: 12
            strokeWidth: 3.5
            color: Theme.mode === "dark" ? "#3b3b3b" : "#ffffff"
        }
    }

    Label {
        id: words
        x: 25
        anchors.verticalCenter: parent.verticalCenter
        text: root.text
        font.pixelSize: 14
    }

    MouseArea {
        anchors.fill: parent
        enabled: root.enabled
        cursorShape: Qt.PointingHandCursor
        onClicked: root.toggled(!root.checked)
    }
}
