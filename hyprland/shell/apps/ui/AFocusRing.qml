import QtQuick
import qs.services

// The demo's focus ring: 2px inside the field that has the keyboard.
Rectangle {
    anchors.fill: parent
    visible: parent.activeFocus
    color: "transparent"
    border.color: Theme.focusRing
    border.width: 2
}
