import QtQuick
import qs.services
import qs.apps
import qs.components

// A themed one-line field.
Rectangle {
    id: root

    property alias text: input.text
    property string placeholder
    property bool mono: false
    property alias input: input

    signal accepted
    signal edited(string text)
    signal escaped

    property bool placing: false
    function focusIt() {
        placing = true;
        input.forceActiveFocus();
        placing = false;
    }

    implicitWidth: 180
    implicitHeight: 32
    color: Theme.surfaceAlt
    border.color: Theme.border
    radius: Theme.radius.control

    TextInput {
        id: input
        x: 9
        width: parent.width - 18
        height: parent.height
        verticalAlignment: TextInput.AlignVCenter
        color: Theme.text
        selectionColor: "#0041ab"
        selectedTextColor: "white"
        font.family: root.mono ? AppStore.mono : Theme.font
        font.pixelSize: 12
        clip: true
        selectByMouse: true
        activeFocusOnTab: true
        Accessible.name: root.placeholder
        // Tabbing into a field selects what it holds, as in a browser. Neither
        // a press nor the app's own focusIt does.
        PointHandler {
            id: press
        }
        onFocusChanged: if (focus && !press.active && !root.placing)
            selectAll()
        onAccepted: root.accepted()
        onTextEdited: root.edited(text)
        Keys.onEscapePressed: event => {
            root.escaped();
            event.accepted = false;
        }

        AText {
            anchors.verticalCenter: parent.verticalCenter
            width: parent.width
            visible: !input.text && !input.preeditText
            text: root.placeholder
            size: 12
            mono: root.mono
            color: Theme.alpha(Theme.text, 0.5)
        }
    }

    Rectangle {
        anchors.fill: parent
        visible: input.activeFocus
        color: "transparent"
        border.color: Theme.focusRing
        border.width: 2
        radius: root.radius
    }
}
