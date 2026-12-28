import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.components

// A window opening out of its tile: face down on it with the app's icon while
// the app loads, turning over as it travels to where the window will be. The
// real window takes over once it is there. A program cannot be shown before it
// draws, so this stands in for it.
PanelWindow {
    id: win

    property var tile: null
    property var before: []
    property var aim: Qt.rect(0, 0, 0, 0)
    property bool held: false
    property bool arrived: false
    property bool going: false
    // The place was chosen; the window is moved there once it opens.
    property bool fixed: false

    readonly property var monitor: Desktop.monitorFor(screen?.name ?? "")
    // Under reduced motion the window simply appears.
    // The flight is movement and a turn: only at full motion, with window transitions on.
    readonly property bool still: Theme.motion.level !== "full" || !Theme.allows("windowTransitions")

    // Where the layout will most likely put the next window.
    function guess() {
        const gap = Theme.windowGap;
        const top = Theme.size.bar;
        const here = Desktop.windows.filter(w => w.workspace.id === Desktop.workspace && !w.floating);
        if (here.length === 0)
            return Qt.rect(0, top, width, height - top);
        const active = here.find(w => w.address === Desktop.activeAddress) ?? here[0];
        const x = active.at[0] - (monitor?.x ?? 0);
        const y = active.at[1] - (monitor?.y ?? 0);
        const w = active.size[0];
        const h = active.size[1];
        return w > h ? Qt.rect(x + w / 2 + gap / 2, y, w / 2 - gap / 2, h) : Qt.rect(x, y + h / 2 + gap / 2, w, h / 2 - gap / 2);
    }

    function begin(what, from, slot) {
        if (still)
            return;
        fade.stop();
        going = false;
        tile = what;
        before = Desktop.windows.map(w => w.address);
        held = false;
        arrived = false;
        card.opacity = 1;
        // Start on the tile, face down, then travel.
        for (const [spring, value] of [[px, from.x], [py, from.y], [pw, from.width], [ph, from.height], [turn, 180]]) {
            spring.to = value;
            spring.jump();
        }
        fixed = !!slot;
        aim = slot ?? guess();
        px.to = aim.x;
        py.to = aim.y;
        pw.to = aim.width;
        ph.to = aim.height;
        turn.to = 0;
        hold.restart();
        // A program that only brings its old window forward opens nothing new.
        giveUp.interval = Apps.windowsOf(what.id).length > 0 ? 2500 : 10000;
        giveUp.restart();
    }

    function settle() {
        if (!tile || going || !arrived || !held)
            return;
        going = true;
        fade.restart();
    }

    function drop() {
        fade.stop();
        hold.stop();
        giveUp.stop();
        tile = null;
        going = false;
    }

    screen: Desktop.screenNamed(Desktop.focusedMonitor?.name)
    visible: !!tile
    color: "transparent"
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.namespace: "modern-launch"
    // Below the start screen, which is still swinging away over it.
    WlrLayershell.layer: WlrLayer.Top
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
    mask: Region {}
    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }

    Connections {
        target: Ui

        function onLaunched(tile, from, slot) {
            win.begin(tile, from, slot);
        }
    }

    Connections {
        target: Desktop

        function onUpdated() {
            if (!win.tile || win.going)
                return;
            const fresh = Desktop.windows.find(w => !win.before.includes(w.address));
            if (!fresh)
                return;
            if (!win.fixed) {
                px.to = fresh.at[0] - (win.monitor?.x ?? 0);
                py.to = fresh.at[1] - (win.monitor?.y ?? 0);
                pw.to = fresh.size[0];
                ph.to = fresh.size[1];
            }
            win.arrived = true;
            win.settle();
        }
    }

    Timer {
        id: hold
        interval: Theme.ms(420)
        onTriggered: {
            win.held = true;
            win.settle();
        }
    }

    Timer {
        id: giveUp
        onTriggered: {
            win.arrived = true;
            win.held = true;
            win.settle();
        }
    }

    SequentialAnimation {
        id: fade

        // The prototype drops the face outright at 420 ms; a short fade here
        // hides the join with the real window.
        NumberAnimation {
            target: card
            property: "opacity"
            to: 0
            duration: Theme.ms(60)
        }
        ScriptAction {
            script: win.drop()
        }
    }

    component Travel: Spring {
        stiffness: 350
        damping: 28
        mass: 0.9
    }

    Travel {
        id: px
    }
    Travel {
        id: py
    }
    Travel {
        id: pw
    }
    Travel {
        id: ph
    }
    Travel {
        id: turn
    }

    Item {
        x: px.value
        y: py.value
        width: Math.max(0, pw.value)
        height: Math.max(0, ph.value)
        // The window turns about its upright axis, seen square on.
        transform: Scale {
            origin.x: pw.value / 2
            xScale: Math.abs(Math.cos(turn.value * Math.PI / 180))
        }

        Rectangle {
            id: card
            anchors.fill: parent
            color: Theme.surface
            radius: Theme.radius.window
            border.color: Theme.accent
            border.width: Math.max(1, Theme.borderWidth)

            Column {
                anchors.centerIn: parent
                spacing: 12
                // As in the prototype, the face is drawn to read on the back of
                // the window, so it reads backwards once the front has come round.
                id: face
                transform: Scale {
                    origin.x: face.width / 2
                    xScale: turn.value > 90 ? 1 : -1
                }

                Rectangle {
                    id: badge
                    anchors.horizontalCenter: parent.horizontalCenter
                    width: 56
                    height: 56
                    radius: Theme.radius.window
                    color: win.tile ? Theme.tileColor(win.tile.color) : "transparent"

                    SequentialAnimation on scale {
                        running: win.visible
                        loops: Animation.Infinite

                        NumberAnimation {
                            from: 1
                            to: 1.07
                            duration: Theme.ms(550)
                            easing.type: Easing.InOutQuad
                        }
                        NumberAnimation {
                            to: 1
                            duration: Theme.ms(550)
                            easing.type: Easing.InOutQuad
                        }
                    }

                    Icon {
                        anchors.centerIn: parent
                        visible: !!win.tile?.glyph
                        name: win.tile?.glyph ?? ""
                        size: 26
                        color: Theme.tileText
                    }

                    Image {
                        anchors.centerIn: parent
                        visible: win.tile?.glyph === ""
                        width: 30
                        height: 30
                        sourceSize: Qt.size(60, 60)
                        source: win.tile?.glyph === "" ? Apps.iconPath(win.tile.entry) : ""
                    }
                }

                Label {
                    anchors.horizontalCenter: parent.horizontalCenter
                    text: win.tile?.name ?? ""
                    font.weight: Font.Medium
                    elide: Text.ElideNone
                }
            }
        }
    }
}
