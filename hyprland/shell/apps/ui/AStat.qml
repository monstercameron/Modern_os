import QtQuick
import qs.services

// A labelled number on a card.
ACard {
    id: root

    property string label
    property var value
    property string hint

    pad: 10
    height: parent && parent.tallest ? parent.tallest(root) : implicitHeight

    Column {
        width: parent.width

        AText {
            width: parent.width
            text: root.label.toUpperCase()
            size: 10
            muted: true
            font.letterSpacing: 0.5
        }
        AText {
            width: parent.width
            text: String(root.value)
            size: 18
            line: 22.5
            font.weight: Font.DemiBold
        }
        AText {
            width: parent.width
            visible: root.hint !== ""
            text: root.hint
            size: 10
            muted: true
        }
    }
}
