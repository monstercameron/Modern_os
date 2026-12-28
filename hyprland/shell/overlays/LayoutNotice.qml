import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.components

// What just happened to a layout, with a way back where there is one. It stays
// seven seconds, or as long as the pointer is on it.
PanelWindow {
    id: win

    readonly property var notice: Layouts.notice

    screen: Desktop.screenNamed(Desktop.focusedMonitor?.name)
    visible: !!notice
    color: "transparent"
    implicitWidth: card.width + 80
    implicitHeight: card.height + 56
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.namespace: "modern-layout-notice"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
    anchors.bottom: true
    mask: Region {
        item: card
    }

    Timer {
        id: expiry
        interval: 7000
        running: !!win.notice && !hover.hovered
        onTriggered: Layouts.notice = null
    }

    onNoticeChanged: {
        if (notice)
            expiry.restart();
    }

    Shadow {
        target: card
    }

    Rectangle {
        id: card
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: parent.bottom
        anchors.bottomMargin: 16
        width: row.width + 26
        // A line of 12px text is 18 high in the prototype, button or not.
        height: Math.max(row.height, 18) + 18
        color: Theme.elevated
        border.color: Theme.border
        radius: Theme.radius.window

        HoverHandler {
            id: hover
        }

        Row {
            id: row
            anchors.centerIn: parent
            spacing: 12

            Label {
                anchors.verticalCenter: parent.verticalCenter
                text: win.notice?.text ?? ""
            }

            Choice {
                visible: !!win.notice?.undo
                width: undo.implicitWidth + 18
                height: 26
                name: "Undo"
                onClicked: {
                    const back = win.notice.undo;
                    Layouts.notice = null;
                    back();
                }

                Label {
                    id: undo
                    anchors.centerIn: parent
                    text: "Undo"
                    color: Theme.accentInk
                    font.weight: Font.DemiBold
                }
            }
        }
    }
}
