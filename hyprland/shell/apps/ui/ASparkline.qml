import QtQuick
import QtQuick.Shapes
import qs.services

// A compact line chart over whatever range its values span.
Item {
    id: root

    property var values: []
    property string tone: "accent"
    property color color: tone === "danger" ? Theme.danger : tone === "success" ? Theme.success : Theme.accent
    property bool filled: true

    width: parent ? parent.width : 0
    implicitHeight: 40

    readonly property var points: {
        if (!values || values.length < 2)
            return [];
        const min = Math.min(...values);
        const span = Math.max(1e-6, Math.max(...values) - min);
        return values.map((v, i) => Qt.point(i / (values.length - 1) * width, height - (v - min) / span * (height - 4) - 2));
    }

    Shape {
        anchors.fill: parent
        preferredRendererType: Shape.CurveRenderer
        visible: root.points.length > 1

        ShapePath {
            strokeWidth: -1
            fillColor: root.filled ? Theme.alpha(root.color, 0.14) : "transparent"

            PathPolyline {
                path: root.points.length ? [Qt.point(0, root.height)].concat(root.points, [Qt.point(root.width, root.height), Qt.point(0, root.height)]) : []
            }
        }
        ShapePath {
            strokeColor: root.color
            strokeWidth: 1.5
            fillColor: "transparent"

            PathPolyline {
                path: root.points
            }
        }
    }
}
