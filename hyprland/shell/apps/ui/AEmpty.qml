import QtQuick
import qs.services

// What to say when there is nothing, and what to do next.
Item {
    id: root

    property string title
    property string hint
    default property alias action: act.data

    implicitHeight: column.height + 48
    width: parent ? parent.width : 0
    height: implicitHeight

    Column {
        id: column
        anchors.centerIn: parent
        width: parent.width - 48

        AText {
            width: parent.width
            horizontalAlignment: Text.AlignHCenter
            wraps: true
            text: root.title
            font.weight: Font.Medium
        }
        Item {
            width: 1
            height: 4
        }
        AText {
            width: parent.width
            visible: root.hint !== ""
            horizontalAlignment: Text.AlignHCenter
            wraps: true
            text: root.hint
            size: 12
            muted: true
        }
        Item {
            width: 1
            height: act.children.length ? 12 : 0
        }
        Item {
            id: act
            anchors.horizontalCenter: parent.horizontalCenter
            width: childrenRect.width
            height: childrenRect.height
        }
    }
}
