import QtQuick
import qs.services
import qs.components

// A centred panel over the app, for compose windows and confirmations.
// Escape or the cross closes it; Tab stays inside.
Item {
    id: root

    property bool open: false
    property string title
    default property alias content: body.data
    property alias footer: feet.data
    signal closed

    anchors.fill: parent
    visible: open
    z: 20

    // As in the prototype, the first stop is the cross.
    onOpenChanged: if (open)
        Qt.callLater(() => {
            cross.quiet = true;
            cross.forceActiveFocus();
        })

    function inside(item) {
        for (let at = item; at; at = at.parent)
            if (at === sheet)
                return true;
        return false;
    }

    Rectangle {
        anchors.fill: parent
        color: Theme.overlay
    }

    MouseArea {
        anchors.fill: parent
        hoverEnabled: true
        acceptedButtons: Qt.AllButtons
        onWheel: event => event.accepted = true
    }

    Rectangle {
        id: sheet
        anchors.centerIn: parent
        width: Math.min(448, parent.width - 32)
        height: column.height + 2
        color: Theme.surface
        border.color: Theme.border
        radius: Theme.radius.window
        focus: root.open

        Keys.onEscapePressed: root.closed()
        Keys.onTabPressed: event => go(true)
        Keys.onBacktabPressed: event => go(false)

        function go(forward) {
            const from = sheet.Window.activeFocusItem ?? sheet;
            let next = from.nextItemInFocusChain(forward);
            for (let n = 0; n < 200 && next && !root.inside(next); n++)
                next = next.nextItemInFocusChain(forward);
            next?.forceActiveFocus(Qt.TabFocusReason);
        }

        Column {
            id: column
            x: 1
            y: 1
            width: parent.width - 2

            Item {
                width: parent.width
                height: 34

                AText {
                    x: 12
                    anchors.verticalCenter: parent.verticalCenter
                    width: parent.width - 44
                    text: root.title
                    size: 12
                    font.weight: Font.DemiBold
                }
                AIcon {
                    id: cross
                    anchors.right: parent.right
                    anchors.rightMargin: 10
                    anchors.verticalCenter: parent.verticalCenter
                    icon: "x"
                    size: 13
                    pad: 2
                    opacity: 0.7
                    name: "Close"
                    onClicked: root.closed()
                }
                Rectangle {
                    anchors.bottom: parent.bottom
                    width: parent.width
                    height: 1
                    color: Theme.border
                }
            }

            Item {
                width: parent.width
                height: body.childrenRect.height + 24

                Item {
                    id: body
                    x: 12
                    y: 12
                    width: parent.width - 24
                    height: childrenRect.height
                }
            }

            Item {
                width: parent.width
                height: feet.children.length ? 49 : 0
                visible: feet.children.length > 0

                Rectangle {
                    width: parent.width
                    height: 1
                    color: Theme.border
                }
                Row {
                    id: feet
                    anchors.right: parent.right
                    anchors.rightMargin: 12
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 8
                }
            }
        }
    }
}
