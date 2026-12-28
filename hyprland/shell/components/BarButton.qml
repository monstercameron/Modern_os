import QtQuick
import qs.services

// The prototype's window-control button: quiet until the pointer is on it.
Rectangle {
    id: root

    property string icon
    property int iconSize: 16
    property bool expanded: false // the thing it opens is open
    property bool danger: false
    property bool small: false
    property string tip
    readonly property bool hovered: mouse.containsMouse && enabled
    readonly property color ink: hovered && danger ? Theme.danger : hovered || expanded ? Theme.text : Theme.textMuted

    signal clicked

    // A stop for the arrows along the bar.
    readonly property bool barThin: true
    function barStop() {
        clicked();
    }

    default property alias content: holder.data

    implicitWidth: small ? 24 : 28
    implicitHeight: implicitWidth
    radius: Theme.radius.control
    color: hovered ? (danger ? Theme.alpha(Theme.danger, mouse.pressed ? 0.28 : 0.18) : mouse.pressed ? Theme.controlActive : Theme.controlHover)
        : expanded ? Theme.accentSoft : "transparent"

    Behavior on color {
        ColorAnimation {
            duration: Theme.ms(Theme.motion.fast)
        }
    }

    Icon {
        visible: root.icon !== ""
        anchors.centerIn: parent
        name: root.icon
        size: root.iconSize
        color: root.ink
    }

    Item {
        id: holder
        anchors.fill: parent
    }

    MouseArea {
        id: mouse
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: root.enabled ? Qt.PointingHandCursor : Qt.ArrowCursor
        onClicked: root.clicked()
        PressFeedback {}
    }

    // Reached with Tab, the label shows at once, as in the prototype. Any other
    // key puts it away.
    property bool tabbed: false
    onActiveFocusChanged: if (!activeFocus)
        tabbed = false
    Keys.onPressed: event => {
        tabbed = false;
        event.accepted = false;
    }
    Keys.onReleased: event => {
        if (event.key === Qt.Key_Tab || event.key === Qt.Key_Backtab)
            tabbed = true;
    }

    Tooltip {
        target: root
        text: root.tip
        shown: ((mouse.containsMouse && !mouse.pressed) || (root.tabbed && root.activeFocus)) && !root.expanded
    }
}
