import QtQuick
import Quickshell
import Quickshell.Bluetooth
import Quickshell.Services.Pipewire
import Quickshell.Services.UPower
import qs.services
import qs.components

// Wi-Fi, volume, battery and clock, as one button that opens quick settings and
// notifications. Each icon says more when the pointer rests on it.
Rectangle {
    id: root

    required property var barWindow

    readonly property var sink: Pipewire.defaultAudioSink
    readonly property var audio: sink?.audio ?? null
    readonly property var battery: UPower.displayDevice
    readonly property bool hasBattery: !!battery && battery.isLaptopBattery && battery.isPresent

    property string hint: ""

    implicitWidth: row.implicitWidth + 16
    implicitHeight: 28
    radius: Theme.radius.control
    color: press.containsMouse ? (press.pressed ? Theme.controlActive : Theme.controlHover) : Ui.panelOpen ? Theme.accentSoft : "transparent"

    Behavior on color {
        ColorAnimation {
            duration: Theme.ms(Theme.motion.fast)
        }
    }

    function duration(seconds) {
        const hours = Math.round(seconds / 3600);
        if (hours >= 1)
            return hours + (hours === 1 ? " hour" : " hours");
        const minutes = Math.max(1, Math.round(seconds / 60));
        return minutes + (minutes === 1 ? " minute" : " minutes");
    }

    function describe(what) {
        if (what === "wifi")
            return !Stats.link ? "Wi-Fi Off" : "Connected to " + (Stats.connection || Stats.iface);
        if (what === "volume")
            return !audio ? "No sound device" : "Volume: " + (audio.muted ? 0 : Math.round(audio.volume * 100)) + "% · " + (sink.description || sink.name);
        if (what === "battery") {
            const level = Math.round(battery.percentage * 100) + "%";
            const left = battery.state === UPowerDeviceState.Charging ? battery.timeToFull : battery.timeToEmpty;
            if (!left)
                return level;
            return level + " - About " + duration(left) + (battery.state === UPowerDeviceState.Charging ? " until full" : " remaining");
        }
        return "";
    }

    PwObjectTracker {
        objects: [root.sink]
    }

    SystemClock {
        id: clock
        precision: SystemClock.Minutes
    }

    // Over the icons, so that the whole button lights up wherever it is hovered;
    // the icon under the pointer is found by where it is.
    MouseArea {
        id: press
        function barStop() {
            Ui.togglePanel();
        }
        anchors.fill: parent
        z: 1
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: Ui.togglePanel()
        onPositionChanged: event => {
            const at = mapToItem(row, event.x, event.y);
            const icon = row.childAt(at.x, row.height / 2);
            root.hint = icon?.what ?? "";
        }
        onExited: root.hint = ""
        PressFeedback {}
    }

    component Status: Icon {
        property string what
        anchors.verticalCenter: parent.verticalCenter
        size: 18
        color: press.containsMouse ? Theme.text : Theme.textMuted
    }

    Row {
        id: row
        x: 8
        height: parent.height
        spacing: 12

        Status {
            what: "wifi"
            name: Stats.link === "wired" ? "ethernet-port" : Stats.link === "wifi" ? "wifi" : "wifi-off"
            opacity: Stats.link ? 1 : 0.6
        }

        Status {
            visible: !!Bluetooth.defaultAdapter?.enabled
            name: "bluetooth"
            size: 16
        }

        Status {
            visible: Ui.doNotDisturb
            name: "bell-off"
            size: 16
        }

        Status {
            what: "volume"
            name: !root.audio || root.audio.muted || root.audio.volume === 0 ? "volume-x" : "volume-2"
            opacity: !root.audio || root.audio.muted || root.audio.volume === 0 ? 0.4 : 1
        }

        Status {
            visible: root.hasBattery
            what: "battery"
            name: root.hasBattery && root.battery.state === UPowerDeviceState.Charging ? "battery-charging" : "battery"
            color: root.hasBattery && root.battery.percentage <= 0.15 ? Theme.danger : press.containsMouse ? Theme.text : Theme.textMuted
        }

        Label {
            anchors.verticalCenter: parent.verticalCenter
            text: Qt.formatDateTime(clock.date, "hh:mm AP")
            font.pixelSize: 14
            elide: Text.ElideNone
        }
    }

    // The card under the bar's right end.
    LazyLoader {
        active: root.hint !== "" && !Ui.panelOpen

        PopupWindow {
            visible: true
            color: "transparent"
            implicitWidth: card.width
            implicitHeight: card.height
            anchor.window: root.barWindow
            anchor.rect.x: root.barWindow.width - 8 - card.width
            anchor.rect.y: 44
            anchor.rect.width: 1
            anchor.rect.height: 1
            anchor.edges: Edges.Top | Edges.Left
            anchor.gravity: Edges.Bottom | Edges.Right
            mask: Region {}

            Rectangle {
                id: card
                width: text.implicitWidth + 26
                height: 38
                color: Theme.elevated
                border.color: Theme.border
                radius: Theme.radius.control

                Label {
                    id: text
                    anchors.centerIn: parent
                    text: root.hint ? root.describe(root.hint) : ""
                    font.pixelSize: 14
                }

                NumberAnimation on opacity {
                    from: 0
                    to: 1
                    duration: Theme.ms(200)
                }
            }
        }
    }
}
