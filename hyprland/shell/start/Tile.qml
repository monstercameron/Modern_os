import QtQuick
import QtQuick.Effects
import QtQuick.Shapes
import Quickshell
import qs.services
import qs.components
import qs.apps.tiles

// A tile's frame: colour, light from the top, tilt toward the pointer, the
// push-in of a press, the turnstile swing and what a pointer or the keyboard
// can do with it. What it shows is its face.
Item {
    id: root

    required property var tile
    required property var live
    property var windows: []
    property bool focused: false
    property bool dragging: false
    property bool editing: false
    property string size: "1x1"
    // Where the board's left edge is from the tile's, and how far off the camera
    // sits: the turnstile's hinge.
    property real hingeX: 0
    property real camera: 1200

    property real turn: 0
    property real shade: 1

    signal opened(bool keep)
    signal openedFloating
    signal controlClaimed
    signal menuAsked(real x, real y)
    signal act(string op, string address)
    signal resized(string size)
    signal doneEditing
    signal dragStarted(real x, real y)
    signal dragMoved(real x, real y)
    signal dropped(real x, real y)
    // Press and hold: the tile is lifted to be put on the desktop.
    signal holdStarted(real x, real y)
    signal held(real x, real y)
    signal heldMoved(real x, real y)
    signal heldReleased
    signal holdEnded

    property bool lifted: false

    readonly property bool hovered: hover.hovered
    readonly property bool pressed: press.pressed && press.pressedButtons === Qt.LeftButton
    // Pointer within the tile, -0.5 to 0.5 from its middle.
    // "Tile tilt and gloss on hover", which "reduced" motion drops.
    readonly property bool tilts: Theme.allows("tileHover")
    // How far a press sinks it, more the nearer the middle.
    readonly property real sunk: tilts ? 1 - 0.035 * (1 - Math.min(1, Math.abs(px) + Math.abs(py))) : 1
    readonly property real px: tilts && hovered ? Math.max(-0.5, Math.min(0.5, hover.point.position.x / width - 0.5)) : 0
    readonly property real py: tilts && hovered ? Math.max(-0.5, Math.min(0.5, hover.point.position.y / height - 0.5)) : 0
    readonly property int maxTilt: 8
    readonly property bool overControl: menuArea.containsMouse || windowsLayer.overControl
        || (face.item?.overControl ?? false)
    property bool boosted: false
    property bool pinned: false

    onPressedChanged: {
        if (pressed) {
            release.stop();
            boosted = true;
        } else {
            release.restart();
        }
    }

    Timer {
        id: release
        interval: Theme.ms(200)
        onTriggered: root.boosted = false
    }

    function swingIn(delay) {
        swingOutAnimation.stop();
        const spec = Theme.motion.turnstileIn;
        turn = spec.angle;
        shade = 0;
        swingInPause.duration = Theme.ms(delay);
        swingInAnimation.restart();
    }

    function swingOut(delay) {
        swingInAnimation.stop();
        swingOutPause.duration = Theme.ms(delay);
        swingOutAnimation.restart();
    }

    function settle() {
        swingInAnimation.stop();
        swingOutAnimation.stop();
        turn = 0;
        shade = 1;
    }

    function burst(x, y, kind) {
        bursts.createObject(card, {
            x: x,
            y: y,
            kind: kind
        });
    }

    // The tick on what was just opened behind the start screen.
    readonly property int unread: Notifications.badges[tile.id] ?? 0

    function mark() {
        ticked.show();
    }

    function bezier(curve) {
        return [curve[0], curve[1], curve[2], curve[3], 1, 1];
    }

    opacity: shade * (dragging ? 0.35 : 1)
    z: hovered || focused ? 1 : 0

    transform: Matrix4x4 {
        matrix: {
            const angle = root.turn * Math.PI / 180;
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            let m = Qt.matrix4x4();
            if (root.turn === 0)
                return m;
            m.translate(Qt.vector3d(root.hingeX, root.height / 2, 0));
            m = m.times(Qt.matrix4x4(cos, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, sin / root.camera, 0, 0, 1));
            m.translate(Qt.vector3d(-root.hingeX, -root.height / 2, 0));
            return m;
        }
    }

    SequentialAnimation {
        id: swingInAnimation

        PauseAnimation {
            id: swingInPause
        }
        ParallelAnimation {
            NumberAnimation {
                target: root
                property: "turn"
                to: 0
                duration: Theme.ms(Theme.motion.turnstileIn.duration)
                easing.type: Easing.BezierSpline
                easing.bezierCurve: root.bezier(Theme.motion.turnstileIn.curve)
            }
            NumberAnimation {
                target: root
                property: "shade"
                to: 1
                duration: Theme.ms(Theme.motion.turnstileIn.duration)
                easing.type: Easing.BezierSpline
                easing.bezierCurve: root.bezier(Theme.motion.turnstileIn.fade)
            }
        }
    }

    SequentialAnimation {
        id: swingOutAnimation

        PauseAnimation {
            id: swingOutPause
        }
        ParallelAnimation {
            NumberAnimation {
                target: root
                property: "turn"
                to: Theme.motion.turnstileOut.angle
                duration: Theme.ms(Theme.motion.turnstileOut.duration)
                easing.type: Easing.BezierSpline
                easing.bezierCurve: root.bezier(Theme.motion.turnstileOut.curve)
            }
            NumberAnimation {
                target: root
                property: "shade"
                to: 0
                duration: Theme.ms(Theme.motion.turnstileOut.duration)
                easing.type: Easing.BezierSpline
                easing.bezierCurve: root.bezier(Theme.motion.turnstileOut.fade)
            }
        }
    }

    HoverHandler {
        id: hover
        cursorShape: Qt.PointingHandCursor
        onHoveredChanged: if (!hovered) root.pinned = false
    }

    Spring {
        id: tiltX
        to: root.px
        stiffness: 260
        damping: 22
        mass: 0.5
    }
    Spring {
        id: tiltY
        to: root.py
        stiffness: 260
        damping: 22
        mass: 0.5
    }
    Spring {
        id: boost
        to: root.boosted ? 17 / 8 : 1
        stiffness: 700
        damping: 40
        mass: 0.5
    }
    Spring {
        id: grow
        to: root.lifted ? 1.08 : !root.tilts ? 1 : root.pressed ? root.sunk
            : root.hovered ? 1.03 : root.focused ? 1.04 : 1
        stiffness: 400
        damping: 30
    }
    Spring {
        id: lift
        to: root.tilts && root.hovered && !root.pressed ? -2 : 0
        stiffness: 400
        damping: 30
    }

    RectangularShadow {
        anchors.fill: parent
        visible: root.lifted
        offset.y: 12
        blur: 30
        color: Qt.rgba(0, 0, 0, 0.5)
    }

    Item {
        id: card
        anchors.fill: parent

        // Tilt and push, seen from 700px away.
        transform: Matrix4x4 {
            matrix: {
                const ry = tiltX.value * 2 * root.maxTilt * boost.value * Math.PI / 180;
                const rx = -tiltY.value * 2 * root.maxTilt * boost.value * Math.PI / 180;
                const s = grow.value;
                const m = Qt.matrix4x4();
                if (rx === 0 && ry === 0 && s === 1 && lift.value === 0)
                    return m;
                const cx = card.width / 2;
                const cy = card.height / 2;
                m.translate(Qt.vector3d(cx, cy, 0));
                // Flattened after the perspective, or the far side gets clipped.
                let out = m.times(Qt.matrix4x4(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1));
                out = out.times(Qt.matrix4x4(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -1 / 700, 1));
                out.translate(Qt.vector3d(0, lift.value, 0));
                out.scale(s);
                out = out.times(Qt.matrix4x4(1, 0, 0, 0, 0, Math.cos(rx), -Math.sin(rx), 0, 0, Math.sin(rx), Math.cos(rx), 0, 0, 0, 0, 1));
                out = out.times(Qt.matrix4x4(Math.cos(ry), 0, Math.sin(ry), 0, 0, 1, 0, 0, -Math.sin(ry), 0, Math.cos(ry), 0, 0, 0, 0, 1));
                out.translate(Qt.vector3d(-cx, -cy, 0));
                return out;
            }
        }

        // The ring round the tile the keyboard is on.
        Rectangle {
            visible: root.focused
            anchors.fill: parent
            anchors.margins: -4
            color: Theme.background
            border.color: Theme.accent
            border.width: 2
            radius: Theme.radius.control > 0 ? Theme.radius.control + 4 : 0
        }

        Rectangle {
            id: fill
            anchors.fill: parent
            // Smooth edges while the tile is tilted.
            antialiasing: true
            color: Theme.tileColor(root.tile.color)
            radius: Theme.radius.control
            // Tile Config runs from indigo to purple.
            gradient: root.tile.color === "iris" ? sweep : null

            Gradient {
                id: sweep
                orientation: Gradient.Horizontal
                GradientStop {
                    position: 0
                    color: "#4f39f6"
                }
                GradientStop {
                    position: 1
                    color: "#9810fa"
                }
            }
        }

        // The sweep kept for tiles that do not tilt.
        Item {
            anchors.fill: parent
            clip: true
            visible: !root.tilts && Theme.motion.level === "full"

            Rectangle {
                width: parent.width / 3
                height: parent.height
                x: parent.width - width * 2 / 3 + width * (root.hovered ? -2.2 : 1.2)
                gradient: Gradient {
                    orientation: Gradient.Horizontal
                    GradientStop {
                        position: 0
                        color: Qt.rgba(1, 1, 1, 0)
                    }
                    GradientStop {
                        position: 0.5
                        color: Qt.rgba(1, 1, 1, 0.4)
                    }
                    GradientStop {
                        position: 1
                        color: Qt.rgba(1, 1, 1, 0)
                    }
                }

                Behavior on x {
                    NumberAnimation {
                        duration: Theme.ms(Theme.motion.fast)
                        easing.type: Easing.OutQuad
                    }
                }
            }
        }

        // The sheen that slides against the tilt, the light from the top and
        // the spot under the pointer.
        Shape {
            anchors.fill: parent
            visible: root.tilts && root.hovered
            opacity: 0.18 + Math.min(0.28, (Math.abs(tiltX.value) + Math.abs(tiltY.value)) * 0.45)

            ShapePath {
                strokeWidth: -1
                fillGradient: RadialGradient {
                    centerX: card.width * (-0.25 + 1.5 * (0.5 - tiltX.value * 1.6)) + 0.75 * card.width
                    centerY: card.height * (-0.25 + 1.5 * (0.5 - tiltY.value * 1.4)) + 0.75 * card.height
                    focalX: centerX
                    focalY: centerY
                    centerRadius: Math.min(card.width, card.height) * 0.75

                    GradientStop {
                        position: 0
                        color: Qt.rgba(1, 1, 1, 0.55)
                    }
                    GradientStop {
                        position: 0.55
                        color: Qt.rgba(1, 1, 1, 0.12)
                    }
                    GradientStop {
                        position: 0.75
                        color: Qt.rgba(1, 1, 1, 0)
                    }
                }

                PathRectangle {
                    width: card.width
                    height: card.height
                    radius: Theme.radius.control
                }
            }
        }

        Rectangle {
            anchors.fill: parent
            antialiasing: true
            radius: Theme.radius.control
            gradient: Gradient {
                GradientStop {
                    position: 0
                    color: Qt.rgba(1, 1, 1, 0.14)
                }
                GradientStop {
                    position: 0.42
                    color: Qt.rgba(1, 1, 1, 0.03)
                }
                GradientStop {
                    position: 1
                    color: Qt.rgba(0, 0, 0, 0.10)
                }
            }
        }

        // Hairlines that keep neighbours of one colour apart.
        Rectangle {
            x: 1
            y: 1
            width: parent.width - 2
            height: 1
            color: Qt.rgba(1, 1, 1, 0.16)
        }
        Rectangle {
            x: 1
            y: parent.height - 2
            width: parent.width - 2
            height: 1
            color: Qt.rgba(0, 0, 0, 0.18)
        }
        Rectangle {
            anchors.fill: parent
            antialiasing: true
            color: "transparent"
            border.color: Qt.rgba(0, 0, 0, 0.2)
            radius: Theme.radius.control
        }

        Shape {
            anchors.fill: parent
            visible: root.tilts && root.hovered

            ShapePath {
                strokeWidth: -1
                fillGradient: RadialGradient {
                    centerX: card.width * (0.5 + tiltX.value)
                    centerY: card.height * (0.5 + tiltY.value)
                    focalX: centerX
                    focalY: centerY
                    centerRadius: Math.sqrt(card.width * card.width + card.height * card.height) / 2 * 0.38

                    GradientStop {
                        position: 0
                        color: Qt.rgba(1, 1, 1, 0.22)
                    }
                    GradientStop {
                        position: 1
                        color: Qt.rgba(1, 1, 1, 0)
                    }
                }

                PathRectangle {
                    width: card.width
                    height: card.height
                    radius: Theme.radius.control
                }
            }
        }

        MouseArea {
            id: press
            property point from
            property bool carrying: false

            anchors.fill: parent
            acceptedButtons: Qt.LeftButton | Qt.RightButton
            cursorShape: carrying ? Qt.ClosedHandCursor : Qt.PointingHandCursor
            preventStealing: carrying || root.lifted
            pressAndHoldInterval: 500
            onPressed: event => {
                from = Qt.point(event.x, event.y);
                carrying = false;
                root.lifted = false;
                if (event.button === Qt.LeftButton && !(event.modifiers & (Qt.ControlModifier | Qt.ShiftModifier)) && !root.editing) {
                    const at = mapToItem(null, event.x, event.y);
                    root.holdStarted(at.x, at.y);
                }
            }
            onPressAndHold: event => {
                if (event.button !== Qt.LeftButton || carrying || root.editing || event.modifiers & (Qt.ControlModifier | Qt.ShiftModifier))
                    return;
                root.lifted = true;
                const at = mapToItem(null, event.x, event.y);
                root.held(at.x, at.y);
            }
            onPositionChanged: event => {
                if (root.lifted) {
                    const at = mapToItem(null, event.x, event.y);
                    root.heldMoved(at.x, at.y);
                    return;
                }
                if (pressedButtons !== Qt.LeftButton)
                    return;
                if (!carrying) {
                    if (Math.hypot(event.x - from.x, event.y - from.y) < 8)
                        return;
                    carrying = true;
                    root.holdEnded();
                    const start = mapToItem(null, from.x, from.y);
                    root.dragStarted(start.x, start.y);
                }
                const at = mapToItem(null, event.x, event.y);
                root.dragMoved(at.x, at.y);
            }
            onReleased: event => {
                if (root.lifted) {
                    root.heldReleased();
                    return;
                }
                root.holdEnded();
                if (!carrying)
                    return;
                const at = mapToItem(null, event.x, event.y);
                root.dropped(at.x, at.y);
            }
            onCanceled: {
                carrying = false;
                root.lifted = false;
                root.holdEnded();
            }
            onClicked: event => {
                // The release that ended a hold is not a click.
                if (root.lifted) {
                    root.lifted = false;
                    return;
                }
                if (carrying) {
                    carrying = false;
                    return;
                }
                if (event.button === Qt.RightButton) {
                    root.burst(event.x, event.y, "menu");
                    const at = mapToItem(null, event.x, event.y);
                    root.menuAsked(at.x, at.y);
                } else {
                    root.burst(event.x, event.y, "launch");
                    const keep = !!(event.modifiers & Qt.ControlModifier);
                    // The window bar would now appear under the pointer, where
                    // the next click to open another would land.
                    if (keep)
                        root.pinned = true;
                    root.opened(keep);
                }
            }
        }

        // A saved layout: its picture and its name.
        Loader {
            anchors.fill: parent
            active: root.tile.kind === "layout"

            sourceComponent: Item {
                Rectangle {
                    anchors.fill: parent
                    color: "transparent"
                    border.color: Qt.rgba(1, 1, 1, 0.25)
                    radius: Theme.radius.control
                }

                LayoutPreview {
                    x: 7
                    y: 7
                    width: parent.width - 14
                    height: parent.height - 9 - title.height - 4
                    desktop: root.tile.layout.desktop
                }

                Label {
                    id: title
                    x: 9
                    y: parent.height - height - 5
                    width: parent.width - 18
                    text: root.tile.name
                    color: Theme.tileText
                    font.pixelSize: Math.round(11 * Math.max(0.85, Math.min(Apps.saved.zoom, 1.4)))
                    font.weight: Font.DemiBold
                }
            }
        }

        // The face, laid out at its own size and scaled, as CSS zoom does.
        Item {
            visible: root.tile.kind !== "layout"
            x: 1 + root.live.padding
            y: 1 + root.live.padding
            width: Math.max(0, (root.width - 2 - 2 * root.live.padding) / root.live.faceZoom)
            height: Math.max(0, (root.height - 2 - 2 * root.live.padding) / root.live.faceZoom)
            scale: root.live.faceZoom
            transformOrigin: Item.TopLeft

            Loader {
                id: face
                anchors.fill: parent
                sourceComponent: root.tile.kind === "layout" ? null : root.live.tier === 0 ? iconFace : root.tile.kind === "modern" ? appFace : root.tile.role === "music" ? mediaFace
                    : root.tile.role === "files" ? filesFace : defaultFace
            }

            // Mail and Messages set the count by their title; the rest get it
            // in the corner, the top one if that corner is taken.
            CountChip {
                anchors.right: parent.right
                y: root.tile.role === "music" || root.tile.role === "photos" || root.tile.role === "news" ? 0 : parent.height - height
                count: root.live.tier > 0 && root.tile.role !== "email" && root.tile.role !== "messages" ? root.unread : 0
            }
        }

        // What a real app has to say: the time, the load, the disk.
        Rectangle {
            visible: root.live.tier > 0 && !!face.item?.feed?.status && !menuButton.shown
            x: root.width - 14
            y: 8
            width: 6
            height: 6
            radius: 3
            color: face.item?.feed?.status === "alert" ? Theme.danger : Theme.success

            SequentialAnimation on opacity {
                running: Ui.startOpen && face.item?.feed?.status !== "ok"
                loops: Animation.Infinite

                NumberAnimation {
                    to: 0.35
                    duration: face.item?.feed?.status === "alert" ? 450 : 1100
                    easing.type: Easing.InOutQuad
                }
                NumberAnimation {
                    to: 1
                    duration: face.item?.feed?.status === "alert" ? 450 : 1100
                    easing.type: Easing.InOutQuad
                }
            }
        }

        Rectangle {
            visible: root.live.tier > 0 && face.item?.feed?.progress !== undefined
            y: parent.height - 4
            x: 1
            width: parent.width - 2
            height: 3
            color: Qt.rgba(0, 0, 0, 0.25)

            Rectangle {
                width: parent.width * Math.max(0, Math.min(1, face.item?.feed?.progress ?? 0))
                height: parent.height
                color: Qt.rgba(1, 1, 1, 0.85)

                Behavior on width {
                    NumberAnimation {
                        duration: Theme.ms(Theme.motion.slow)
                        easing.type: Easing.OutCubic
                    }
                }
            }
        }

        TileWindows {
            id: windowsLayer
            anchors.fill: parent
            tile: root.tile
            live: root.live
            windows: root.windows
            hovered: root.hovered
            hidden: root.editing || root.dragging || root.pinned || !Apps.isApp(root.tile)
            onOpen: root.opened(false)
            onOpenFloating: root.openedFloating()
            onAct: (op, address) => root.act(op, address)
        }

        // "A click here opens the app."
        Icon {
            readonly property bool shown: root.live.tier > 0 && !root.editing && root.hovered && !root.overControl

            x: parent.width - 14 - (shown ? 0 : 6)
            y: parent.height - 14 + (shown ? 0 : 6)
            name: "arrow-up-right"
            size: 12
            color: Theme.tileText
            opacity: shown ? 0.95 : 0
            scale: shown ? 1 : 0.5

            Behavior on x {
                NumberAnimation {
                    duration: Theme.ms(160)
                }
            }
            Behavior on y {
                NumberAnimation {
                    duration: Theme.ms(160)
                }
            }
            Behavior on opacity {
                NumberAnimation {
                    duration: Theme.ms(160)
                }
            }
            Behavior on scale {
                NumberAnimation {
                    duration: Theme.ms(160)
                }
            }
        }

        Rectangle {
            id: menuButton
            readonly property bool shown: root.live.cornerMenu && !root.editing && (root.hovered || root.focused)

            visible: root.live.cornerMenu && !root.editing
            x: parent.width - 16
            y: 2
            width: 14
            height: 14
            radius: 4
            color: Qt.rgba(0, 0, 0, menuArea.containsMouse ? 0.5 : 0.25)
            opacity: shown ? 1 : 0
            scale: menuArea.containsMouse ? 1.25 : 1

            Behavior on scale {
                NumberAnimation {
                    duration: Theme.ms(150)
                }
            }

            Icon {
                anchors.centerIn: parent
                name: "ellipsis"
                size: 12
                color: Theme.tileText
            }

            MouseArea {
                id: menuArea
                anchors.fill: parent
                enabled: menuButton.shown
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: event => {
                    const at = mapToItem(null, event.x, event.y);
                    root.menuAsked(at.x, at.y);
                }
                PressFeedback {}
            }

            Tooltip {
                target: menuButton
                shown: menuArea.containsMouse
                text: "Tile menu"
            }
        }

        LaunchMark {
            id: ticked
            anchors.fill: parent
        }

        // Resize mode. What does not fit the tile is cut off, as the
        // prototype's is.
        Rectangle {
            anchors.fill: parent
            anchors.margins: 1 // inside the tile's edge
            visible: root.editing
            color: Qt.rgba(0, 0, 0, 0.5)
            clip: true

            MouseArea {
                anchors.fill: parent
            }

            Column {
                anchors.centerIn: parent
                anchors.verticalCenterOffset: 1
                spacing: 8
                scale: Math.min(1, root.live.faceZoom)

                Label {
                    anchors.horizontalCenter: parent.horizontalCenter
                    text: "Resize Tile"
                    color: Theme.tileText
                    font.weight: Font.DemiBold
                    // The browser's 16px line with 4px under it.
                    height: 20
                    bottomPadding: 4
                    verticalAlignment: Text.AlignVCenter
                }

                Grid {
                    anchors.horizontalCenter: parent.horizontalCenter
                    columns: 3
                    spacing: 4

                    Repeater {
                        model: ["1x1", "1x2", "1x3", "2x1", "2x2", "2x3", "3x1", "3x2", "3x3"]

                        Rectangle {
                            required property string modelData

                            width: 32
                            height: 23
                            color: Qt.rgba(1, 1, 1, cell.containsMouse ? 0.3 : 0.2)

                            Label {
                                anchors.centerIn: parent
                                text: modelData
                                color: Theme.tileText
                                font.pixelSize: 10
                            }

                            MouseArea {
                                id: cell
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onClicked: root.resized(modelData)
                                PressFeedback {}
                            }
                        }
                    }
                }

                Rectangle {
                    anchors.horizontalCenter: parent.horizontalCenter
                    width: 56
                    height: 24
                    color: done.containsMouse ? "#1447e6" : "#155dfc"

                    Label {
                        anchors.centerIn: parent
                        text: "Done"
                        color: Theme.tileText
                        font.weight: Font.DemiBold
                    }

                    MouseArea {
                        id: done
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: root.doneEditing()
                        PressFeedback {}
                    }
                }
            }
        }
    }

    Component {
        id: bursts

        Item {
            id: burstAt
            property string kind
            z: 4

            ClickBurst {
                kind: burstAt.kind
                onDone: burstAt.destroy()
            }
        }
    }

    Component {
        id: iconFace
        Item {
            property var feed: null

            // The zoomed-out face: the icon, and the count beside it.
            Row {
                anchors.centerIn: parent
                spacing: 6

                Icon {
                    anchors.verticalCenter: parent.verticalCenter
                    visible: root.tile.glyph !== ""
                    name: root.tile.glyph
                    size: 24
                    opacity: 0.9
                    color: Theme.tileText
                }

                Image {
                    anchors.verticalCenter: parent.verticalCenter
                    visible: root.tile.glyph === ""
                    width: 24
                    height: 24
                    sourceSize: Qt.size(48, 48)
                    source: root.tile.glyph === "" ? Apps.iconPath(root.tile.entry) : ""
                }

                Label {
                    anchors.verticalCenter: parent.verticalCenter
                    visible: root.unread > 0
                    text: root.unread
                    color: Theme.tileText
                    font.pixelSize: 24
                    font.weight: Font.Light
                    elide: Text.ElideNone
                }
            }
        }
    }

    Component {
        id: appFace
        AppFace {
            tile: root.tile
            live: root.live
            hovered: root.hovered
            focused: root.focused
            unread: root.unread
        }
    }

    Component {
        id: defaultFace
        DefaultFace {
            tile: root.tile
            live: root.live
            hovered: root.hovered
            count: root.tile.role === "email" || root.tile.role === "messages" ? root.unread : 0
            latest: count > 0 ? Notifications.history.find(n => n.unread && n.appId === root.tile.id)?.title ?? "" : ""
            feed: {
                switch (root.tile.role) {
                case "clock":
                    return {
                        value: Qt.formatDateTime(clock.date, "hh:mm"),
                        headline: Qt.formatDateTime(clock.date, "ddd d MMM")
                    };
                case "activity":
                    return {
                        value: Math.round(Stats.cpu * 100),
                        unit: "%",
                        headline: "Processor",
                        status: Stats.cpu > 0.85 ? "alert" : "live",
                        progress: Stats.cpu
                    };
                case "disk":
                    return {
                        value: Math.round(Stats.disk * 100),
                        unit: "%",
                        headline: Stats.diskFree.toFixed(0) + " GB free",
                        status: Stats.disk > 0.9 ? "alert" : "ok",
                        progress: Stats.disk
                    };
                }
                return null;
            }

            SystemClock {
                id: clock
                precision: SystemClock.Minutes
            }
        }
    }

    Component {
        id: filesFace
        FilesFace {
            property var feed: null

            tile: root.tile
            live: root.live
        }
    }

    Component {
        id: mediaFace
        MediaFace {
            property var feed: null

            tile: root.tile
            live: root.live
            hovered: root.hovered
            focused: root.focused
        }
    }
}
