pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Wayland
import Quickshell.Hyprland
import qs.services
import qs.components
import qs.apps

// One window's console drawer, laid over the room the plugin keeps for it in
// the window's frame. The patched Hyprland draws it as part of that window, by
// the address its namespace ends in: it moves with the window and is covered
// with it.
PanelWindow {
    id: win

    required property string modelData
    readonly property string address: modelData
    readonly property var target: Consoles.windowAt(address)
    readonly property var place: Consoles.rects[address] ?? null
    readonly property var monitor: Desktop.monitors.find(m => m.id === target?.monitor) ?? Desktop.focusedMonitor
    readonly property bool side: Consoles.applied[address]?.side ?? false
    readonly property var all: Consoles.tabs[address] ?? null
    readonly property var tab: all?.list.find(t => t.id === all.active) ?? null
    readonly property string name: Consoles.nameOf(address)

    // A layer lies over every window, so on a stock Hyprland it goes while one
    // covers its place, and while the window is not there to be seen.
    readonly property bool covered: {
        const at = place;
        if (!at || !target)
            return true;
        if (Consoles.attached)
            return false;
        return Desktop.windows.some(w => w.address !== address && w.floating && !w.hidden && w.workspace.id === target.workspace.id
            && (!target.floating || w.focusHistoryID < target.focusHistoryID)
            && w.at[0] < at.x + at.width && w.at[0] + w.size[0] > at.x && w.at[1] - 40 < at.y + at.height && w.at[1] + w.size[1] + 25 > at.y);
    }
    readonly property bool small: FocusView.managed[address] === "r"
    readonly property bool wanted: !!target && !!place && !!monitor && !covered && !target.hidden && target.fullscreen !== 2
        && (Consoles.attached || target.workspace.id === monitor.activeWorkspace.id && !Frames.drag) && !Ui.startOn(monitor)
        // A small window of the focus view is a picture. The patched build scales
        // the drawer with it; a layer of its own could not. A summary face covers
        // the whole window.
        && (!small || Consoles.attached && !AppStore.widgets[target.title])

    visible: wanted
    screen: Desktop.screenNamed(monitor?.name)
    color: Theme.surfaceAlt
    // Anchored to the bottom and right alone, the patched build lays it inside
    // the window's corner, under an app's own header. Margins give its place
    // either way, which is where its repaints are noted.
    readonly property bool inside: Consoles.applied[address]?.under !== undefined
    anchors {
        top: !win.inside
        left: !win.inside
        bottom: win.inside
        right: win.inside
    }
    margins {
        left: place && !inside ? place.x - (monitor?.x ?? 0) : 0
        top: place && !inside ? place.y - (monitor?.y ?? 0) : 0
        right: place && inside && screen ? screen.width - (place.x - (monitor?.x ?? 0)) - place.width : 0
        bottom: place && inside && screen ? screen.height - (place.y - (monitor?.y ?? 0)) - place.height : 0
    }
    implicitWidth: Math.max(1, place?.width ?? 1)
    implicitHeight: Math.max(1, place?.height ?? 1)
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.namespace: "modern-console@" + modelData
    WlrLayershell.layer: WlrLayer.Top
    // Asking for none keeps a drawer that opens under the agent panel from
    // taking the keyboard off it.
    WlrLayershell.keyboardFocus: Ui.agentOpen ? WlrKeyboardFocus.None : WlrKeyboardFocus.OnDemand

    function engage() {
        if (Consoles.engaged !== address) {
            Consoles.engaged = address;
            if (Desktop.activeAddress !== address)
                Desktop.dispatch("hl.dsp.focus({ window = 'address:" + address + "' })");
        }
        input.forceActiveFocus();
    }

    function submit(text) {
        Consoles.submit(address, text);
        input.forceActiveFocus();
    }

    HyprlandFocusGrab {
        id: grab
        windows: [win]
        onCleared: if (Consoles.engaged === win.address)
            Consoles.engaged = ""
    }

    // The grab follows the drawer's own surface being up.
    // Not while the agent panel is over it: the keyboard is the panel's.
    readonly property bool holds: visible && !small && !Ui.agentOpen && Consoles.engaged === address
    onHoldsChanged: {
        grab.active = holds;
        if (holds)
            input.forceActiveFocus();
    }
    onTabChanged: if (tab && input.text !== tab.input)
        input.text = tab.input

    Item {
        id: drawer
        anchors.fill: parent

        NumberAnimation on opacity {
            from: 0
            to: 1
            duration: Theme.ms(Theme.motion.fast)
        }

        Keys.onEscapePressed: Consoles.hide(win.address)

        TapHandler {
            onPressedChanged: if (pressed)
                win.engage()
        }

        Rectangle {
            width: win.side ? 1 : parent.width
            height: win.side ? parent.height : 1
            color: Theme.border
        }

        // The edge that faces the app.
        MouseArea {
            id: handle
            property real from: 0
            property real size: 0

            z: 2
            width: win.side ? 9 : parent.width
            height: win.side ? parent.height : 9
            hoverEnabled: true
            preventStealing: true
            cursorShape: win.side ? Qt.SizeHorCursor : Qt.SizeVerCursor

            // The surface moves under the pointer as it grows, so positions are
            // read against the edge that stays put.
            function reach(mouse) {
                return win.side ? win.implicitWidth - mouse.x : win.implicitHeight - mouse.y;
            }
            onPressed: mouse => {
                from = reach(mouse);
                size = Consoles.applied[win.address]?.size ?? 0;
            }
            onPositionChanged: mouse => {
                if (!pressed)
                    return;
                const now = reach(mouse);
                if (Math.abs(now - from) >= 4)
                    Consoles.resize(win.address, (Consoles.applied[win.address]?.size ?? size) + now - from);
            }
            onDoubleClicked: Consoles.reset(win.address)

            // The prototype's grip is a Tab stop with keys of its own.
            activeFocusOnTab: true
            Keys.onPressed: event => {
                if (event.modifiers & (Qt.ControlModifier | Qt.MetaModifier | Qt.AltModifier))
                    return;
                const step = event.modifiers & Qt.ShiftModifier ? 64 : 16;
                const now = Consoles.applied[win.address]?.size ?? 0;
                // Past either end is clamped to it.
                const to = event.key === (win.side ? Qt.Key_Left : Qt.Key_Up) ? now + step
                    : event.key === (win.side ? Qt.Key_Right : Qt.Key_Down) ? now - step
                    : event.key === Qt.Key_PageUp ? now + 64
                    : event.key === Qt.Key_PageDown ? now - 64
                    : event.key === Qt.Key_Home ? 0
                    : event.key === Qt.Key_End ? 100000 : null;
                if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter)
                    Consoles.reset(win.address);
                else if (to !== null)
                    Consoles.resize(win.address, to);
                else
                    return;
                event.accepted = true;
            }

            readonly property bool lit: containsMouse || pressed || activeFocus

            Rectangle {
                anchors.centerIn: parent
                width: win.side ? 2 : 32
                height: win.side ? 32 : 2
                radius: Theme.radius.control
                color: handle.lit ? Theme.accent : Theme.textMuted
                opacity: handle.lit ? 1 : 0.4
            }
            Rectangle {
                anchors.fill: parent
                visible: handle.activeFocus
                color: "transparent"
                border.color: Theme.focusRing
                border.width: 2
            }

            Tooltip {
                target: handle
                shown: handle.containsMouse && !handle.pressed
                text: "Drag to resize, double-click to reset"
            }
        }

        Item {
            id: head
            x: win.side ? 1 : 0
            y: win.side ? 0 : 9
            width: parent.width - x
            height: win.side ? 31 : 27

            Rectangle {
                anchors.bottom: parent.bottom
                width: parent.width
                height: 1
                color: Theme.border
            }

            Icon {
                id: mark
                x: 12
                anchors.verticalCenter: strip.verticalCenter
                visible: head.width > 280
                name: "terminal"
                size: 12
                color: Theme.accent
            }

            ListView {
                id: strip
                x: mark.visible ? 32 : 12
                anchors.bottom: parent.bottom
                width: Math.min(contentWidth, head.width - x - controls.width - 44)
                height: 26
                orientation: ListView.Horizontal
                boundsBehavior: Flickable.StopAtBounds
                clip: true
                model: win.all?.list ?? []
                currentIndex: win.all ? win.all.list.findIndex(t => t.id === win.all.active) : -1
                highlightMoveDuration: 0

                WheelHandler {
                    onWheel: event => strip.contentX = Math.max(0, Math.min(strip.contentWidth - strip.width, strip.contentX - event.angleDelta.y / 4))
                }

                delegate: Rectangle {
                    id: entry
                    required property var modelData
                    readonly property bool current: modelData.id === win.all?.active

                    width: title.width + 36
                    height: 26
                    color: current ? Theme.controlBg : "transparent"

                    activeFocusOnTab: current
                    Keys.onPressed: event => {
                        const list = win.all?.list ?? [];
                        const at = list.findIndex(t => t.id === entry.modelData.id);
                        const to = event.key === Qt.Key_Left ? (at + list.length - 1) % list.length
                            : event.key === Qt.Key_Right ? (at + 1) % list.length
                            : event.key === Qt.Key_Home ? 0
                            : event.key === Qt.Key_End ? list.length - 1 : -1;
                        if (to >= 0) {
                            Consoles.select(win.address, list[to].id);
                            Qt.callLater(() => strip.itemAtIndex(to)?.forceActiveFocus(Qt.TabFocusReason));
                        } else if (event.key === Qt.Key_Delete) {
                            Consoles.closeTab(win.address, entry.modelData.id);
                        } else {
                            return;
                        }
                        event.accepted = true;
                    }

                    MouseArea {
                        id: over
                        anchors.fill: parent
                        hoverEnabled: true
                        acceptedButtons: Qt.LeftButton | Qt.MiddleButton
                        cursorShape: Qt.PointingHandCursor
                        onClicked: event => {
                            if (event.button === Qt.MiddleButton) {
                                Consoles.closeTab(win.address, entry.modelData.id);
                            } else {
                                Consoles.select(win.address, entry.modelData.id);
                                win.engage();
                            }
                        }
                        PressFeedback {}
                    }

                    Label {
                        id: title
                        x: 10
                        anchors.verticalCenter: parent.verticalCenter
                        width: Math.min(implicitWidth, head.width > 360 ? 110 : 64)
                        text: Consoles.titleOf(entry.modelData)
                        font.pixelSize: 11
                        font.weight: Font.Medium
                        color: entry.current ? Theme.text : Theme.textMuted
                    }

                    Rectangle {
                        anchors.right: parent.right
                        anchors.rightMargin: 4
                        anchors.verticalCenter: parent.verticalCenter
                        width: 18
                        height: 18
                        radius: Theme.radius.control
                        color: cross.containsMouse ? Theme.controlHover : "transparent"
                        opacity: cross.containsMouse ? 1 : entry.current || over.containsMouse ? 0.7 : 0

                        Icon {
                            anchors.centerIn: parent
                            name: "x"
                            size: 11
                        }
                        MouseArea {
                            id: cross
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: Consoles.closeTab(win.address, entry.modelData.id)
                            PressFeedback {}
                        }
                    }

                    Rectangle {
                        anchors.fill: parent
                        visible: entry.activeFocus
                        color: "transparent"
                        border.color: Theme.focusRing
                        border.width: 2
                    }

                    // The underline grows out from the middle of the chosen tab.
                    Rectangle {
                        anchors.bottom: parent.bottom
                        anchors.horizontalCenter: parent.horizontalCenter
                        width: entry.current ? parent.width : 0
                        height: 2
                        color: Theme.accent

                        Behavior on width {
                            NumberAnimation {
                                duration: Theme.ms(167)
                                easing.type: Easing.BezierSpline
                                easing.bezierCurve: [0.1, 0.9, 0.2, 1, 1, 1]
                            }
                        }
                    }
                }
            }

            IconButton {
                anchors.verticalCenter: strip.verticalCenter
                x: strip.x + strip.width + 2
                size: 24
                icon: "plus"
                iconSize: 13
                tip: "New tab"
                onClicked: {
                    Consoles.addTab(win.address);
                    win.engage();
                }
            }

            Row {
                id: controls
                anchors.right: parent.right
                anchors.rightMargin: 8
                anchors.verticalCenter: strip.verticalCenter
                spacing: 2

                Label {
                    anchors.verticalCenter: parent.verticalCenter
                    visible: head.width >= 440
                    rightPadding: 6
                    text: "Esc to close"
                    font.pixelSize: 10
                    color: Theme.textMuted
                }
                IconButton {
                    readonly property bool can: Consoles.canSide(win.address)

                    size: 24
                    icon: win.side ? "panel-bottom" : "panel-right"
                    iconSize: 13
                    opacity: can ? 1 : 0.35
                    tip: can ? win.side ? "Dock console to the bottom" : "Dock console to the side"
                        : Consoles.layout === "side" ? "Side by side returns when this window is wider" : "Widen this window to dock the console at the side"
                    onClicked: if (can)
                        Consoles.dock(!win.side)
                }
                IconButton {
                    size: 24
                    icon: "x"
                    iconSize: 13
                    tip: "Close console"
                    onClicked: Consoles.hide(win.address)
                }
            }
        }

        Transcript {
            id: said
            activeFocusOnTab: true
            Keys.onPressed: event => {
                const to = event.key === Qt.Key_Up ? contentY - 40
                    : event.key === Qt.Key_Down ? contentY + 40
                    : event.key === Qt.Key_PageUp ? contentY - height
                    : event.key === Qt.Key_PageDown ? contentY + height
                    : event.key === Qt.Key_Home ? 0
                    : event.key === Qt.Key_End ? contentHeight : null;
                if (to === null)
                    return;
                contentY = Math.max(0, Math.min(to, contentHeight - height));
                event.accepted = true;
            }
            x: head.x
            anchors.top: head.bottom
            anchors.bottom: ideas.top
            width: head.width
            nameWidth: 40
            edgeY: 8
            messages: [
                {
                    from: "app",
                    text: Consoles.intro(win.address)
                }
            ].concat(win.tab?.messages ?? [])
        }

        Rectangle {
            x: said.x
            y: said.y
            width: said.width
            height: said.height
            visible: said.activeFocus
            color: "transparent"
            border.color: Theme.focusRing
            border.width: 2
        }

        // Suggestions, until something has been asked.
        Flow {
            id: ideas
            readonly property bool shown: (win.tab?.messages.length ?? 0) === 0

            x: head.x + 12
            anchors.bottom: form.top
            anchors.bottomMargin: shown ? 8 : 0
            width: head.width - 24
            height: shown ? implicitHeight : 0
            visible: shown
            spacing: 6

            Repeater {
                model: Consoles.suggestionsFor(win.address)

                Choice {
                    id: idea
                    required property string modelData
                    width: suggestion.implicitWidth + 18
                    height: 27
                    fill: "transparent"
                    border.color: Theme.border
                    name: modelData
                    onClicked: {
                        win.engage();
                        win.submit(modelData);
                    }

                    Label {
                        id: suggestion
                        anchors.centerIn: parent
                        text: idea.modelData
                        font.pixelSize: 11
                        color: Theme.textMuted
                    }
                }
            }
        }

        Item {
            id: form
            x: head.x
            anchors.bottom: parent.bottom
            width: head.width
            height: 37

            Rectangle {
                width: parent.width
                height: 1
                color: Theme.border
            }

            Text {
                x: 12
                anchors.verticalCenter: parent.verticalCenter
                text: ">"
                color: Theme.accent
                font.family: Theme.mono
                font.pixelSize: 12
            }

            FocusRing {
                field: input
            }

            TextInput {
                id: input
                x: 28
                anchors.verticalCenter: parent.verticalCenter
                width: parent.width - 62
                height: 18
                verticalAlignment: TextInput.AlignVCenter
                color: Theme.text
                selectionColor: "#0041ab"
                selectedTextColor: "white"
                font.family: Theme.font
                font.pixelSize: 12
                clip: true
                onTextEdited: if (win.tab)
                    Consoles.update(win.address, win.tab.id, {
                        input: text,
                        recalled: null
                    })
                onAccepted: win.submit(text)
                Keys.onUpPressed: Consoles.recall(win.address, win.tab.id, -1)
                Keys.onDownPressed: Consoles.recall(win.address, win.tab.id, 1)
                Keys.onEscapePressed: Consoles.hide(win.address)

                Label {
                    anchors.verticalCenter: parent.verticalCenter
                    visible: !input.text
                    width: input.width
                    text: "Ask " + win.name + " something, or /help"
                    color: Theme.textMuted
                }
            }

            IconButton {
                anchors.right: parent.right
                anchors.rightMargin: 8
                anchors.verticalCenter: parent.verticalCenter
                size: 24
                icon: "corner-down-left"
                iconSize: 13
                tip: "Send"
                enabled: !!input.text.trim()
                onClicked: win.submit(input.text)
            }
        }
    }
}
