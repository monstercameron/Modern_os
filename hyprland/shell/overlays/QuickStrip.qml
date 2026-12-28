import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Bluetooth
import Quickshell.Services.Pipewire
import Quickshell.Services.UPower
import qs.services
import qs.components

// Quick settings at the foot of the panel: four toggles, two sliders and the
// battery. Everything here is the machine's own state.
Item {
    id: root

    readonly property var sink: Pipewire.defaultAudioSink
    readonly property var audio: sink?.audio ?? null
    readonly property var battery: UPower.displayDevice
    readonly property bool hasBattery: !!battery && battery.isLaptopBattery && battery.isPresent
    readonly property var adapter: Bluetooth.defaultAdapter
    readonly property var settingsApp: Apps.settingsTile
    // "enabled", "disabled" or "" where NetworkManager is not about.
    property string wifi: ""
    property real brightness: -1

    function refresh() {
        probe.running = true;
    }

    implicitHeight: column.height + 24

    PwObjectTracker {
        objects: [root.sink]
    }

    Process {
        id: probe
        command: ["sh", "-c", "echo \"wifi=$(nmcli radio wifi 2>/dev/null)\"; for d in /sys/class/backlight/*; do [ -r \"$d/brightness\" ] && command -v brightnessctl >/dev/null && { echo \"light=$(cat \"$d/brightness\") $(cat \"$d/max_brightness\")\"; break; }; done; true"]
        stdout: StdioCollector {
            onStreamFinished: {
                for (const line of this.text.split("\n")) {
                    if (line.startsWith("wifi="))
                        root.wifi = line.slice(5).trim();
                    if (line.startsWith("light=")) {
                        const [now, max] = line.slice(6).split(" ").map(Number);
                        root.brightness = max > 0 ? Math.round(now / max * 100) : -1;
                    }
                }
            }
        }
    }

    Timer {
        id: recheck
        interval: 700
        onTriggered: root.refresh()
    }

    Column {
        id: column
        x: 12
        y: 12
        width: parent.width - 24
        spacing: 12

        Row {
            spacing: 6

            Toggle {
                icon: root.wifi === "disabled" ? "wifi-off" : "wifi"
                text: "Wi-Fi"
                enabled: root.wifi !== ""
                chosen: root.wifi === "enabled"
                onClicked: {
                    const next = root.wifi === "enabled" ? "off" : "on";
                    Quickshell.execDetached(["nmcli", "radio", "wifi", next]);
                    root.wifi = next === "on" ? "enabled" : "disabled";
                    recheck.restart();
                }
            }

            Toggle {
                icon: "bluetooth"
                text: "Bluetooth"
                enabled: !!root.adapter
                chosen: !!root.adapter?.enabled
                onClicked: root.adapter.enabled = !root.adapter.enabled
            }

            Toggle {
                icon: Theme.preset === "dark" ? "moon" : "sun"
                text: "Dark mode"
                chosen: Theme.preset === "dark"
                onClicked: Theme.setPreset(Theme.preset === "dark" ? "light" : "dark")
            }

            Toggle {
                icon: Ui.doNotDisturb ? "bell-off" : "bell"
                text: "Do not disturb"
                chosen: Ui.doNotDisturb
                onClicked: Prefs.set("doNotDisturb", !Prefs.doNotDisturb)
            }
        }

        Level {
            icon: !root.audio || root.audio.muted || root.audio.volume === 0 ? "volume-x" : "volume-2"
            name: "Volume"
            available: !!root.audio
            value: root.audio ? Math.round(root.audio.volume * 100) : 0
            onMoved: value => {
                root.audio.muted = false;
                root.audio.volume = value / 100;
            }
        }

        Level {
            icon: "sun"
            name: "Brightness"
            available: root.brightness >= 0
            value: Math.max(0, root.brightness)
            onMoved: value => {
                // Never all the way to black.
                const next = Math.max(1, value);
                root.brightness = next;
                Quickshell.execDetached(["brightnessctl", "-q", "set", next + "%"]);
            }
        }

        Item {
            width: parent.width
            height: 22
            visible: root.hasBattery || !!root.settingsApp

            Icon {
                id: cell
                visible: root.hasBattery
                anchors.verticalCenter: parent.verticalCenter
                name: root.hasBattery && root.battery.state === UPowerDeviceState.Charging ? "battery-charging" : "battery"
                size: 13
                color: Theme.textMuted
            }

            Rectangle {
                visible: root.hasBattery
                anchors.left: cell.right
                anchors.leftMargin: 8
                anchors.right: share.left
                anchors.rightMargin: 8
                anchors.verticalCenter: parent.verticalCenter
                height: 4
                radius: Theme.radius.control
                color: Theme.border

                Rectangle {
                    width: parent.width * (root.hasBattery ? root.battery.percentage : 0)
                    height: parent.height
                    radius: parent.radius
                    color: Theme.success
                }
            }

            Label {
                id: share
                visible: root.hasBattery
                anchors.right: gear.visible ? gear.left : parent.right
                anchors.rightMargin: 8
                anchors.verticalCenter: parent.verticalCenter
                text: root.hasBattery ? Math.round(root.battery.percentage * 100) + "%" : ""
                font.pixelSize: 10
                color: Theme.textMuted
                elide: Text.ElideNone
            }

            Item {
                id: gear
                visible: !!root.settingsApp
                anchors.right: parent.right
                width: 25
                height: 22
                activeFocusOnTab: true
                Keys.onReturnPressed: gearArea.clicked(null)

                Icon {
                    anchors.centerIn: parent
                    name: "settings-2"
                    size: 13
                    color: gearArea.containsMouse || gear.activeFocus ? Theme.text : Theme.textMuted
                }

                MouseArea {
                    id: gearArea
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: {
                        Apps.launch(root.settingsApp);
                        Ui.closePopovers();
                    }
                    PressFeedback {}
                }

                Tooltip {
                    target: gear
                    text: "Open Settings"
                    shown: gearArea.containsMouse
                }
            }
        }
    }

    component Toggle: Choice {
        id: toggle
        property string icon
        property string text

        width: (column.width - 18) / 4
        height: 46
        opacity: enabled ? 1 : 0.4
        name: text

        Icon {
            anchors.horizontalCenter: parent.horizontalCenter
            y: 9
            name: toggle.icon
            size: 15
            color: toggle.ink
        }

        Label {
            x: 4
            y: 28
            width: parent.width - 8
            height: 10
            horizontalAlignment: Text.AlignHCenter
            verticalAlignment: Text.AlignVCenter
            text: toggle.text
            font.pixelSize: 9
            font.weight: Font.Medium
            color: toggle.ink
        }
    }

    component Level: Item {
        id: level
        property string icon
        property string name
        property real value
        property bool available

        signal moved(real value)

        width: column.width
        height: 15

        Icon {
            anchors.verticalCenter: parent.verticalCenter
            name: level.icon
            size: 13
            color: Theme.textMuted
        }

        Slider {
            x: 23
            width: parent.width - x - 38
            name: level.name
            enabled: level.available
            value: level.value
            onMoved: value => level.moved(value)
        }

        Label {
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            text: level.available ? level.value : "–"
            font.pixelSize: 10
            color: Theme.textMuted
            elide: Text.ElideNone
        }
    }
}
