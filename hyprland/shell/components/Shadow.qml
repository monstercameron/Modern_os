import QtQuick
import QtQuick.Effects
import qs.services

// The theme's shadow under a panel: the prototype's two layers for each level.
// Put it behind the panel it belongs to.
Item {
    id: root

    property Item target: parent
    property real radius: target?.radius ?? 0
    property string level: Theme.shadowLevel

    // [y, blur, alpha] for the near and the far layer.
    readonly property var layers: ({
            none: null,
            soft: [[1, 2, 0.18], [2, 8, 0.12]],
            medium: [[2, 6, 0.24], [8, 24, 0.2]],
            strong: [[4, 12, 0.32], [16, 48, 0.32]]
        })[level] ?? null

    anchors.fill: target
    visible: !!layers

    Repeater {
        model: root.layers ?? []

        RectangularShadow {
            required property var modelData

            anchors.fill: parent
            radius: root.radius
            offset.y: modelData[0]
            blur: modelData[1]
            color: Qt.rgba(0, 0, 0, modelData[2])
        }
    }
}
