import QtQuick
import qs.services

// The mark a click leaves: a growing ring, with a reticle (launch), a spark
// (control) or a second ring (menu).
Item {
    id: root

    property string kind: "launch"
    property real t: 0

    signal done

    readonly property real unit: (kind === "control" ? 30 : 48) / 48

    function eased(x) {
        return 1 - (1 - x) * (1 - x);
    }

    // As the prototype's: below full motion the mark stands still, fading when
    // reduced and only shown for a moment at none. The speed setting is not
    // applied to it.
    readonly property bool full: Theme.motion.level === "full"
    readonly property bool none: Theme.motion.level === "none"
    readonly property real fade: full ? 1 - eased(t) : none ? 1 : 0.9 * (1 - eased(t))

    Rectangle {
        readonly property real s: root.full ? 0.3 + 1.05 * root.eased(root.t) : 1

        anchors.centerIn: parent
        width: 28 * root.unit * s + 2 * s
        height: width
        radius: width / 2
        color: "transparent"
        border.color: "white"
        border.width: Math.max(1, 2 * root.unit * s)
        opacity: root.fade
    }

    Rectangle {
        readonly property real u: Math.max(0, (root.t * 360 - 80) / 280)
        readonly property real s: root.full ? 0.3 + 1.2 * root.eased(u) : 1

        visible: root.kind === "menu" && (u > 0 || !root.full)
        anchors.centerIn: parent
        width: 16 * root.unit * s + 2 * s
        height: width
        radius: width / 2
        color: "transparent"
        border.color: "white"
        border.width: Math.max(1, 2 * s)
        opacity: root.full ? 1 - root.eased(u) : root.fade
    }

    Item {
        visible: root.kind !== "menu"
        anchors.centerIn: parent
        scale: root.full ? 0.6 + ((root.kind === "control" ? 1.5 : 1.25) - 0.6) * root.eased(root.t) : 1
        rotation: root.kind === "control" ? 45 : 0
        opacity: root.fade

        Repeater {
            model: 4

            Rectangle {
                required property int index

                readonly property real middle: 17 * root.unit

                width: index < 2 ? 2 : 8 * root.unit
                height: index < 2 ? 8 * root.unit : 2
                x: (index === 2 ? -middle : index === 3 ? middle : 0) - width / 2
                y: (index === 0 ? -middle : index === 1 ? middle : 0) - height / 2
                color: "white"
            }
        }
    }

    NumberAnimation on t {
        from: 0
        to: 1
        duration: root.none ? 80 : 360
        onFinished: root.done()
    }
}
