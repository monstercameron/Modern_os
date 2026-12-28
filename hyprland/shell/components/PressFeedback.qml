import QtQuick
import qs.services

// The prototype's press (services/pressFeedback.js and press.css), as WinJS
// does it: the control shrinks 1 to 3px a side and takes a wash of its label's
// colour. Put it inside the control's MouseArea. Sliding off lets go, sliding
// back presses again, and a quick tap is still held long enough to see.
Item {
    id: root

    property MouseArea area: parent
    property Item target: area?.parent ?? null
    property color ink: target && target.ink !== undefined ? target.ink : Theme.text
    property real radius: target && target.radius !== undefined ? target.radius : 0
    property bool wash: true // off for round buttons, which draw their own
    property bool draggable: false // lets go once the pointer moves 4px

    property bool held: false
    property real since: 0
    property real depth: 1 // the scale of this press
    property point start
    readonly property bool moves: (Theme.motion.level ?? "full") === "full"
    readonly property bool down: area !== null && enabled && area.containsPress && (area.pressedButtons & Qt.LeftButton) !== 0

    property real amount: held ? depth : 1
    Behavior on amount {
        enabled: root.moves
        NumberAnimation {
            duration: Theme.ms(167)
            easing.type: Easing.BezierSpline
            easing.bezierCurve: [0.1, 0.9, 0.2, 1, 1, 1]
        }
    }

    property Scale squash: Scale {
        origin.x: (root.target?.width ?? 0) / 2
        origin.y: (root.target?.height ?? 0) / 2
        xScale: root.amount
        yScale: root.amount
    }

    // Never so far that the control shrinks out from under the pointer.
    function scaleFor(x, y) {
        const w = target.width;
        const h = target.height;
        if (!w || !h)
            return 1;
        const size = Math.max(w, h);
        const travel = Math.min(3, Math.max(1, size * 0.0125));
        const scale = Math.max(0.92, 1 - 2 * travel / size);
        if (x === undefined)
            return scale;
        const reach = Math.max((Math.abs(x - w / 2) + 0.5) / (w / 2), (Math.abs(y - h / 2) + 0.5) / (h / 2));
        return Math.max(scale, Math.min(1, reach));
    }

    function press(x, y) {
        if (!target)
            return;
        hold.stop();
        depth = moves ? scaleFor(x, y) : 1;
        since = Date.now();
        held = true;
    }

    function release() {
        const wait = Theme.ms(90) - (Date.now() - since);
        if (wait > 0) {
            hold.interval = wait;
            hold.restart();
        } else {
            held = false;
        }
    }

    // A press from the keyboard.
    function tap() {
        press();
        release();
    }

    onDownChanged: {
        if (down) {
            const at = area.mapToItem(target, area.mouseX, area.mouseY);
            start = Qt.point(at.x, at.y);
            press(at.x, at.y);
        } else if (area.pressed) {
            hold.stop();
            held = false;
        } else if (held) {
            release();
        }
    }

    Timer {
        id: hold
        onTriggered: root.held = false
    }

    Connections {
        target: root.draggable ? root.area : null
        function onPositionChanged(mouse) {
            if (!root.held || !root.area.pressed)
                return;
            const at = root.area.mapToItem(root.target, mouse.x, mouse.y);
            if (Math.hypot(at.x - root.start.x, at.y - root.start.y) > 4)
                root.held = false;
        }
    }

    Rectangle {
        visible: root.wash && root.held
        x: -(root.area?.x ?? 0)
        y: -(root.area?.y ?? 0)
        width: root.target?.width ?? 0
        height: root.target?.height ?? 0
        radius: root.radius
        color: Theme.alpha(root.ink, 0.14)
    }

    Component.onCompleted: {
        if (!target)
            return;
        const list = [];
        for (let i = 0; i < target.transform.length; i++)
            list.push(target.transform[i]);
        list.push(squash);
        target.transform = list;
    }
}
