import QtQuick
import qs.services

// The prototype's window-control button: an icon that lights up under the pointer.
Rectangle {
    id: root

    property string icon
    property int size: Theme.size.windowControl
    property int iconSize: 16
    property bool danger: false
    property bool checked: false
    property string tip
    readonly property bool hovered: mouse.containsMouse

    signal clicked
    signal rightClicked

    property bool skipStop: false // the bar's arrows step over it
    readonly property bool barThin: true
    function barStop() {
        clicked();
    }

    implicitWidth: size
    implicitHeight: size
    radius: Theme.radius.control
    opacity: enabled ? 1 : 0.35
    color: {
        if (!enabled)
            return "transparent";
        if (mouse.containsMouse)
            return danger ? Theme.danger : mouse.pressed ? Theme.controlActive : Theme.controlHover;
        return checked ? Theme.controlActive : "transparent";
    }

    // A Tab stop, as every button of the prototype's is.
    activeFocusOnTab: true
    Keys.onReturnPressed: keyed()
    Keys.onEnterPressed: keyed()
    Keys.onSpacePressed: keyed()

    function keyed() {
        tabbed = false;
        clicked();
    }

    Rectangle {
        anchors.fill: parent
        visible: root.activeFocusOnTab && root.activeFocus
        color: "transparent"
        border.color: Theme.focusRing
        border.width: 2
        radius: root.radius
    }

    Behavior on color {
        ColorAnimation {
            duration: Theme.ms(Theme.motion.fast)
        }
    }

    Icon {
        anchors.centerIn: parent
        name: root.icon
        size: root.iconSize
        color: root.danger && mouse.containsMouse && root.enabled ? Theme.dangerText : Theme.text
    }

    MouseArea {
        id: mouse
        anchors.fill: parent
        hoverEnabled: true
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        cursorShape: Qt.PointingHandCursor
        onClicked: event => event.button === Qt.RightButton ? root.rightClicked() : root.clicked()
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
        shown: (mouse.containsMouse && !mouse.pressed) || (root.tabbed && root.activeFocus)
    }
}
