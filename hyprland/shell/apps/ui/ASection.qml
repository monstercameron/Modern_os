import QtQuick
import qs.services

// A section heading, with something at its right.
Item {
    id: root

    property string text
    property string note
    default property alias action: side.data

    width: parent ? parent.width : 0
    height: 25 // a line of 11px type and the space under it

    AText {
        width: parent.width - side.width - (note.visible ? note.width : 0)
        text: root.text.toUpperCase()
        size: 11
        muted: true
        font.weight: Font.DemiBold
        font.letterSpacing: 0.55
    }

    AText {
        id: note
        anchors.right: parent.right
        visible: root.note !== ""
        text: root.note
        size: 10
        muted: true
    }

    Item {
        id: side
        anchors.right: parent.right
        width: childrenRect.width
        height: childrenRect.height
    }
}
