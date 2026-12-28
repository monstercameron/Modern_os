import QtQuick
import qs.services
import qs.components

// The browser's <input type="time">: hour, minute and AM/PM segments that are
// typed into or stepped, holding a 24-hour "HH:MM".
Rectangle {
    id: root

    property string value: "00:00"
    property string name
    readonly property int hours: parseInt(value.slice(0, 2), 10) || 0
    readonly property int minutes: parseInt(value.slice(3, 5), 10) || 0
    signal edited(string value)

    implicitWidth: 180
    implicitHeight: 32
    color: Theme.surfaceAlt
    border.color: Theme.border
    radius: Theme.radius.control
    Accessible.name: name

    // Gone with its field, wherever it was put.
    onVisibleChanged: if (!visible)
        picker.visible = false

    function put(h, m) {
        const two = n => String(n).padStart(2, "0");
        root.edited(two(h) + ":" + two(m));
    }

    Row {
        x: 10
        anchors.verticalCenter: parent.verticalCenter

        Repeater {
            id: segments
            model: 3

            Row {
                id: cell
                required property int index
                property string typed: ""
                property alias field: field

                AText {
                    anchors.verticalCenter: parent.verticalCenter
                    visible: cell.index > 0
                    text: cell.index === 1 ? ":" : " "
                    width: cell.index === 1 ? implicitWidth : 4
                    size: 12
                }
                Rectangle {
                    id: field
                    width: shown.implicitWidth + 2
                    height: 16
                    color: activeFocus ? "#0041ab" : "transparent"
                    activeFocusOnTab: true

                    function step(by) {
                        if (cell.index === 0)
                            root.put((root.hours + by + 24) % 24, root.minutes);
                        else if (cell.index === 1)
                            root.put(root.hours, (root.minutes + by + 60) % 60);
                        else
                            root.put((root.hours + 12) % 24, root.minutes);
                    }

                    function next(by) {
                        segments.itemAt(cell.index + by)?.field.forceActiveFocus();
                    }

                    onActiveFocusChanged: cell.typed = ""
                    Keys.onUpPressed: step(1)
                    Keys.onDownPressed: step(-1)
                    Keys.onLeftPressed: next(-1)
                    Keys.onRightPressed: next(1)
                    Keys.onPressed: event => {
                        const key = event.text.toLowerCase();
                        const pm = root.hours >= 12;
                        if (cell.index === 2 && (key === "a" || key === "p")) {
                            root.put(root.hours % 12 + (key === "p" ? 12 : 0), root.minutes);
                        } else if (cell.index < 2 && /^[0-9]$/.test(key)) {
                            const digits = cell.typed + key;
                            const n = parseInt(digits, 10);
                            if (cell.index === 0 && n > 12)
                                root.put(Math.min(23, n), root.minutes);
                            else if (cell.index === 0 && n > 0)
                                root.put(n % 12 + (pm ? 12 : 0), root.minutes);
                            else if (cell.index === 1)
                                root.put(root.hours, Math.min(59, n));
                            // A second digit could not fit: on to the next one.
                            if (digits.length === 2 || n > (cell.index === 0 ? 1 : 5)) {
                                cell.typed = "";
                                next(1);
                            } else {
                                cell.typed = digits;
                            }
                        } else {
                            return;
                        }
                        event.accepted = true;
                    }

                    AText {
                        id: shown
                        anchors.centerIn: parent
                        text: cell.index === 0 ? String(root.hours % 12 || 12).padStart(2, "0") : cell.index === 1 ? String(root.minutes).padStart(2, "0") : root.hours < 12 ? "AM" : "PM"
                        size: 12
                        color: field.activeFocus ? "white" : Theme.text
                    }
                    MouseArea {
                        anchors.fill: parent
                        onPressed: field.forceActiveFocus()
                    }
                }
            }
        }
    }

    // The clock opens the picker: hours, minutes and AM/PM to choose from.
    Item {
        id: clock
        anchors.right: parent.right
        anchors.rightMargin: 8
        anchors.verticalCenter: parent.verticalCenter
        width: 16
        height: 16
        activeFocusOnTab: true
        Accessible.role: Accessible.Button
        Accessible.name: "Show time picker"

        property int column: 0

        function toggle() {
            column = 0;
            // On the window itself, so that no scrolling pane cuts it off.
            picker.parent = root.Window.contentItem;
            // Under the field, its left edges together; over it where there is
            // no room below.
            const at = root.mapToItem(picker.parent, 0, 0);
            picker.x = Math.max(0, Math.min(at.x, picker.parent.width - picker.width));
            const below = at.y + root.height;
            picker.y = below + picker.height <= picker.parent.height ? below : at.y - picker.height;
            picker.visible = !picker.visible;
        }

        function step(by) {
            if (column === 0)
                root.put(Math.floor(root.hours / 12) * 12 + (root.hours % 12 + by + 12) % 12, root.minutes);
            else if (column === 1)
                root.put(root.hours, (root.minutes + by + 60) % 60);
            else
                root.put((root.hours + 12) % 24, root.minutes);
        }

        onActiveFocusChanged: if (!activeFocus)
            picker.visible = false
        Keys.onReturnPressed: toggle()
        Keys.onSpacePressed: toggle()
        Keys.onEscapePressed: event => {
            event.accepted = picker.visible;
            picker.visible = false;
        }
        Keys.onUpPressed: if (picker.visible)
            step(-1)
        Keys.onDownPressed: if (picker.visible)
            step(1)
        Keys.onLeftPressed: column = Math.max(0, column - 1)
        Keys.onRightPressed: column = Math.min(2, column + 1)

        Icon {
            anchors.centerIn: parent
            name: "clock"
            size: 12
            color: Theme.text
        }
        Rectangle {
            anchors.fill: parent
            visible: clock.activeFocus && !picker.visible
            color: "transparent"
            border.color: Theme.text
            border.width: 2
            radius: 2
        }
        MouseArea {
            anchors.fill: parent
            onClicked: {
                clock.forceActiveFocus();
                clock.toggle();
            }
        }
    }

    Rectangle {
        id: picker
        visible: false
        width: 172
        height: 260
        color: "#3b3b3b"
        border.color: "#858585"
        z: 50

        Row {
            x: 4
            y: 4
            spacing: 4

            Repeater {
                model: 3

                Column {
                    id: list
                    required property int index

                    Repeater {
                        model: list.index === 2 ? 2 : 7

                        Rectangle {
                            id: option
                            required property int index
                            // Hours and minutes start at the one chosen.
                            readonly property int n: list.index === 0 ? (root.hours + index + 11) % 12 + 1 : list.index === 1 ? (root.minutes + index) % 60 : index
                            readonly property bool chosen: list.index === 2 ? index === (root.hours < 12 ? 0 : 1) : index === 0

                            width: 52
                            height: 36
                            radius: 2
                            color: chosen ? "#99c8ff" : "transparent"
                            border.color: "white"
                            border.width: chosen ? 2 : 0

                            AText {
                                anchors.centerIn: parent
                                text: list.index === 2 ? (option.index ? "PM" : "AM") : String(option.n).padStart(2, "0")
                                size: 14
                                color: option.chosen ? "#3b3b3b" : "white"
                                font.weight: option.chosen ? Font.Bold : Font.Normal
                            }
                            MouseArea {
                                anchors.fill: parent
                                // The wheel turns the column under it.
                                onWheel: wheel => {
                                    clock.column = list.index;
                                    clock.step(wheel.angleDelta.y < 0 ? 1 : -1);
                                }
                                onClicked: {
                                    if (list.index === 0)
                                        root.put(option.n % 12 + (root.hours >= 12 ? 12 : 0), root.minutes);
                                    else if (list.index === 1)
                                        root.put(root.hours, option.n);
                                    else
                                        root.put(root.hours % 12 + option.index * 12, root.minutes);
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
