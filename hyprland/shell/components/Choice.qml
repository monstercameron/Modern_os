import QtQuick
import qs.services

// The prototype's labelled button (wc-toggle), card (wc-card) and swatch: a
// box that is picked, lights up under the pointer and takes the keyboard.
Rectangle {
    id: root

    property bool chosen: false
    // "toggle" fills with the accent when chosen; "card" takes a ring.
    property string kind: "toggle"
    property color fill: Theme.controlBg
    property color hoverFill: Theme.controlHover
    property string name
    default property alias content: body.data
    readonly property bool hovered: mouse.containsMouse && enabled
    // Whether it was the pointer that last used it.
    readonly property alias byPointer: mouse.pressedLast
    // Set to hold the keyboard without showing a ring, as after a click.
    property bool quietFocus
    readonly property bool filled: kind === "toggle" && chosen
    readonly property color ink: filled ? Theme.accentText : Theme.text

    signal clicked

    activeFocusOnTab: true
    radius: Theme.radius.control
    color: filled ? (hovered ? Theme.accentHover : Theme.accent) : hovered ? hoverFill : fill
    border.color: filled || (kind === "card" && chosen) ? Theme.accent : Theme.controlBorder
    Accessible.role: Accessible.Button
    Accessible.name: name

    Keys.onReturnPressed: activate()
    Keys.onEnterPressed: activate()
    Keys.onSpacePressed: activate()

    function activate() {
        press.tap();
        clicked();
    }

    Behavior on color {
        ColorAnimation {
            duration: Theme.ms(Theme.motion.fast)
        }
    }

    Rectangle {
        anchors.fill: parent
        anchors.margins: -2
        visible: root.kind === "card" && root.chosen
        color: "transparent"
        border.color: Theme.accentSoft
        border.width: 2
        radius: root.radius > 0 ? root.radius + 2 : 0
    }

    Item {
        id: body
        anchors.fill: parent
    }

    // The keyboard's ring, drawn inside as the prototype draws it.
    Rectangle {
        anchors.fill: parent
        visible: root.activeFocus && !mouse.pressedLast && !root.quietFocus
        color: "transparent"
        border.color: root.filled ? Theme.accentText : Theme.focusRing
        border.width: 2
        radius: root.radius
    }

    MouseArea {
        id: mouse
        property bool pressedLast: false

        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onPressed: pressedLast = true
        onClicked: root.clicked()
        PressFeedback {
            id: press
        }
    }

    onActiveFocusChanged: if (!activeFocus) {
        mouse.pressedLast = false;
        quietFocus = false;
    }
}
