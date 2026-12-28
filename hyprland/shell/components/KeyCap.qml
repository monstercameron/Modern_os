import QtQuick
import qs.services

// A key, as the shortcut list draws it. `quiet` is the one inside app windows:
// muted on the softer surface, a block 21 high (17 where it sits in a line).
Rectangle {
    property alias text: label.text
    property bool quiet: false

    implicitWidth: label.implicitWidth + (quiet ? 10 : 12)
    implicitHeight: quiet ? 21 : 20
    color: quiet ? Theme.surfaceAlt : Theme.controlBg
    border.color: quiet ? Theme.border : Theme.controlBorder
    radius: Theme.radius.control

    Label {
        id: label
        anchors.centerIn: parent
        font.family: Theme.mono
        font.pixelSize: 10
        color: parent.quiet ? Theme.textMuted : Theme.text
    }
}
