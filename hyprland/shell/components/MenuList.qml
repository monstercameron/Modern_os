import QtQuick
import QtQuick.Effects
import qs.services

// A context menu as the prototype draws it (components/ContextMenu.jsx). Each
// item is one of
//   { text, glyph, run, checked, disabled, note, submenu: [items] }
//   { separator: true }
// Arrows, Home and End move; Right opens a submenu; Left or Esc closes it.
FocusScope {
    id: root

    property var items: []
    property int current: -1
    property int expanded: -1
    property bool nested: false // this is a submenu
    // Opened from a bare surface, the prototype's menu holds focus itself and
    // wears the ring.
    property bool ringed: false
    property var trail: [] // the pointer's last places
    property int aimed: -1 // the row to light once the grace runs out
    readonly property bool hovered: over.hovered
    signal picked
    signal back

    readonly property bool checkable: items.some(i => i.checked !== undefined)
    readonly property bool branching: items.some(i => !!i.submenu)
    readonly property real panelWidth: {
        let widest = 0;
        for (const item of items)
            widest = Math.max(widest, metrics.advanceWidth(item.text ?? ""));
        return Math.max(200, Math.ceil(widest) + 41 + 13 + (checkable ? 20 : 0) + (branching ? 20 : 0));
    }

    // A submenu hangs outside, so opening one does not move this menu.
    implicitWidth: panel.width
    implicitHeight: panel.height

    onItemsChanged: {
        pending.stop();
        current = -1;
        expanded = -1;
    }

    function point(i) {
        current = i;
        expanded = items[i].submenu && !items[i].disabled ? i : -1;
    }

    // Whether the pointer is on its way into the open submenu: inside the
    // triangle between where it was and the submenu's near side.
    function headingFor(from, to) {
        const rect = {
            x: sub.x,
            y: sub.y,
            width: sub.item.implicitWidth,
            height: sub.item.implicitHeight
        };
        const near = from.x < rect.x + rect.width / 2 ? rect.x : rect.x + rect.width;
        const top = {
            x: near,
            y: rect.y - 20
        };
        const bottom = {
            x: near,
            y: rect.y + rect.height + 20
        };
        const side = (a, b) => (to.x - b.x) * (a.y - b.y) - (a.x - b.x) * (to.y - b.y);
        const sides = [side(from, top), side(top, bottom), side(bottom, from)];
        return sides.every(s => s >= 0) || sides.every(s => s <= 0);
    }

    // Cutting across other items on the way to a submenu must not close it.
    function move(i, to) {
        trail = trail.slice(-3).concat([to]);
        pending.stop();
        if (sub.item && expanded !== i) {
            const from = trail.find(p => p.x !== to.x || p.y !== to.y);
            if (from && headingFor(from, to)) {
                aimed = i;
                pending.start();
                return;
            }
        }
        point(i);
    }

    Timer {
        id: pending
        interval: 300
        onTriggered: root.point(root.aimed)
    }

    HoverHandler {
        id: over
    }

    function actionable(i) {
        return i >= 0 && i < items.length && !items[i].separator;
    }

    function step(way) {
        let i = current;
        for (let n = 0; n < items.length; n++) {
            i = (i + way + items.length) % items.length;
            if (actionable(i))
                break;
        }
        current = i;
        expanded = -1;
    }

    function choose(i, byKey) {
        const item = items[i];
        if (!item || item.separator || item.disabled)
            return;
        if (item.submenu) {
            expanded = i;
            if (byKey)
                Qt.callLater(() => {
                    if (sub.item) {
                        sub.item.current = 0;
                        sub.item.forceActiveFocus();
                    }
                });
            return;
        }
        // Running it can rebuild these rows, so close the menu first.
        const run = item.run;
        root.picked();
        if (run)
            run();
    }

    Keys.onPressed: event => {
        event.accepted = true;
        if (event.key === Qt.Key_Down)
            step(1);
        else if (event.key === Qt.Key_Up)
            step(current < 0 ? 0 : -1);
        else if (event.key === Qt.Key_Home) {
            current = -1;
            step(1);
        } else if (event.key === Qt.Key_End) {
            current = 0;
            step(-1);
        } else if (event.key === Qt.Key_Right && items[current]?.submenu)
            choose(current, true);
        else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter || event.key === Qt.Key_Space)
            choose(current, true);
        else if (event.key === Qt.Key_Escape || event.key === Qt.Key_Left) {
            if (expanded >= 0)
                expanded = -1;
            else if (nested || event.key === Qt.Key_Escape)
                root.back();
        } else if (event.key === Qt.Key_Tab || event.key === Qt.Key_Backtab)
            root.picked();
        else
            event.accepted = false;
    }

    FontMetrics {
        id: metrics
        font.family: Theme.font
        font.pixelSize: 14
        font.weight: Font.Medium
    }

    // It drops into place on the prototype's spring.
    opacity: Math.min(1, enter.value)
    scale: 0.95 + 0.05 * enter.value
    transform: Translate {
        y: -4 * (1 - enter.value)
    }
    Component.onCompleted: replay()

    Spring {
        id: enter
        to: 1
        stiffness: 400
        damping: 30
        mass: 0.8
    }

    function replay() {
        if (Theme.ms(100) === 0)
            return;
        enter.velocity = 0;
        enter.value = 0;
        enter.running = true;
    }

    // Tailwind's shadow-xl.
    RectangularShadow {
        anchors.fill: panel
        offset.y: 20
        blur: 25
        spread: -5
        color: Qt.rgba(0, 0, 0, 0.1)
    }

    RectangularShadow {
        anchors.fill: panel
        offset.y: 8
        blur: 10
        spread: -6
        color: Qt.rgba(0, 0, 0, 0.1)
    }

    Rectangle {
        id: panel
        width: root.panelWidth
        height: column.implicitHeight + 10
        color: Theme.surface
        border.color: root.ringed ? Theme.focusRing : Theme.border
        border.width: root.ringed ? 2 : 1
        radius: Theme.radius.control

        // Clicks between the rows stay with the menu.
        MouseArea {
            anchors.fill: parent
            acceptedButtons: Qt.AllButtons
        }

        Column {
            id: column
            x: 1
            y: 5
            width: panel.width - 2

            Repeater {
                id: rows
                model: root.items

                Item {
                    id: row
                    required property var modelData
                    required property int index

                    // Not while the cursor is in the submenu: the parent then only shows it is open.
                    readonly property bool lit: root.current === index && !modelData.separator && !(root.expanded === index && sub.item && sub.item.current >= 0)

                    width: column.width
                    height: modelData.separator ? 9 : modelData.note ? 48 : 32

                    Rectangle {
                        visible: !!row.modelData.separator
                        y: 4
                        width: parent.width
                        height: 1
                        color: Theme.border
                    }

                    Rectangle {
                        visible: !row.modelData.separator
                        anchors.fill: parent
                        color: row.lit ? (row.modelData.disabled ? Theme.alpha(Theme.text, 0.12) : Theme.accent)
                            : root.expanded === row.index ? Theme.alpha(Theme.accent, 0.3) : "transparent"

                        readonly property color ink: row.modelData.disabled ? Theme.textMuted : row.lit ? Theme.accentText : Theme.text

                        Text {
                            x: 12
                            width: 20
                            anchors.verticalCenter: parent.verticalCenter
                            horizontalAlignment: Text.AlignHCenter
                            text: row.modelData.glyph === "▦" ? "" : row.modelData.glyph ?? ""
                            color: parent.ink
                            opacity: 0.8
                            // The faces the demo's browser falls back to for these.
                            font.family: Theme.mono
                            // Colour emoji sit a size larger in the browser.
                            font.pixelSize: /[\uD800-\uDFFF\uFE0F]/.test(text) ? 16 : 14
                            textFormat: Text.PlainText
                        }

                        GridGlyph {
                            visible: row.modelData.glyph === "▦"
                            x: 16
                            anchors.verticalCenter: parent.verticalCenter
                            ink: parent.ink
                        }

                        Column {
                            x: 40
                            anchors.verticalCenter: parent.verticalCenter

                            Label {
                                text: row.modelData.text ?? ""
                                color: row.modelData.disabled ? Theme.textMuted : row.lit ? Theme.accentText : Theme.text
                                font.pixelSize: 14
                                font.weight: Font.Medium
                            }

                            Label {
                                visible: !!row.modelData.note
                                text: row.modelData.note ?? ""
                                color: Theme.textMuted
                                font.pixelSize: 11
                            }
                        }

                        Label {
                            // Each mark starts a 12px box of its own, as in the prototype.
                            x: parent.width - (root.branching ? 44 : 24)
                            anchors.verticalCenter: parent.verticalCenter
                            visible: row.modelData.checked === true
                            text: "✓"
                            color: parent.ink
                            font.family: Theme.mono
                            font.pixelSize: 14
                        }

                        Label {
                            x: parent.width - 24
                            anchors.verticalCenter: parent.verticalCenter
                            visible: !!row.modelData.submenu
                            text: "▸"
                            color: parent.ink
                            font.family: Theme.mono
                            font.pixelSize: 14
                        }
                    }

                    MouseArea {
                        anchors.fill: parent
                        enabled: !row.modelData.separator
                        hoverEnabled: true
                        cursorShape: row.modelData.disabled ? Qt.ForbiddenCursor : Qt.PointingHandCursor
                        onPositionChanged: mouse => root.move(row.index, row.mapToItem(root, mouse.x, mouse.y))
                        onExited: if (root.current === row.index && root.expanded < 0) root.current = -1
                        onClicked: root.choose(row.index, false)
                        PressFeedback {
                            enabled: !row.modelData.disabled
                            ink: row.lit ? Theme.accentText : Theme.text
                        }
                    }
                }
            }
        }
    }

    // Beside the row: to the right, or to the left if that runs off screen.
    Loader {
        id: sub
        active: root.expanded >= 0
        x: {
            if (!item)
                return panel.width - 2;
            const screen = root.Window.width || 100000;
            const right = root.x + panel.width - 2;
            return right + item.implicitWidth + 8 > screen ? 2 - item.implicitWidth : panel.width - 2;
        }
        y: {
            if (root.expanded < 0 || !item)
                return 0;
            const row = rows.itemAt(root.expanded);
            if (!row)
                return 0;
            const screen = root.Window.height || 100000;
            return Math.max(8 - root.y, Math.min(column.y + row.y - 5, screen - item.implicitHeight - 8 - root.y));
        }
        source: active ? "MenuList.qml" : ""
        onLoaded: {
            item.nested = true;
            item.items = Qt.binding(() => root.items[root.expanded]?.submenu ?? []);
            item.picked.connect(root.picked);
            item.back.connect(() => {
                root.expanded = -1;
                root.forceActiveFocus();
            });
            item.hoveredChanged.connect(() => pending.stop());
            Qt.callLater(() => sub.item?.replay());
        }
    }

    onExpandedChanged: if (sub.item && expanded >= 0)
        sub.item.replay()
}
