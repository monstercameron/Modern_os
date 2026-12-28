import QtQuick
import qs.services
import qs.components

// A control that lives on a tile face. Using it never presses or launches the
// tile.
Rectangle {
    id: root

    property string icon
    property string text
    property bool round: false
    readonly property bool hovered: area.containsMouse

    signal used

    // Focus stays on a button in the prototype, so a tile whose control was
    // clicked keeps its ring and its strip.
    function claimTile() {
        let item = parent;
        while (item && typeof item.controlClaimed !== "function")
            item = item.parent;
        if (item)
            item.controlClaimed();
    }

    implicitWidth: content.width + 18
    implicitHeight: 25
    color: Theme.alpha(Theme.shadow, area.containsMouse ? 0.45 : 0.3)
    radius: round ? height / 2 : 0
    scale: area.pressed ? 0.96 : area.containsMouse ? 1.06 : 1
    opacity: enabled ? 1 : 0.4

    Behavior on scale {
        NumberAnimation {
            duration: Theme.ms(120)
            easing.type: Easing.OutCubic
        }
    }

    // Over the fill, as CSS draws a translucent border.
    Rectangle {
        anchors.fill: parent
        color: "transparent"
        radius: root.radius
        border.color: Theme.alpha(Theme.tileText, 0.3)
    }

    Row {
        id: content
        anchors.centerIn: parent
        spacing: 4

        Icon {
            anchors.verticalCenter: parent.verticalCenter
            name: root.icon
            size: 11
            color: Theme.tileText
        }

        Label {
            visible: root.text !== ""
            text: root.text
            color: Theme.tileText
            font.pixelSize: 10
            font.weight: Font.Medium
        }
    }

    MouseArea {
        id: area
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: {
            // First, as using it may close the screen.
            root.claimTile();
            root.used();
        }
        PressFeedback {}
    }
}
