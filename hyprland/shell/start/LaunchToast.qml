import QtQuick
import QtQuick.Effects
import qs.services
import qs.components

// What a Ctrl-launch did, since it happened behind the start screen: a Windows 8
// toast in the corner.
Item {
    id: root

    // Still under the "launcher" switch or below full motion, as in the prototype.
    readonly property bool moves: Theme.allows("launcher") && Theme.motion.level === "full"

    property var tile: null
    property string detail: "Opened behind Start"

    function say(what) {
        tile = what;
        leave.stop();
        card.x = 64;
        card.opacity = 0;
        enter.restart();
        gone.restart();
    }

    width: 288
    height: 62

    Item {
        id: card
        anchors.top: parent.top
        anchors.bottom: parent.bottom
        width: parent.width
        opacity: 0
        visible: opacity > 0

        RectangularShadow {
            anchors.fill: parent
            offset.y: 10
            blur: 25
            spread: -5
            color: Qt.rgba(0, 0, 0, 0.3)
        }

        Rectangle {
            anchors.fill: parent
            color: Theme.elevated
            border.color: Theme.accent
            radius: Theme.radius.control
        }

        Rectangle {
            id: square
            x: 11
            anchors.verticalCenter: parent.verticalCenter
            width: 40
            height: 40
            color: root.tile ? Theme.tileColor(root.tile.color) : "transparent"

            Icon {
                anchors.centerIn: parent
                visible: !!root.tile?.glyph
                name: root.tile?.glyph ?? ""
                size: 20
                color: Theme.tileText
            }

            Image {
                anchors.centerIn: parent
                visible: root.tile?.glyph === ""
                width: 20
                height: 20
                sourceSize: Qt.size(40, 40)
                source: root.tile?.glyph === "" ? Apps.iconPath(root.tile.entry) : ""
            }
        }

        Column {
            anchors.left: square.right
            anchors.leftMargin: 12
            anchors.right: parent.right
            anchors.rightMargin: 11
            anchors.verticalCenter: parent.verticalCenter

            Label {
                width: parent.width
                text: root.tile?.name ?? ""
                font.pixelSize: 13
                font.weight: Font.DemiBold
            }

            Label {
                width: parent.width
                text: root.detail
                color: Theme.textMuted
                font.pixelSize: 11
            }
        }
    }

    ParallelAnimation {
        id: enter

        NumberAnimation {
            target: card
            property: "x"
            to: 0
            duration: root.moves ? Theme.ms(280) : 0
            easing.type: Easing.BezierSpline
            easing.bezierCurve: [0.1, 0.9, 0.2, 1, 1, 1]
        }
        NumberAnimation {
            target: card
            property: "opacity"
            to: 1
            duration: root.moves ? Theme.ms(280) : 0
        }
    }

    ParallelAnimation {
        id: leave

        NumberAnimation {
            target: card
            property: "x"
            to: 32
            duration: root.moves ? Theme.ms(280) : 0
        }
        NumberAnimation {
            target: card
            property: "opacity"
            to: 0
            duration: root.moves ? Theme.ms(280) : 0
        }
    }

    Timer {
        id: gone
        interval: 2600
        onTriggered: leave.restart()
    }
}
