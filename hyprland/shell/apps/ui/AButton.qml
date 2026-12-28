import QtQuick
import qs.services
import qs.components

// The prototype's app Button: default, accent, ghost or danger, with an icon
// and words, or whatever is put inside it.
Rectangle {
    id: root

    property string variant: "default"
    property bool active: false
    property string text
    property string icon
    property int iconSize: 12
    property bool iconFill: false
    property bool mono: false
    property string name
    property string tip
    property bool compact: false // in a header: 28px high and at least 28 wide
    property bool primary: false // stays in a narrow header
    property color tint: "transparent" // overrides the ink
    default property alias content: extra.data
    readonly property bool filled: variant === "accent" || (variant === "default" && active)
    readonly property color ink: tint.a > 0 ? tint : filled ? Theme.accentText : variant === "danger" ? Theme.dangerInk : Theme.text
    readonly property bool hovered: mouse.containsMouse

    signal clicked

    implicitWidth: Math.max(compact ? 28 : 0, row.implicitWidth + 22)
    // a line of words is 18px tall; an icon alone is its own height
    implicitHeight: compact ? 28 : text !== "" ? Math.max(32, extra.childrenRect.height + 14) : (icon !== "" ? iconSize : extra.childrenRect.height) + 14
    color: {
        const base = filled ? Theme.accent : variant === "ghost" || variant === "danger" ? Theme.alpha(Theme.surface, 0) : Theme.surface;
        if (!mouse.containsMouse || !enabled)
            return base;
        // the demo washes 8% of the label over it and brightens it by 1.12
        return base.a > 0 ? Theme.brighter(Qt.tint(base, Theme.alpha(root.ink, 0.08)), 1.12) : Theme.alpha(root.ink, 0.09);
    }
    border.color: filled ? Theme.accent : variant === "danger" ? Theme.danger : variant === "ghost" ? "transparent" : Theme.border
    radius: Theme.radius.control
    opacity: enabled ? 1 : 0.5
    activeFocusOnTab: enabled
    Accessible.role: Accessible.Button
    Accessible.name: name || text || tip

    function activate() {
        if (!enabled)
            return;
        press.tap();
        clicked();
    }

    Keys.onReturnPressed: activate()
    Keys.onEnterPressed: activate()
    Keys.onSpacePressed: activate()

    Row {
        id: row
        anchors.centerIn: parent
        spacing: 6

        Icon {
            anchors.verticalCenter: parent.verticalCenter
            visible: root.icon !== ""
            name: root.icon
            size: root.iconSize
            color: root.ink
        }

        AText {
            anchors.verticalCenter: parent.verticalCenter
            visible: root.text !== ""
            text: root.text
            size: 12
            mono: root.mono
            color: root.ink
            font.weight: Font.Medium
        }

        Item {
            id: extra
            anchors.verticalCenter: parent.verticalCenter
            visible: children.length > 0
            implicitWidth: childrenRect.width
            implicitHeight: childrenRect.height
        }
    }

    Rectangle {
        anchors.fill: parent
        anchors.margins: -3
        visible: root.activeFocus && !mouse.pressedLast
        color: "transparent"
        border.color: Theme.focusRing
        border.width: 2
        radius: root.radius > 0 ? root.radius + 3 : 0
    }

    Keys.onPressed: event => {
        mouse.pressedLast = false;
        event.accepted = false;
    }

    onActiveFocusChanged: if (!activeFocus && Window.active)
        mouse.pressedLast = false

    MouseArea {
        id: mouse
        property bool pressedLast: false

        anchors.fill: parent
        hoverEnabled: true
        cursorShape: root.enabled ? Qt.PointingHandCursor : Qt.ArrowCursor
        onPressed: {
            pressedLast = true;
            root.forceActiveFocus(Qt.MouseFocusReason);
        }
        onClicked: root.clicked()

        PressFeedback {
            id: press
        }
    }

    Tooltip {
        target: root
        text: root.tip
        shown: root.tip !== "" && mouse.containsMouse && !mouse.pressed
    }
}
