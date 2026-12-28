import QtQuick
import QtQuick.Shapes
import qs.services

// A dashed place in the accent, where something carried would go. It glides from
// one to the next.
Item {
    id: zone

    property var box: null
    // Kept while hidden, so the next showing does not fly in from nowhere.
    property rect held

    onBoxChanged: if (box) held = box

    visible: !!box
    x: held.x
    y: held.y
    width: held.width
    height: held.height

    Behavior on x {
        enabled: zone.visible
        NumberAnimation {
            duration: Theme.ms(160)
            easing.type: Easing.OutQuad
        }
    }
    Behavior on y {
        enabled: zone.visible
        NumberAnimation {
            duration: Theme.ms(160)
            easing.type: Easing.OutQuad
        }
    }
    Behavior on width {
        enabled: zone.visible
        NumberAnimation {
            duration: Theme.ms(160)
            easing.type: Easing.OutQuad
        }
    }
    Behavior on height {
        enabled: zone.visible
        NumberAnimation {
            duration: Theme.ms(160)
            easing.type: Easing.OutQuad
        }
    }

    Shape {
        anchors.fill: parent

        ShapePath {
            strokeColor: Theme.accent
            strokeWidth: 2
            strokeStyle: ShapePath.DashLine
            dashPattern: [3, 2]
            capStyle: ShapePath.FlatCap
            fillColor: Theme.accentSoft

            PathRectangle {
                x: 1
                y: 1
                width: Math.max(0, zone.width - 2)
                height: Math.max(0, zone.height - 2)
                radius: Theme.radius.window
            }
        }
    }
}
