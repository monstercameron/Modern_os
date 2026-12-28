import QtQuick
import qs.services

// The browser's <select>: the value and a chevron, and a list under it. The
// list is put on `host`, an item that covers the whole window.
Rectangle {
    id: root

    property var options: []
    property var labels: options
    property var value
    property string name
    property Item host
    property int textSize: 12
    // From the edge to the value.
    property int inset: 8
    property bool open: false
    property int hot: -1

    signal picked(var value)

    function show() {
        hot = Math.max(0, options.indexOf(value));
        open = true;
        forceActiveFocus();
    }

    function choose(index) {
        open = false;
        if (index >= 0 && index < options.length && options[index] !== value)
            picked(options[index]);
    }

    implicitWidth: Math.max(50, widest.width + 30)
    implicitHeight: textSize + 14
    color: Theme.surfaceAlt
    border.color: activeFocus ? Theme.focusRing : Theme.border
    radius: 4
    activeFocusOnTab: true
    Accessible.role: Accessible.ComboBox
    Accessible.name: name

    onActiveFocusChanged: if (!activeFocus)
        open = false
    Keys.onPressed: event => {
        const step = event.key === Qt.Key_Down ? 1 : event.key === Qt.Key_Up ? -1 : 0;
        if (step && open)
            hot = Math.max(0, Math.min(options.length - 1, hot + step));
        else if (step)
            choose(Math.max(0, Math.min(options.length - 1, options.indexOf(value) + step)));
        else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter || event.key === Qt.Key_Space) {
            if (open)
                choose(hot);
            else
                show();
        } else if (event.key === Qt.Key_Escape && open)
            open = false;
        else
            return;
        event.accepted = true;
    }

    TextMetrics {
        id: widest
        font.family: Theme.font
        font.pixelSize: root.textSize
        text: root.labels.reduce((most, one) => String(one).length > most.length ? String(one) : most, "")
    }

    Label {
        x: root.inset
        anchors.verticalCenter: parent.verticalCenter
        width: parent.width - 18 - root.inset
        text: root.labels[root.options.indexOf(root.value)] ?? String(root.value ?? "")
        font.pixelSize: root.textSize
    }

    Icon {
        anchors.right: parent.right
        anchors.rightMargin: 4
        anchors.verticalCenter: parent.verticalCenter
        name: "chevron-down"
        size: 12
        strokeWidth: 3
    }

    MouseArea {
        anchors.fill: parent
        cursorShape: Qt.PointingHandCursor
        onClicked: {
            if (root.open)
                root.open = false;
            else
                root.show();
        }
    }

    Loader {
        parent: root.host
        active: root.open && !!root.host
        anchors.fill: parent
        z: 50

        sourceComponent: Item {
            id: sheet

            readonly property point at: root.mapToItem(sheet, 0, root.height + 1)

            // A press anywhere else puts the list away.
            MouseArea {
                anchors.fill: parent
                acceptedButtons: Qt.AllButtons
                onPressed: root.open = false
                onWheel: root.open = false
            }

            Rectangle {
                id: list

                readonly property int row: root.textSize + 8
                readonly property int tall: Math.min(sheet.height - 16, root.options.length * row + 2)

                x: Math.max(4, Math.min(sheet.width - width - 4, sheet.at.x))
                y: sheet.at.y + tall > sheet.height - 8 ? sheet.at.y - root.height - tall - 2 : sheet.at.y
                width: Math.max(root.width, widest.width + 24)
                height: tall
                color: Theme.mode === "dark" ? "#3b3b3b" : "#ffffff"
                border.color: "#858585"

                ListView {
                    anchors.fill: parent
                    anchors.margins: 1
                    clip: true
                    boundsBehavior: Flickable.StopAtBounds
                    model: root.options.length
                    currentIndex: root.hot

                    delegate: Rectangle {
                        required property int index

                        width: ListView.view.width
                        height: list.row
                        color: root.hot === index ? "#99c8ff" : "transparent"

                        Label {
                            x: root.inset - 1
                            anchors.verticalCenter: parent.verticalCenter
                            width: parent.width - 10
                            text: root.labels[parent.index] ?? ""
                            font.pixelSize: root.textSize
                            color: root.hot === parent.index ? "#000000" : Theme.text
                        }

                        MouseArea {
                            anchors.fill: parent
                            hoverEnabled: true
                            onEntered: root.hot = parent.index
                            onClicked: root.choose(parent.index)
                        }
                    }
                }
            }
        }
    }
}
