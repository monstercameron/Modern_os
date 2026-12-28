import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.components

// The notification centre: a column on the right over a dimmed desktop, with
// quick settings and whatever is playing at its foot.
PanelWindow {
    id: win

    readonly property bool open: Ui.panelOpen
    property real now: Date.now()

    // "2m", "3h", "yesterday": short enough to sit beside a title.
    function ago(at) {
        const seconds = Math.max(0, Math.round((now - at) / 1000));
        if (seconds < 45)
            return "now";
        const minutes = Math.round(seconds / 60);
        if (minutes < 60)
            return minutes + "m";
        const hours = Math.round(minutes / 60);
        if (hours < 24)
            return hours + "h";
        const days = Math.round(hours / 24);
        return days === 1 ? "yesterday" : days + "d";
    }

    screen: Desktop.screenNamed(Desktop.focusedMonitor?.name)
    visible: open || slide.value > 0.002
    color: "transparent"
    WlrLayershell.namespace: "modern-panel"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    mask: open ? null : nothing
    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }

    onOpenChanged: {
        if (!open)
            return;
        now = Date.now();
        strip.refresh();
        panel.forceActiveFocus();
    }

    Region {
        id: nothing
    }

    Spring {
        id: slide
        to: win.open ? 1 : 0
        stiffness: 400
        damping: 30
        mass: 0.8
    }

    Timer {
        interval: 30000
        repeat: true
        running: win.open
        onTriggered: win.now = Date.now()
    }

    Rectangle {
        anchors.fill: parent
        color: Theme.overlay
        opacity: win.open ? 1 : 0

        Behavior on opacity {
            NumberAnimation {
                duration: Theme.ms(Theme.motion.fast)
                easing.type: Easing.OutQuad
            }
        }

        MouseArea {
            anchors.fill: parent
            acceptedButtons: Qt.AllButtons
            onPressed: Ui.panelOpen = false
        }
    }

    Item {
        id: holder
        width: Math.min(400, win.width)
        height: win.height
        x: win.width - width * slide.value

        Shadow {
            target: panel
        }

        Rectangle {
            id: panel
            anchors.fill: parent
            color: Theme.surface
            focus: true

            Keys.onEscapePressed: Ui.panelOpen = false

            // Presses on the panel stay on it.
            MouseArea {
                anchors.fill: parent
                acceptedButtons: Qt.AllButtons
                onPressed: panel.forceActiveFocus()
            }

            Rectangle {
                width: 1
                height: parent.height
                color: Theme.border
                z: 2
            }

            Rectangle {
                id: header
                x: 1
                width: parent.width - 1
                height: 48
                color: Theme.surfaceAlt

                Rectangle {
                    anchors.bottom: parent.bottom
                    width: parent.width
                    height: 1
                    color: Theme.chromeBorder
                }

                Icon {
                    id: bell
                    x: 12
                    anchors.verticalCenter: parent.verticalCenter
                    name: "bell"
                    size: 15
                }

                Label {
                    id: heading
                    anchors.left: bell.right
                    anchors.leftMargin: 8
                    anchors.verticalCenter: bell.verticalCenter
                    text: "Notifications"
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                    elide: Text.ElideNone
                }

                Rectangle {
                    anchors.left: heading.right
                    anchors.leftMargin: 8
                    anchors.verticalCenter: bell.verticalCenter
                    visible: Notifications.unread > 0
                    width: unreadCount.implicitWidth + 12
                    height: 17
                    radius: Theme.radius.control
                    color: Theme.accent

                    Label {
                        id: unreadCount
                        anchors.centerIn: parent
                        text: Notifications.unread
                        font.pixelSize: 10
                        font.weight: Font.DemiBold
                        color: Theme.accentText
                        elide: Text.ElideNone
                    }
                }

                Row {
                    anchors.right: parent.right
                    anchors.rightMargin: 6
                    anchors.verticalCenter: bell.verticalCenter
                    spacing: 2

                    IconButton {
                        visible: Notifications.history.length > 0
                        enabled: Notifications.unread > 0
                        size: 28
                        iconSize: 14
                        icon: "check"
                        tip: "Mark all as read"
                        activeFocusOnTab: true
                        Keys.onReturnPressed: clicked()
                        onClicked: Notifications.markAll()
                    }

                    IconButton {
                        visible: Notifications.history.length > 0
                        size: 28
                        iconSize: 14
                        icon: "trash-2"
                        tip: "Clear all"
                        activeFocusOnTab: true
                        Keys.onReturnPressed: clicked()
                        onClicked: Notifications.clear()
                    }

                    IconButton {
                        size: 28
                        iconSize: 14
                        icon: "x"
                        tip: "Close notifications"
                        activeFocusOnTab: true
                        Keys.onReturnPressed: clicked()
                        onClicked: Ui.panelOpen = false
                    }
                }
            }

            // The demo's switch for its made-up notifications: on for as long
            // as Settings has them off.
            Item {
                id: pause
                readonly property bool paused: !Prefs.demoNotifications

                function flip() {
                    Prefs.set("demoNotifications", paused);
                }

                x: 1
                y: header.height
                width: parent.width - 1
                height: 36
                activeFocusOnTab: true
                Accessible.role: Accessible.CheckBox
                Accessible.name: "Pause demo notifications"
                Accessible.checked: paused
                Keys.onReturnPressed: flip()
                Keys.onSpacePressed: flip()

                Label {
                    x: 16
                    height: 35
                    verticalAlignment: Text.AlignVCenter
                    text: "Pause demo notifications"
                    elide: Text.ElideNone
                }

                Rectangle {
                    x: parent.width - 48
                    y: 10
                    width: 32
                    height: 16
                    color: pause.paused ? Theme.accent : "transparent"
                    border.width: 1
                    border.color: pause.paused ? Theme.accent : Theme.textMuted

                    Behavior on color {
                        ColorAnimation {
                            duration: Theme.ms(Theme.motion.fast)
                        }
                    }

                    Rectangle {
                        x: pause.paused ? 19 : 3
                        y: 3
                        width: 10
                        height: 10
                        color: pause.paused ? Theme.accentText : Theme.textMuted
                    }
                }

                Rectangle {
                    anchors.bottom: parent.bottom
                    width: parent.width
                    height: 1
                    color: Theme.border
                }

                MouseArea {
                    anchors.fill: parent
                    cursorShape: Qt.PointingHandCursor
                    onClicked: pause.flip()
                    PressFeedback {}
                }

                FocusRing {}
            }

            Flickable {
                id: list
                x: 1
                y: header.height + pause.height
                width: parent.width - 1
                height: parent.height - y - foot.height
                contentWidth: width
                contentHeight: sections.height
                boundsBehavior: Flickable.StopAtBounds
                acceptedButtons: Qt.NoButton
                clip: true

                Column {
                    id: sections
                    width: list.width

                    Repeater {
                        // Keyed by app, so a group stays put as it changes.
                        model: ScriptModel {
                            values: Notifications.groups.map(g => g.app)
                        }

                        Column {
                            id: section
                            required property string modelData
                            readonly property var group: Notifications.groups.find(g => g.app === modelData) ?? null
                            readonly property var items: group?.items ?? []
                            readonly property bool folded: !!Notifications.collapsed[modelData]
                            readonly property bool fresh: items.some(n => n.unread)

                            width: sections.width

                            Item {
                                width: parent.width
                                height: 36

                                HoverHandler {
                                    id: headHover
                                }

                                Item {
                                    id: fold
                                    x: 16
                                    width: parent.width - 32 - 40
                                    height: parent.height
                                    activeFocusOnTab: true
                                    Keys.onReturnPressed: Notifications.fold(section.modelData)
                                    Keys.onSpacePressed: Notifications.fold(section.modelData)

                                    Row {
                                        anchors.verticalCenter: parent.verticalCenter
                                        spacing: 8

                                        Icon {
                                            anchors.verticalCenter: parent.verticalCenter
                                            visible: !!section.items[0]?.glyph || !section.items[0]?.icon
                                            name: section.items[0]?.glyph || "info"
                                            size: 13
                                            color: section.fresh ? Theme.accent : Theme.textMuted
                                        }

                                        Image {
                                            anchors.verticalCenter: parent.verticalCenter
                                            visible: !section.items[0]?.glyph && !!section.items[0]?.icon
                                            width: 13
                                            height: 13
                                            sourceSize: Qt.size(26, 26)
                                            source: visible ? section.items[0].icon : ""
                                        }

                                        Label {
                                            anchors.verticalCenter: parent.verticalCenter
                                            width: Math.min(implicitWidth, 220)
                                            text: section.modelData
                                            font.pixelSize: 11
                                            font.weight: Font.DemiBold
                                            font.capitalization: Font.AllUppercase
                                            font.letterSpacing: 0.3
                                            color: Theme.textMuted
                                        }

                                        Label {
                                            anchors.verticalCenter: parent.verticalCenter
                                            text: section.items.length
                                            font.pixelSize: 10
                                            color: Theme.textMuted
                                            elide: Text.ElideNone
                                        }

                                        Icon {
                                            anchors.verticalCenter: parent.verticalCenter
                                            name: "chevron-down"
                                            size: 12
                                            color: Theme.textMuted
                                            rotation: section.folded ? -90 : 0

                                            Behavior on rotation {
                                                NumberAnimation {
                                                    duration: Theme.ms(Theme.motion.fast)
                                                }
                                            }
                                        }
                                    }

                                    MouseArea {
                                        anchors.fill: parent
                                        cursorShape: Qt.PointingHandCursor
                                        onClicked: Notifications.fold(section.modelData)
                                        PressFeedback {}
                                    }

                                    FocusRing {}
                                }

                                Item {
                                    anchors.right: parent.right
                                    anchors.rightMargin: 16
                                    anchors.verticalCenter: parent.verticalCenter
                                    width: wipe.implicitWidth + 12
                                    height: 20
                                    opacity: headHover.hovered || activeFocus ? 1 : 0
                                    activeFocusOnTab: true
                                    Keys.onReturnPressed: Notifications.dropApp(section.modelData)

                                    Label {
                                        id: wipe
                                        anchors.centerIn: parent
                                        text: "Clear"
                                        font.pixelSize: 10
                                        color: Theme.textMuted
                                        elide: Text.ElideNone
                                    }

                                    MouseArea {
                                        anchors.fill: parent
                                        cursorShape: Qt.PointingHandCursor
                                        onClicked: Notifications.dropApp(section.modelData)
                                        PressFeedback {}
                                    }

                                    FocusRing {}
                                }
                            }

                            Item {
                                width: parent.width
                                height: section.folded ? 0 : rows.height
                                opacity: section.folded ? 0 : 1
                                visible: height > 0
                                clip: true

                                Behavior on height {
                                    NumberAnimation {
                                        duration: Theme.ms(Theme.motion.fast)
                                        easing.type: Easing.OutQuad
                                    }
                                }

                                Behavior on opacity {
                                    NumberAnimation {
                                        duration: Theme.ms(Theme.motion.fast)
                                    }
                                }

                                Column {
                                    id: rows
                                    width: parent.width

                                    Repeater {
                                        model: ScriptModel {
                                            values: section.items.map(n => n.key)
                                        }

                                        Rectangle {
                                            id: row
                                            required property int modelData
                                            readonly property var n: section.items.find(i => i.key === modelData) ?? null

                                            width: rows.width
                                            height: words.height + 20
                                            color: n?.unread ? Theme.accentSoft : rowHover.hovered ? Theme.surfaceAlt : "transparent"

                                            HoverHandler {
                                                id: rowHover
                                            }

                                            Rectangle {
                                                visible: !!row.n?.unread
                                                width: 2
                                                height: parent.height
                                                color: Theme.accent
                                            }

                                            Item {
                                                id: words
                                                x: 16
                                                y: 10
                                                width: parent.width - 32 - 28
                                                height: 18 + (body.visible ? body.implicitHeight + 2 : 0)
                                                activeFocusOnTab: true
                                                Keys.onReturnPressed: Notifications.open(row.n)

                                                Label {
                                                    width: parent.width - when.implicitWidth - 8
                                                    height: 18
                                                    verticalAlignment: Text.AlignVCenter
                                                    text: row.n?.title ?? ""
                                                    font.weight: Font.Medium
                                                }

                                                Label {
                                                    id: when
                                                    anchors.right: parent.right
                                                    height: 18
                                                    verticalAlignment: Text.AlignVCenter
                                                    text: row.n ? win.ago(row.n.at) : ""
                                                    font.pixelSize: 10
                                                    color: Theme.textMuted
                                                    elide: Text.ElideNone
                                                }

                                                Label {
                                                    id: body
                                                    y: 20
                                                    width: parent.width
                                                    visible: text !== ""
                                                    text: row.n?.message ? Prefs.showPreviews ? row.n.message : "Preview hidden" : ""
                                                    wrapMode: Text.WrapAtWordBoundaryOrAnywhere
                                                    maximumLineCount: 2
                                                    lineHeight: 16.5
                                                    lineHeightMode: Text.FixedHeight
                                                    color: Theme.textMuted
                                                }

                                                MouseArea {
                                                    anchors.fill: parent
                                                    cursorShape: Qt.PointingHandCursor
                                                    onClicked: Notifications.open(row.n)
                                                    PressFeedback {}
                                                }

                                                FocusRing {}
                                            }

                                            Item {
                                                x: parent.width - 32
                                                y: 10
                                                width: 16
                                                height: 16
                                                opacity: rowHover.hovered || activeFocus ? 1 : 0
                                                activeFocusOnTab: true
                                                Keys.onReturnPressed: Notifications.drop(row.modelData)

                                                Icon {
                                                    anchors.centerIn: parent
                                                    name: "x"
                                                    size: 12
                                                    color: Theme.textMuted
                                                }

                                                MouseArea {
                                                    anchors.fill: parent
                                                    anchors.margins: -4
                                                    cursorShape: Qt.PointingHandCursor
                                                    onClicked: Notifications.drop(row.modelData)
                                                    PressFeedback {}
                                                }

                                                FocusRing {}
                                            }
                                        }
                                    }
                                }
                            }

                            Rectangle {
                                width: parent.width
                                height: 1
                                color: Theme.border
                            }
                        }
                    }
                }
            }

            Column {
                anchors.horizontalCenter: list.horizontalCenter
                anchors.verticalCenter: list.verticalCenter
                visible: Notifications.history.length === 0

                Icon {
                    anchors.horizontalCenter: parent.horizontalCenter
                    name: "bell-off"
                    size: 28
                    color: Theme.textMuted
                    opacity: 0.4
                }

                Item {
                    width: 1
                    height: 12
                }

                Label {
                    anchors.horizontalCenter: parent.horizontalCenter
                    text: "Nothing new"
                    font.pixelSize: 13
                    font.weight: Font.Medium
                    elide: Text.ElideNone
                }

                Item {
                    width: 1
                    height: 2
                }

                Label {
                    anchors.horizontalCenter: parent.horizontalCenter
                    text: "Notifications from your apps land here."
                    color: Theme.textMuted
                    elide: Text.ElideNone
                }
            }

            Column {
                id: foot
                x: 1
                anchors.bottom: parent.bottom
                width: parent.width - 1

                Rectangle {
                    width: parent.width
                    height: 1
                    color: Theme.border
                }

                NowPlaying {
                    width: parent.width
                }

                QuickStrip {
                    id: strip
                    width: parent.width
                }
            }
        }
    }

    component FocusRing: Rectangle {
        anchors.fill: parent
        visible: parent.activeFocus
        color: "transparent"
        border.color: Theme.focusRing
        border.width: 2
    }
}
