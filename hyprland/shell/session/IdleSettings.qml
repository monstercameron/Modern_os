import QtQuick
import qs.services
import qs.components

// The rows for idling, on Settings' System page.
Column {
    id: root

    // Where the select lists are drawn (Settings' overlay item).
    property Item host

    width: parent ? parent.width : 0
    spacing: 12

    readonly property var minutes: [0, 60, 120, 180, 240, 300, 360, 600, 900, 1800, 3600]

    function words(seconds) {
        if (!seconds)
            return "Never";
        if (seconds % 60)
            return seconds + " seconds";
        const m = seconds / 60;
        return m === 60 ? "1 hour" : m === 1 ? "1 minute" : m + " minutes";
    }

    Label {
        height: 28
        verticalAlignment: Text.AlignVCenter
        text: "When Idle"
        font.pixelSize: 18
        font.weight: Font.Medium
    }

    Repeater {
        model: [
            {
                key: "idleDim",
                text: "Dim the screen after",
                value: SessionState.dimAfter
            },
            {
                key: "idleLock",
                text: "Lock after",
                value: SessionState.lockAfter
            },
            {
                key: "idleOff",
                text: "Turn the screen off after",
                value: SessionState.offAfter
            }
        ]

        Item {
            id: row
            required property var modelData

            width: root.width
            height: 32

            Label {
                anchors.verticalCenter: parent.verticalCenter
                text: row.modelData.text
                font.pixelSize: Prefs.compactMode ? 14 : 16
            }

            Select {
                readonly property var choices: root.minutes.includes(row.modelData.value) ? root.minutes : [row.modelData.value].concat(root.minutes)

                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                name: row.modelData.text
                textSize: 14
                host: root.host
                options: choices
                labels: choices.map(root.words)
                value: row.modelData.value
                onPicked: value => Prefs.set(row.modelData.key, value)
            }
        }
    }

    Row {
        spacing: 8

        Repeater {
            model: [
                {
                    text: "Lock now",
                    run: () => SessionState.lock()
                },
                {
                    text: "Power…",
                    run: () => SessionState.power()
                }
            ]

            Choice {
                id: button
                required property var modelData

                width: caption.implicitWidth + 32
                height: 32
                name: modelData.text
                onClicked: modelData.run()

                Label {
                    id: caption
                    anchors.centerIn: parent
                    text: button.modelData.text
                    color: button.ink
                    font.pixelSize: 14
                }
            }
        }
    }
}
