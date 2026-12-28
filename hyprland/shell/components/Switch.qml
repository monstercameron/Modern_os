import QtQuick
import qs.services

// The prototype's switch: a 44x24 pill with a 20px knob that slides.
Item {
    id: root

    property bool checked
    property string name

    signal toggled(bool checked)

    implicitWidth: 44
    implicitHeight: 24
    opacity: enabled ? 1 : 0.4
    activeFocusOnTab: true
    Accessible.role: Accessible.CheckBox
    Accessible.name: name
    Accessible.checked: checked

    Keys.onSpacePressed: toggled(!checked)

    Rectangle {
        anchors.fill: parent
        anchors.margins: -4
        visible: root.activeFocus
        color: "transparent"
        border.color: Theme.focusRing
        border.width: 2
        radius: 16
    }

    Rectangle {
        anchors.fill: parent
        radius: 12
        color: root.checked ? Theme.accent : Theme.controlActive

        Behavior on color {
            ColorAnimation {
                duration: Theme.ms(Theme.motion.fast)
            }
        }
    }

    Rectangle {
        x: root.checked ? 22 : 2
        y: 2
        width: 20
        height: 20
        radius: 10
        color: root.checked ? Theme.accentText : Theme.elevated

        Behavior on x {
            NumberAnimation {
                duration: Theme.ms(Theme.motion.fast)
                easing.type: Easing.BezierSpline
                easing.bezierCurve: [0.1, 0.9, 0.2, 1, 1, 1]
            }
        }
    }

    MouseArea {
        anchors.fill: parent
        cursorShape: Qt.PointingHandCursor
        onClicked: root.toggled(!root.checked)
    }
}
