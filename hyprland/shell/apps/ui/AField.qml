import QtQuick
import qs.services

// A labelled value on a line of a card.
Item {
    id: root

    property string label
    property string value
    property bool divided: false

    width: parent ? parent.width : 0
    // The divider is above the line, as CSS draws it, and adds to the row.
    height: divided ? 35 : 34

    Rectangle {
        visible: root.divided
        width: parent.width
        height: 1
        color: Theme.text // (the demo's divider takes the text colour)
    }
    AText {
        x: 12
        anchors.verticalCenter: parent.verticalCenter
        anchors.verticalCenterOffset: root.divided ? 0.5 : 0
        width: 80
        text: root.label
        size: 12
        muted: true
    }
    AText {
        x: 104
        anchors.verticalCenter: parent.verticalCenter
        anchors.verticalCenterOffset: root.divided ? 0.5 : 0
        width: parent.width - x - 12
        text: root.value
        size: 12
    }
}
