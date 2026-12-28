pragma ComponentBehavior: Bound

import QtQuick
import QtQuick.Effects
import QtQuick.Shapes
import qs.services
import qs.components

// Putting something from the start screen where it should go (the prototype's
// features/wm/placeDrag and PlaceOverlay): hold a tile, the start screen steps
// aside, and it is dropped on a side of a window, onto it, or into a snapshot.
// From the menu or Shift+Enter the same is chosen with a click or the arrows.
// The windows make room as it goes, for services/Placer's stand-in.
Item {
    id: root

    property var tile: null
    // "", "press" (the ring is filling), "drag" (held) or "pick".
    property string phase: ""
    property real atX: 0
    property real atY: 0
    property real fromX: 0
    property real fromY: 0
    property bool armed: false
    property size source: Qt.size(168, 96)

    readonly property bool active: phase === "drag" || phase === "pick"
    readonly property bool inView: active && Placer.inView

    // Where the thing is to go, and what was in hand, as a rectangle.
    signal placed(var tile, var choice, var slot, var from)

    readonly property var monitor: Desktop.focusedMonitor
    readonly property real gap: Theme.windowGap

    // The tiles that can be aimed at, in this window's coordinates.
    readonly property var targets: active ? Desktop.windows.filter(w => w.workspace.id === Desktop.workspace && !w.floating && !Desktop.isHidden(w) && w.visible !== false && w.address !== Desktop.mark).map(w => ({
                address: w.address,
                x: w.at[0] - (monitor?.x ?? 0),
                y: w.at[1] - (monitor?.y ?? 0) - Theme.size.bar,
                w: w.size[0],
                h: w.size[1]
            })) : []
    // As they stood before anything moved, for the arrows.
    property var still: []

    readonly property rect ghost: {
        const w = Math.min(source.width || 168, 180);
        const h = Math.min(source.height || 96, 110);
        return Qt.rect(atX - w / 2, atY - h / 2, w, h);
    }

    // { address, zone } in the tiles, or the focus view's own aim.
    readonly property var choice: !active || !armed ? null : inView ? FocusView.drag?.aim ?? null : Placer.choice?.zone ? Placer.choice : null

    function local(box) {
        return box ? Qt.rect(box.x - (monitor?.x ?? 0), box.y - (monitor?.y ?? 0) - Theme.size.bar, box.width, box.height) : null;
    }

    // Where it would go, or what it would be put on.
    readonly property var preview: choice ? Frames.preview : null
    readonly property var slot: local(preview?.slot)
    readonly property var onto: local(preview?.onto)

    function titleOf(address) {
        const tile = Rooms.tileAt(address);
        if (tile)
            return tile.name;
        const window = Desktop.windows.find(w => w.address === address);
        return window ? Apps.lookOfWindow(window).name : "it";
    }

    readonly property var sideWords: ({
            left: "Left of",
            right: "Right of",
            top: "Above",
            bottom: "Below"
        })

    readonly property string said: {
        if (!choice)
            return "";
        if (inView) {
            const show = FocusView.drag?.show;
            const at = choice.drop.targetId;
            if (at) {
                if (choice.drop.zone !== "center")
                    return "Share the middle: " + sideWords[choice.drop.zone].toLowerCase() + " " + titleOf(at);
                return (show?.label === "Swap" ? "Swap with " : "Replace ") + titleOf(at);
            }
            if (show?.label)
                return show.label + " places";
            return show?.note ? "Send " + show.note : "";
        }
        if (choice.zone === "only")
            return "Onto the empty desktop";
        const title = titleOf(choice.address);
        if (choice.zone === "into")
            return "Into " + title;
        return choice.zone === "center" ? "Stack on " + title : sideWords[choice.zone] + " " + title;
    }
    readonly property string caption: said || (!armed ? "Drag it into place" : phase === "pick" ? "Not a place for it" : "Release to cancel")

    // Snapshot tiles that will not take this.
    function refusals(what) {
        if (what.kind !== "layout")
            return [];
        return Desktop.windows.filter(w => {
            const tile = Rooms.tileAt(w.address);
            return tile && Rooms.refusal(what.layout, tile.roomId) !== "";
        }).map(w => w.address);
    }

    function aim(x, y) {
        Placer.move(x + (monitor?.x ?? 0), y + (monitor?.y ?? 0) + Theme.size.bar);
    }

    // The arrows: a side asked for; asked for again, the same side of the pane
    // beyond. Space is the middle.
    function step(dir, shift) {
        if (inView) {
            FocusView.stepSpec(dir, shift);
            return;
        }
        const now = Placer.choice?.zone ? Placer.choice : first();
        if (now.zone === "only") {
            Placer.choose(now.address, now.zone);
            return;
        }
        if (dir === "center" || now.zone !== dir) {
            Placer.choose(now.address, dir);
            return;
        }
        const here = still.find(t => t.address === now.address);
        if (!here)
            return;
        const cx = here.x + here.w / 2;
        const cy = here.y + here.h / 2;
        let best = null;
        let score = Infinity;
        for (const b of still) {
            const dx = b.x + b.w / 2 - cx;
            const dy = b.y + b.h / 2 - cy;
            const along = dir === "left" ? -dx : dir === "right" ? dx : dir === "top" ? -dy : dy;
            const across = Math.abs(dir === "left" || dir === "right" ? dy : dx);
            if (b.address !== here.address && along > 1 && along + 2 * across < score) {
                best = b;
                score = along + 2 * across;
            }
        }
        if (best)
            Placer.choose(best.address, dir);
    }

    function first() {
        if (!still.length)
            return {
                address: "",
                zone: "only"
            };
        const b = still.find(t => t.address === Desktop.activeAddress) ?? [...still].sort((a, b) => a.y - b.y || a.x - b.x)[0];
        return {
            address: b.address,
            zone: b.w >= b.h ? "right" : "bottom"
        };
    }

    function clear() {
        ringWait.stop();
        phase = "";
        tile = null;
        armed = false;
    }

    function reset() {
        Placer.cancel();
        clear();
    }

    // A tile has been pressed; it may yet be held.
    function press(what, x, y) {
        reset();
        tile = what;
        atX = fromX = x;
        atY = fromY = y;
        ringWait.restart();
    }

    function lift(x, y, width, height) {
        if (!tile)
            return;
        ringWait.stop();
        source = Qt.size(width, height);
        atX = fromX = x;
        atY = fromY = y;
        armed = false;
        still = [];
        phase = "drag";
        still = targets;
        Placer.begin(refusals(tile));
    }

    function move(x, y) {
        atX = x;
        atY = y;
        // Short of this it is only lifted, and letting go does nothing.
        armed = armed || Math.hypot(x - fromX, y - fromY) >= 32;
        if (armed)
            aim(x, y);
    }

    function commit() {
        if (!choice) {
            reset();
            return;
        }
        const s = slot ?? onto;
        const g = ghost;
        const what = tile;
        const to = choice;
        const taken = Placer.release();
        clear();
        if (taken)
            placed(what, to, s, g);
    }

    function release() {
        if (phase === "drag")
            commit();
        else
            reset();
    }

    // With no button held: point and click, or choose with the arrows.
    function pick(what, width, height) {
        reset();
        tile = what;
        source = Qt.size(width, height);
        armed = true;
        atX = -1000;
        atY = -1000;
        still = [];
        phase = "pick";
        still = targets;
        Placer.begin(refusals(what), first());
    }

    // The focus view's first choice waits for the stand-in to be in hand.
    Connections {
        target: Placer
        enabled: root.phase === "pick"

        function onStartedChanged() {
            if (Placer.started && Placer.inView)
                FocusView.aimAt(FocusView.firstSpec());
        }
    }

    // True when the key was for what is in hand.
    function key(event) {
        if (!phase)
            return false;
        if (event.key === Qt.Key_Escape) {
            reset();
            return true;
        }
        if (phase !== "pick")
            return phase === "drag";
        const dirs = {};
        dirs[Qt.Key_Left] = "left";
        dirs[Qt.Key_Right] = "right";
        dirs[Qt.Key_Up] = "top";
        dirs[Qt.Key_Down] = "bottom";
        dirs[Qt.Key_Space] = "center";
        if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter) {
            if (!event.isAutoRepeat)
                commit();
        } else if (dirs[event.key]) {
            atX = -1000;
            atY = -1000;
            step(dirs[event.key], !!(event.modifiers & Qt.ShiftModifier));
        }
        return true;
    }

    Timer {
        id: ringWait
        interval: 150
        onTriggered: root.phase = "press"
    }

    // A ring round the pointer, filling until the tile lifts.
    Shape {
        visible: root.phase === "press"
        x: root.atX - 22
        y: root.atY - 22
        width: 44
        height: 44
        preferredRendererType: Shape.CurveRenderer

        ShapePath {
            strokeColor: Qt.rgba(0, 0, 0, 0.45)
            strokeWidth: 5
            fillColor: "transparent"
            PathAngleArc {
                centerX: 22
                centerY: 22
                radiusX: 19
                radiusY: 19
                sweepAngle: 360
            }
        }
        ShapePath {
            strokeColor: "white"
            strokeWidth: 3
            fillColor: "transparent"
            capStyle: ShapePath.FlatCap
            PathAngleArc {
                id: sweep
                centerX: 22
                centerY: 22
                radiusX: 19
                radiusY: 19
                startAngle: -90
                NumberAnimation on sweepAngle {
                    running: root.phase === "press"
                    from: 0
                    to: 360
                    duration: 350
                }
            }
        }
    }

    // In pick mode the desktop is pointed at and clicked.
    MouseArea {
        anchors.fill: parent
        visible: root.phase === "pick"
        hoverEnabled: true
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        cursorShape: Qt.CrossCursor
        onPositionChanged: event => {
            root.atX = event.x;
            root.atY = event.y;
            root.aim(event.x, event.y);
        }
        onClicked: event => {
            if (event.button === Qt.RightButton) {
                root.reset();
                return;
            }
            root.atX = event.x;
            root.atY = event.y;
            root.aim(event.x, event.y);
            root.commit();
        }
    }

    // Where it would go.
    DropZone {
        box: root.active ? root.slot : null

        Column {
            anchors.centerIn: parent
            spacing: 8

            Icon {
                anchors.horizontalCenter: parent.horizontalCenter
                visible: !!root.tile?.glyph
                name: root.tile?.glyph ?? ""
                size: 28
            }
            Image {
                anchors.horizontalCenter: parent.horizontalCenter
                visible: source.toString() !== ""
                width: 28
                height: 28
                sourceSize: Qt.size(56, 56)
                source: root.tile && !root.tile.glyph ? Apps.iconPath(root.tile.entry) : ""
            }
            Label {
                anchors.horizontalCenter: parent.horizontalCenter
                text: root.tile?.name ?? ""
                font.weight: Font.Medium
            }
        }
    }

    // Or what it would stack on, go into or take the place of.
    DropZone {
        box: root.active ? root.onto : null

        Rectangle {
            anchors.centerIn: parent
            width: stack.implicitWidth + 26
            height: 38
            radius: Theme.radius.control
            color: Theme.elevated
            border.color: Theme.accent

            Row {
                id: stack
                anchors.centerIn: parent
                spacing: 8

                Icon {
                    anchors.verticalCenter: parent.verticalCenter
                    name: "layers"
                    size: 16
                }
                Label {
                    anchors.verticalCenter: parent.verticalCenter
                    text: root.preview?.label || "Stack here"
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                }
            }
        }
    }

    // The tile in hand.
    Item {
        id: held
        visible: root.active && root.atX > -500
        x: root.ghost.x
        y: root.ghost.y
        width: root.ghost.width
        height: root.ghost.height

        readonly property color base: Theme.tileColor(root.tile?.color ?? "ink")

        onVisibleChanged: if (visible)
            lifted.restart()

        ParallelAnimation {
            id: lifted
            NumberAnimation {
                target: held
                property: "scale"
                from: 1
                to: 1.05
                duration: Theme.ms(240)
                easing.type: Easing.OutCubic
            }
            NumberAnimation {
                target: held
                property: "opacity"
                from: 1
                to: 0.86
                duration: Theme.ms(240)
            }
        }

        RectangularShadow {
            anchors.fill: parent
            offset.y: 18
            blur: 30
            color: Qt.rgba(0, 0, 0, 0.4)
        }

        // Flat in the hand: the face's soft light stays with the tile.
        Rectangle {
            anchors.fill: parent
            color: held.base
        }

        LayoutPreview {
            x: 6
            y: 6
            width: parent.width - 12
            height: parent.height - 30
            visible: root.tile?.kind === "layout"
            desktop: root.tile?.layout?.desktop ?? null
        }

        Icon {
            x: 8
            y: 8
            visible: root.tile?.kind !== "layout" && !!root.tile?.glyph
            name: root.tile?.glyph ?? ""
            size: 20
            color: Theme.tileText
        }

        Image {
            x: 8
            y: 8
            visible: source.toString() !== ""
            width: 20
            height: 20
            sourceSize: Qt.size(40, 40)
            source: root.tile && root.tile.kind !== "layout" && !root.tile.glyph ? Apps.iconPath(root.tile.entry) : ""
        }

        Label {
            x: 8
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 4
            width: parent.width - 16
            text: root.tile?.name ?? ""
            color: Theme.tileText
            font.weight: Font.DemiBold
        }
    }

    // Under what is carried, what letting go would do.
    Rectangle {
        readonly property bool over: root.ghost.y + root.ghost.height + 40 > root.height

        visible: held.visible
        width: Math.min(280, words.implicitWidth + 18)
        height: 28
        x: Math.max(8, Math.min(root.width - width - 8, root.ghost.x + root.ghost.width / 2 - width / 2))
        y: over ? root.ghost.y - 36 : root.ghost.y + root.ghost.height + 8
        color: Theme.elevated
        border.color: Theme.accent
        radius: Theme.radius.control

        Shadow {
            z: -1
        }

        Label {
            id: words
            anchors.centerIn: parent
            width: Math.min(implicitWidth, 262)
            text: root.caption
            font.weight: Font.Medium
        }
    }

    // Pick mode says what it does and takes the two answers.
    Rectangle {
        visible: root.phase === "pick"
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: parent.bottom
        anchors.bottomMargin: 16
        width: bar.implicitWidth + 34
        height: bar.implicitHeight + 18
        color: Theme.elevated
        // The bar has the keyboard, and shows it.
        border.color: Theme.accent
        border.width: 2
        radius: Theme.radius.control

        Shadow {
            z: -1
        }

        MouseArea {
            anchors.fill: parent
            hoverEnabled: true
        }

        Row {
            id: bar
            anchors.centerIn: parent
            spacing: 12

            Column {
                anchors.verticalCenter: parent.verticalCenter

                Label {
                    text: "Place " + (root.tile?.name ?? "") + ": " + root.caption
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                }
                Label {
                    text: "Click where it goes, or choose a side with the arrows, the middle with Space" + (root.inView ? ", a screen edge with Shift+arrows" : "") + ". Enter places, Esc cancels."
                    font.pixelSize: 11
                    color: Theme.textMuted
                }
            }

            Choice {
                anchors.verticalCenter: parent.verticalCenter
                width: place.implicitWidth + 26
                height: 32
                name: "Place"
                chosen: true
                opacity: root.said ? 1 : 0.4
                onClicked: root.commit()

                Label {
                    id: place
                    anchors.centerIn: parent
                    text: "Place"
                    color: Theme.accentText
                    font.weight: Font.DemiBold
                }
            }

            Choice {
                anchors.verticalCenter: parent.verticalCenter
                width: cancel.implicitWidth + 26
                height: 32
                name: "Cancel"
                fill: "transparent"
                border.color: Theme.border
                onClicked: root.reset()

                Label {
                    id: cancel
                    anchors.centerIn: parent
                    text: "Cancel"
                    font.weight: Font.DemiBold
                }
            }
        }
    }
}
