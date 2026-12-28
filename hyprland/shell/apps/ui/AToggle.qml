import QtQuick
import qs.services

// The apps' own small switch, 30 by 17, with words beside it.
Item {
    id: root

    property bool checked: false
    property string name
    property string label

    signal toggled(bool checked)

    implicitWidth: 30 + (label !== "" ? words.implicitWidth + 8 : 0)
    implicitHeight: 18
    activeFocusOnTab: true
    Accessible.role: Accessible.CheckBox
    Accessible.name: name || label
    Accessible.checked: checked

    property bool byMouse: false
    onActiveFocusChanged: if (!activeFocus && Window.active)
        byMouse = false
    Keys.onPressed: event => {
        byMouse = false;
        event.accepted = false;
    }

    Keys.onSpacePressed: toggled(!checked)
    Keys.onReturnPressed: toggled(!checked)

    Rectangle {
        width: 30
        height: 17
        anchors.verticalCenter: parent.verticalCenter
        radius: height / 2
        color: root.checked ? Theme.accent : Theme.border

        Rectangle {
            x: root.checked ? 15 : 2
            y: 2
            width: 13
            height: 13
            radius: 6.5
            color: "white"

            Behavior on x {
                NumberAnimation {
                    duration: Theme.ms(Theme.motion.fast)
                }
            }
        }

        Rectangle {
            anchors.fill: parent
            anchors.margins: -3
            visible: root.activeFocus && !root.byMouse
            radius: height / 2
            color: "transparent"
            border.color: Theme.focusRing
            border.width: 2
        }
    }

    AText {
        id: words
        x: 38
        anchors.verticalCenter: parent.verticalCenter
        text: root.label
        size: 12
    }

    MouseArea {
        anchors.fill: parent
        cursorShape: Qt.PointingHandCursor
        onPressed: {
            root.byMouse = true;
            root.forceActiveFocus(Qt.MouseFocusReason);
        }
        onClicked: root.toggled(!root.checked)
    }
}
