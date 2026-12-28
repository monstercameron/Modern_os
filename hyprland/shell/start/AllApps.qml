import QtQuick
import qs.services
import qs.components

// Every app by name under letter headings, with the alphabet to jump by.
// The prototype's AppList: a header, one column in the middle of the screen,
// and a grid of letters that a heading opens.
FocusScope {
    id: root

    // The "launcher" effect switch: off, nothing here swings, glides or fades.
    readonly property bool animated: Theme.allows("launcher")
    function ms(value) {
        return animated ? Theme.ms(value) : 0;
    }

    // How much of the screen the prototype's half-screen tail is measured from.
    property real screenHeight: height
    property bool jumping: false
    // The row with the keyboard, and whether the keyboard put it there.
    property int current: -1
    property bool keyboard: false
    // The same for the header button: 0 rows, 1 "Back to tiles".
    property bool atButton: false
    property string cell: ""

    signal opened(var tile, bool keep)
    // The icon that was pressed, for the window to open out of.
    property Item from: null
    signal back

    readonly property var alphabet: ["#"].concat("abcdefghijklmnopqrstuvwxyz".split(""))

    // [{ letter, apps: [{ tile, index }] }], empty letters left out.
    readonly property var groups: {
        const sorted = Apps.board.filter(t => Apps.isApp(t)).sort((a, b) => a.name.localeCompare(b.name));
        const letterOf = name => /^[a-z]/i.test(name) ? name.charAt(0).toLowerCase() : "#";
        const out = [];
        let index = 0;
        for (const letter of alphabet) {
            const found = sorted.filter(t => letterOf(t.name) === letter);
            if (found.length)
                out.push({
                    letter: letter,
                    apps: found.map(t => ({
                                tile: t,
                                index: index++
                            }))
                });
        }
        return out;
    }
    readonly property var flat: groups.reduce((all, g) => all.concat(g.apps.map(a => a.tile)), [])
    readonly property var present: groups.map(g => g.letter)

    function sectionTop(letter) {
        let y = 0;
        for (const group of groups) {
            if (group.letter === letter)
                return y;
            y += 64 + group.apps.length * 48;
        }
        return -1;
    }

    function rowTop(index) {
        let y = 0;
        for (const group of groups) {
            const first = group.apps[0].index;
            if (index < first + group.apps.length)
                return y + 64 + (index - first) * 48;
            y += 64 + group.apps.length * 48;
        }
        return 0;
    }

    // The tick on a row that opened something and stayed here.
    signal marked(string id)

    function clampY(y) {
        return Math.max(0, Math.min(scroller.contentHeight - scroller.height, y));
    }

    function scrollTo(y, smooth) {
        glide.stop();
        if (!smooth) {
            scroller.contentY = clampY(y);
            return;
        }
        glide.to = clampY(y);
        glide.start();
    }

    function focusRow(index, byKey) {
        if (!flat.length)
            return;
        current = Math.max(0, Math.min(flat.length - 1, index));
        keyboard = byKey;
        atButton = false;
        const top = rowTop(current);
        if (top < scroller.contentY)
            scrollTo(top, false);
        else if (top + 48 > scroller.contentY + scroller.height)
            scrollTo(top + 48 - scroller.height, false);
    }

    function jumpTo(letter, byKey) {
        const top = sectionTop(letter);
        if (top < 0)
            return;
        current = groups.find(g => g.letter === letter).apps[0].index;
        keyboard = byKey;
        atButton = false;
        scrollTo(top - 8, ms(100) > 0);
    }

    function openGrid(letter) {
        jumping = true;
        cell = present[0] ?? "";
        grid.byKey = false;
        grid.opener = letter;
    }

    function closeGrid() {
        jumping = false;
        forceActiveFocus();
    }

    // Arrows walk the alphabet as it is laid out.
    function walk(key) {
        const cols = grid.cols;
        const all = present;
        const from = all.indexOf(cell);
        grid.byKey = true;
        if (from < 0) {
            cell = all[0] ?? "";
            return;
        }
        if (key === Qt.Key_Left || key === Qt.Key_Right) {
            cell = all[from + (key === Qt.Key_Right ? 1 : -1)] ?? cell;
            return;
        }
        const sign = key === Qt.Key_Down ? 1 : -1;
        const spot = letter => {
            const i = alphabet.indexOf(letter);
            return {
                row: Math.floor(i / cols),
                col: i % cols
            };
        };
        const here = spot(cell);
        const beyond = all.filter(l => (spot(l).row - here.row) * sign > 0);
        beyond.sort((a, b) => Math.abs(spot(a).row - here.row) - Math.abs(spot(b).row - here.row) || Math.abs(spot(a).col - here.col) - Math.abs(spot(b).col - here.col));
        cell = beyond[0] ?? cell;
    }

    Keys.onPressed: event => {
        const ctrl = event.modifiers & (Qt.ControlModifier | Qt.MetaModifier);
        const enter = event.key === Qt.Key_Return || event.key === Qt.Key_Enter;
        event.accepted = true;
        if (event.key === Qt.Key_Escape) {
            if (jumping)
                closeGrid();
            else
                back();
        } else if (jumping) {
            if (event.key === Qt.Key_Left || event.key === Qt.Key_Right || event.key === Qt.Key_Up || event.key === Qt.Key_Down) {
                walk(event.key);
            } else if (enter || event.key === Qt.Key_Space) {
                const letter = cell;
                closeGrid();
                jumpTo(letter, true);
            } else if (present.indexOf(event.text.toLowerCase()) >= 0) {
                const letter = event.text.toLowerCase();
                closeGrid();
                jumpTo(letter, true);
            } else {
                event.accepted = false;
            }
        } else if (enter || event.key === Qt.Key_Space) {
            if (event.isAutoRepeat)
                return;
            if (atButton)
                back();
            else if (current >= 0) {
                from = null;
                opened(flat[current], enter && !!ctrl);
            }
        } else if (event.key === Qt.Key_Home) {
            focusRow(0, true);
        } else if (event.key === Qt.Key_End) {
            focusRow(flat.length - 1, true);
        } else if (event.key === Qt.Key_Down) {
            focusRow(current < 0 ? 0 : current + 1, true);
        } else if (event.key === Qt.Key_Up) {
            focusRow(current < 0 ? 0 : current - 1, true);
        } else if (event.key === Qt.Key_Tab) {
            if (current < 0 && !atButton) {
                atButton = true;
                keyboard = true;
            } else {
                focusRow(atButton ? 0 : current + 1, true);
            }
        } else if (event.key === Qt.Key_Backtab) {
            if (current <= 0) {
                atButton = true;
                current = -1;
                keyboard = true;
            } else {
                focusRow(current - 1, true);
            }
        } else if (!ctrl && event.text.length === 1 && present.indexOf(event.text.toLowerCase()) >= 0) {
            jumpTo(event.text.toLowerCase(), true);
        } else {
            event.accepted = false;
        }
    }

    // Presses on the bare list stay on the list, not on the screen behind.
    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        onClicked: root.forceActiveFocus()
    }

    RoundButton {
        id: tilesButton
        x: 16
        y: 12
        icon: "arrow-up"
        iconSize: 14
        label: "Back to tiles"
        onClicked: root.back()

        Rectangle {
            anchors.fill: parent
            anchors.margins: -4
            visible: root.atButton && root.activeFocus
            color: "transparent"
            border.color: Theme.focusRing
            border.width: 2
            radius: height / 2
        }
    }

    Label {
        id: tally
        x: tilesButton.x + tilesButton.width + 16
        anchors.verticalCenter: tilesButton.verticalCenter
        text: root.flat.length + " apps"
        font.pixelSize: 11
        color: Theme.textMuted
        elide: Text.ElideNone
    }

    Label {
        visible: root.width > 380
        x: tally.x + tally.width + 8
        anchors.verticalCenter: tilesButton.verticalCenter
        text: "· press a letter to jump"
        font.pixelSize: 11
        color: Theme.textMuted
        elide: Text.ElideNone
    }

    Flickable {
        id: scroller
        y: 52
        width: parent.width
        height: parent.height - y
        contentWidth: width
        contentHeight: column.height + root.screenHeight * 0.5
        flickableDirection: Flickable.VerticalFlick
        boundsBehavior: Flickable.StopAtBounds
        // A mouse drag does not scroll; fingers do.
        acceptedButtons: Qt.NoButton
        clip: true

        NumberAnimation {
            id: glide
            target: scroller
            property: "contentY"
            duration: root.ms(300)
            easing.type: Easing.InOutQuad
        }

        Column {
            id: column
            x: Math.round((scroller.width - width) / 2)
            width: Math.min(448, scroller.width - 48)

            Repeater {
                model: root.groups

                Column {
                    id: section
                    required property var modelData

                    width: column.width

                    Item {
                        width: parent.width
                        height: 64

                        Rectangle {
                            y: 12
                            width: 44
                            height: 44
                            color: "transparent"
                            border.color: Theme.accent
                            border.width: 2

                            Label {
                                x: 6
                                anchors.bottom: parent.bottom
                                anchors.bottomMargin: 6
                                height: 24
                                verticalAlignment: Text.AlignVCenter
                                text: section.modelData.letter
                                font.pixelSize: 24
                                font.weight: Font.Light
                            }

                            MouseArea {
                                anchors.fill: parent
                                cursorShape: Qt.PointingHandCursor
                                onClicked: root.openGrid(section.modelData.letter)
                                PressFeedback {}
                            }
                        }
                    }

                    Repeater {
                        model: section.modelData.apps

                        Rectangle {
                            id: row
                            required property var modelData
                            readonly property var tile: modelData.tile

                            width: section.width
                            height: 48
                            color: area.containsMouse ? Theme.controlHover : "transparent"

                            Rectangle {
                                id: square
                                y: 4
                                width: 40
                                height: 40
                                color: Theme.tileColor(row.tile.color)

                                Icon {
                                    anchors.centerIn: parent
                                    visible: row.tile.glyph !== ""
                                    name: row.tile.glyph
                                    size: 20
                                    color: Theme.tileText
                                }

                                Image {
                                    anchors.centerIn: parent
                                    visible: row.tile.glyph === ""
                                    width: 24
                                    height: 24
                                    sourceSize: Qt.size(48, 48)
                                    source: row.tile.glyph === "" ? Apps.iconPath(row.tile.entry) : ""
                                }
                            }

                            Label {
                                x: 52
                                width: parent.width - x - 8 - (badge.visible ? badge.implicitWidth + 8 : 0)
                                anchors.verticalCenter: parent.verticalCenter
                                text: row.tile.name
                                font.pixelSize: 15
                                font.weight: Font.Light
                            }

                            Label {
                                id: badge
                                anchors.right: parent.right
                                anchors.rightMargin: 8
                                anchors.verticalCenter: parent.verticalCenter
                                visible: !!Notifications.badges[row.tile.id]
                                text: Notifications.badges[row.tile.id] ?? ""
                                font.pixelSize: 13
                                color: Theme.accentInk
                                elide: Text.ElideNone
                            }

                            LaunchMark {
                                id: tick
                                anchors.fill: parent
                            }

                            Connections {
                                target: root

                                function onMarked(id) {
                                    if (id === row.tile.id)
                                        tick.show();
                                }
                            }

                            Rectangle {
                                anchors.fill: parent
                                visible: root.keyboard && root.activeFocus && root.current === row.modelData.index
                                color: "transparent"
                                border.color: Theme.focusRing
                                border.width: 2
                            }

                            MouseArea {
                                id: area
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onClicked: event => {
                                    root.from = square;
                                    root.current = row.modelData.index;
                                    root.keyboard = false;
                                    root.opened(row.tile, !!(event.modifiers & (Qt.ControlModifier | Qt.MetaModifier)));
                                }
                                PressFeedback {}
                            }
                        }
                    }
                }
            }
        }

        WheelHandler {
            acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
            onWheel: event => {
                glide.stop();
                const delta = event.pixelDelta.y || event.angleDelta.y * 100 / 120;
                scroller.contentY = root.clampY(scroller.contentY - delta);
            }
        }
    }

    // The alphabet, each letter swivelling down into place.
    Rectangle {
        id: grid

        readonly property int cols: Math.max(1, Math.floor((letters.width + 8) / 80))
        readonly property real side: (letters.width - (cols - 1) * 8) / cols
        property bool byKey: false
        property string opener: ""

        anchors.fill: parent
        visible: opacity > 0
        color: Theme.background
        opacity: root.jumping ? 1 : 0

        Behavior on opacity {
            NumberAnimation {
                duration: root.ms(120)
            }
        }

        MouseArea {
            anchors.fill: parent
            enabled: root.jumping
            onClicked: root.closeGrid()
            onWheel: event => event.accepted = true
        }

        Grid {
            id: letters
            x: Math.round((parent.width - width) / 2)
            y: 24
            width: Math.min(576, parent.width - 48)
            columns: grid.cols
            spacing: 8

            Repeater {
                model: root.alphabet

                Item {
                    id: key
                    required property string modelData
                    required property int index
                    readonly property bool there: root.present.indexOf(modelData) >= 0
                    property real turn: 0

                    width: grid.side
                    height: grid.side

                    Connections {
                        target: root

                        function onJumpingChanged() {
                            if (root.jumping && root.ms(100) > 0)
                                swing.restart();
                        }
                    }

                    SequentialAnimation {
                        id: swing

                        PropertyAction {
                            target: key
                            property: "turn"
                            value: -90
                        }
                        PauseAnimation {
                            duration: root.ms(key.index * 12)
                        }
                        NumberAnimation {
                            target: key
                            property: "turn"
                            to: 0
                            duration: root.ms(300)
                            easing.type: Easing.BezierSpline
                            easing.bezierCurve: [0.1, 0.9, 0.2, 1, 1, 1]
                        }
                    }

                    Rectangle {
                        anchors.fill: parent
                        antialiasing: true
                        color: key.there ? Theme.accent : Theme.surface
                        opacity: (key.there ? 1 : 0.5) * (1 + key.turn / 90)

                        transform: Rotation {
                            origin.x: key.width / 2
                            origin.y: key.height / 2
                            axis {
                                x: 1
                                y: 0
                                z: 0
                            }
                            angle: key.turn
                        }

                        Label {
                            x: 8
                            anchors.bottom: parent.bottom
                            anchors.bottomMargin: 8
                            height: 36
                            verticalAlignment: Text.AlignVCenter
                            text: key.modelData
                            font.pixelSize: 30
                            font.weight: Font.Light
                            color: key.there ? Theme.accentText : Theme.textMuted
                        }

                        Rectangle {
                            anchors.fill: parent
                            visible: grid.byKey && root.cell === key.modelData
                            color: "transparent"
                            border.color: Theme.accentText
                            border.width: 2
                        }
                    }

                    MouseArea {
                        anchors.fill: parent
                        enabled: root.jumping && key.there
                        cursorShape: Qt.PointingHandCursor
                        onClicked: {
                            root.closeGrid();
                            root.jumpTo(key.modelData, false);
                        }
                        PressFeedback {}
                    }
                }
            }
        }
    }
}
