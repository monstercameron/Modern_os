import QtQuick
import qs.services

// The keyboard's ring round a text field, just outside it as the prototype
// draws it. A sibling of the field.
Rectangle {
    required property Item field

    x: field.x - 3
    y: field.y - 3
    width: field.width + 6
    height: field.height + 6
    visible: field.activeFocus
    color: "transparent"
    border.color: Theme.focusRing
    border.width: 2
    radius: Theme.radius.control
}
