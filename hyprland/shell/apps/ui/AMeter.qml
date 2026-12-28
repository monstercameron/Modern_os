import QtQuick
import qs.services

Rectangle {
    id: root

    property real value: 0
    property real max: 100
    property string tone: "accent"

    width: parent ? parent.width : 0
    height: 6
    color: Theme.surfaceAlt
    radius: Theme.radius.control
    clip: true

    Rectangle {
        height: parent.height
        width: parent.width * Math.max(0, Math.min(1, root.value / (root.max || 1)))
        color: root.tone === "danger" ? Theme.danger : root.tone === "success" ? Theme.success : Theme.accent

        Behavior on width {
            NumberAnimation {
                duration: Theme.ms(Theme.motion.normal)
            }
        }
    }
}
