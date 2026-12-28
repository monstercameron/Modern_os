import QtQuick
import QtQuick.Effects
import Quickshell
import qs.services
import qs.components

// A snapshot placed on a desktop, as a window: its name, a picture of the
// desktop inside, and the press that goes in (the prototype's SnapshotTile).
FloatingWindow {
    id: win

    required property int roomId
    required property string name
    // Hidden ones count too, as in the prototype.
    readonly property int count: Desktop.windows.filter(w => Desktop.home(w) === roomId).length
    readonly property var window: Desktop.windows.find(w => w.class === "org.quickshell" && w.title === name) ?? null
    readonly property var screenArea: Desktop.focusedMonitor ? Layouts.area() : null
    readonly property real aspect: screenArea ? screenArea.w / screenArea.h : 16 / 9

    readonly property string address: window?.address ?? ""
    onAddressChanged: {
        if (!address)
            return;
        Desktop.lua("modern.bare('" + address + "')");
        if (Rooms.fresh === roomId)
            take.start();
    }

    // Closing the start screen hands focus back to whatever had it before.
    Timer {
        id: take
        interval: 150
        onTriggered: {
            Rooms.fresh = 0;
            Desktop.act("raise", win.address);
        }
    }

    title: name
    implicitWidth: 640
    implicitHeight: 440
    color: Theme.surface
    onClosed: Rooms.remove(roomId)

    Rectangle {
        id: header
        width: parent.width
        height: 40
        color: Theme.surfaceAlt

        Rectangle {
            anchors.bottom: parent.bottom
            width: parent.width
            height: 1
            color: Theme.chromeBorder
        }

        // The prototype's header: 3px down, a 16px line over a 14px one. Its
        // window's border is drawn over the first pixel; ours is outside.
        Column {
            x: 12
            y: 6
            width: parent.width - open.width - 40

            Label {
                width: parent.width
                height: 16
                verticalAlignment: Text.AlignVCenter
                text: win.name
                font.pixelSize: 13
                font.weight: Font.DemiBold
            }

            Label {
                width: parent.width
                height: 14
                verticalAlignment: Text.AlignVCenter
                text: "Snapshot · " + win.count + (win.count === 1 ? " window" : " windows")
                font.pixelSize: 11
                color: Theme.textMuted
            }
        }

        Choice {
            id: open
            anchors.right: parent.right
            anchors.rightMargin: 6
            y: 7
            width: label.width + 22
            height: 28
            chosen: true
            name: "Open " + win.name
            onClicked: Rooms.enter(win.roomId)

            Row {
                id: label
                anchors.centerIn: parent
                spacing: 6

                Icon {
                    anchors.verticalCenter: parent.verticalCenter
                    name: "maximize-2"
                    size: 13
                    color: Theme.accentText
                }

                Label {
                    text: "Open"
                    color: Theme.accentText
                    font.weight: Font.Medium
                }
            }
        }
    }

    Item {
        y: 40
        width: parent.width
        height: parent.height - 40

        RectangularShadow {
            anchors.fill: picture
            offset.y: 6
            blur: 18
            color: Qt.rgba(0, 0, 0, 0.28)
        }

        SnapshotPicture {
            id: picture
            anchors.centerIn: parent
            width: Math.max(1, Math.min(parent.width - 20, (parent.height - 20) * win.aspect))
            height: width / win.aspect
            roomId: win.roomId
            pulsing: win.window?.workspace.id === Desktop.workspace
        }

        Rectangle {
            anchors.fill: picture
            anchors.margins: -1
            color: "transparent"
            border.color: Theme.border
        }

        // The whole picture is the way in.
        MouseArea {
            id: press
            anchors.fill: parent
            hoverEnabled: true
            acceptedButtons: Qt.LeftButton | Qt.RightButton
            cursorShape: Qt.PointingHandCursor
            onClicked: event => {
                if (event.button === Qt.LeftButton) {
                    Rooms.enter(win.roomId);
                    return;
                }
                const at = mapToItem(null, event.x, event.y);
                if (win.window)
                    Frames.menu(win.window.address, win.window.at[0] + at.x, win.window.at[1] + at.y);
            }
            PressFeedback {}
        }

        Rectangle {
            anchors.fill: parent
            visible: press.containsMouse
            color: "transparent"
            border.color: Theme.accent
            border.width: 3
        }
    }
}
