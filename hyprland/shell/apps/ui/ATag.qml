import QtQuick
import qs.services

// A small status pill.
Rectangle {
    id: root

    property string text
    property string tone: "default"

    implicitWidth: label.implicitWidth + 12
    implicitHeight: 19
    color: tone === "accent" ? Theme.accentSoft : Theme.surfaceAlt
    radius: Theme.radius.control

    AText {
        id: label
        anchors.centerIn: parent
        text: root.text
        size: 10
        font.weight: Font.Medium
        color: root.tone === "accent" ? Theme.accentInk : root.tone === "success" ? Theme.successInk : root.tone === "danger" ? Theme.dangerInk : Theme.textMuted
    }
}
