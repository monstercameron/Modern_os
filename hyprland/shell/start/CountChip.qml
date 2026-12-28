import QtQuick
import qs.services
import qs.components

// How many notifications are unread, as Windows 8's tiles count them.
Rectangle {
    id: chip

    property int count
    // Mail's and Messages' chips give a little jump when something new arrives.
    property bool pulses
    property int counted

    visible: count > 0
    width: words.implicitWidth + 12
    height: 20
    radius: 4
    color: Qt.rgba(1, 1, 1, 0.3)

    onCountChanged: {
        if (pulses && count > counted && Theme.allows("badges"))
            pulse.restart();
        counted = count;
    }
    Component.onCompleted: counted = count

    ParallelAnimation {
        id: pulse

        SequentialAnimation {
            NumberAnimation {
                target: chip
                property: "scale"
                to: 1.3
                duration: 250
                easing.type: Easing.OutQuad
            }
            NumberAnimation {
                target: chip
                property: "scale"
                to: 1
                duration: 250
                easing.type: Easing.OutQuad
            }
        }
        SequentialAnimation {
            NumberAnimation {
                target: chip
                property: "rotation"
                to: 10
                duration: 167
            }
            NumberAnimation {
                target: chip
                property: "rotation"
                to: -10
                duration: 166
            }
            NumberAnimation {
                target: chip
                property: "rotation"
                to: 0
                duration: 167
            }
        }
    }

    Label {
        id: words
        anchors.centerIn: parent
        text: parent.count
        color: Theme.tileText
        font.pixelSize: 12
        elide: Text.ElideNone
    }
}
