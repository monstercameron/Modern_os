import QtQuick
import QtQuick.Shapes
import Quickshell.Io
import qs.services

// The colour picker the prototype leaves to the browser, drawn as Chrome draws
// it (232x250): saturation and value, the eyedropper, the colour, the hue and
// R G B fields. It fills the window it is in; show() opens it under a control.
Item {
    id: root

    property bool open: false
    property real hue: 0
    property real sat: 0
    property real val: 0
    readonly property color mixed: Qt.hsva(hue, sat, val, 1)
    // Where the control it belongs to is.
    property rect anchor
    property var hand: null

    readonly property bool dark: Theme.mode === "dark"
    readonly property color edge: dark ? "#858585" : "#bfbfbf"

    signal picked(string value)

    function hexOf(color) {
        const part = v => Math.round(v * 255).toString(16).padStart(2, "0");
        return "#" + part(color.r) + part(color.g) + part(color.b);
    }

    // Black or white, whichever reads on `value`.
    function readable(value) {
        const c = Qt.color(value);
        const lin = v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        const l = 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
        return 1.05 / (l + 0.05) >= 4.5 ? "#ffffff" : "#000000";
    }

    function take(value) {
        const color = Qt.color(value);
        if (color.hsvHue >= 0)
            hue = color.hsvHue;
        sat = color.hsvSaturation;
        val = color.hsvValue;
    }

    // Opens under `item`, showing `value`; `apply` hears every change.
    function show(item, value, apply) {
        const at = item.mapToItem(root, 0, 0);
        anchor = Qt.rect(at.x, at.y, item.width, item.height);
        hand = apply;
        take(value);
        open = true;
        panel.forceActiveFocus();
    }

    function give() {
        const value = hexOf(mixed);
        picked(value);
        hand?.(value);
    }

    visible: open
    z: 60

    Process {
        id: eyedropper
        command: ["hyprpicker", "--format=hex", "--no-fancy"]
        stdout: StdioCollector {
            onStreamFinished: {
                const found = text.match(/#[0-9a-fA-F]{6}/);
                if (!found)
                    return;
                root.take(found[0]);
                root.give();
            }
        }
    }

    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.AllButtons
        onPressed: root.open = false
        onWheel: root.open = false
    }

    Rectangle {
        id: panel

        x: Math.max(0, Math.min(root.width - width, root.anchor.x))
        y: {
            const below = root.anchor.y + root.anchor.height;
            return below + height > root.height ? Math.max(0, root.anchor.y - height) : below;
        }
        width: 234
        height: 252
        color: root.dark ? "#3b3b3b" : "#ffffff"
        border.color: root.edge
        focus: true

        Keys.onEscapePressed: root.open = false
        Keys.onReturnPressed: root.open = false

        MouseArea {
            anchors.fill: parent
        }

        Item {
            x: 1
            y: 1
            width: 232
            height: 250

            // Saturation across, value up.
            Rectangle {
                id: well
                width: 232
                height: 138
                color: Qt.hsva(root.hue, 1, 1, 1)
                topLeftRadius: 2
                topRightRadius: 2
                clip: true

                Rectangle {
                    anchors.fill: parent
                    gradient: Gradient {
                        orientation: Gradient.Horizontal
                        GradientStop {
                            position: 0
                            color: "#ffffffff"
                        }
                        GradientStop {
                            position: 1
                            color: "#00ffffff"
                        }
                    }
                }

                Rectangle {
                    anchors.fill: parent
                    gradient: Gradient {
                        GradientStop {
                            position: 0
                            color: "#00000000"
                        }
                        GradientStop {
                            position: 1
                            color: "#ff000000"
                        }
                    }
                }

                // Chrome keeps the thumb's travel a little inside the well.
                Ring {
                    x: root.sat * (well.width - 8) - 8
                    y: (1 - root.val) * (well.height - 8) + 2 - 8
                    width: 16
                    height: 16
                    border.width: 4
                }

                MouseArea {
                    function pick(x, y) {
                        root.sat = Math.max(0, Math.min(1, x / width));
                        root.val = 1 - Math.max(0, Math.min(1, y / height));
                        root.give();
                    }

                    anchors.fill: parent
                    preventStealing: true
                    onPressed: event => pick(event.x, event.y)
                    onPositionChanged: event => pick(event.x, event.y)
                }
            }

            Rectangle {
                x: 5
                y: 145
                width: 32
                height: 32
                radius: 2
                color: eyedropper.running ? (root.dark ? "#454545" : "#cecece") : dropArea.containsMouse ? (root.dark ? "#545454" : "#f7f7f7") : "transparent"

                EyedropperGlyph {
                    anchors.centerIn: parent
                }

                MouseArea {
                    id: dropArea
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: eyedropper.running = true
                }
            }

            Rectangle {
                x: 42
                y: 145
                width: 32
                height: 32
                radius: 16
                color: root.mixed

                // Over the fill, as CSS draws a translucent border.
                Rectangle {
                    anchors.fill: parent
                    color: "transparent"
                    radius: 16
                    border.color: Qt.rgba(0, 0, 0, 0.19)
                }
            }

            Item {
                id: hues
                x: 88
                y: 154
                width: 130
                height: 12

                Rectangle {
                    anchors.fill: parent
                    radius: 2
                    gradient: Gradient {
                        orientation: Gradient.Horizontal
                        GradientStop {
                            position: 0
                            color: "#ff0000"
                        }
                        GradientStop {
                            position: 0.167
                            color: "#ff00ff"
                        }
                        GradientStop {
                            position: 0.333
                            color: "#0000ff"
                        }
                        GradientStop {
                            position: 0.5
                            color: "#00ffff"
                        }
                        GradientStop {
                            position: 0.667
                            color: "#00ff00"
                        }
                        GradientStop {
                            position: 0.833
                            color: "#ffff00"
                        }
                        GradientStop {
                            position: 1
                            color: "#ff0000"
                        }
                    }
                }

                Ring {
                    // The strip runs as Chrome's does, red through magenta first.
                    x: (root.hue > 0 ? 1 - root.hue : 0) * hues.width - 8
                    y: -2
                    width: 16
                    height: 16
                }

                MouseArea {
                    function pick(x) {
                        root.hue = Math.max(0, Math.min(0.999, 1 - (x - 2) / hues.width));
                        root.give();
                    }

                    anchors.fill: parent
                    anchors.margins: -2
                    preventStealing: true
                    onPressed: event => pick(event.x)
                    onPositionChanged: event => pick(event.x)
                }
            }

            Row {
                x: 23
                y: 183
                width: 171
                height: 32
                spacing: 7

                Repeater {
                    model: ["r", "g", "b"]

                    Rectangle {
                        id: channel
                        required property string modelData

                        width: 52
                        height: 32
                        radius: 2
                        color: root.dark ? "#3b3b3b" : "#ffffff"
                        border.color: digits.activeFocus ? "#99c8ff" : root.dark ? "#858585" : "#cecece"

                        TextInput {
                            id: digits
                            anchors.fill: parent
                            horizontalAlignment: TextInput.AlignHCenter
                            verticalAlignment: TextInput.AlignVCenter
                            activeFocusOnTab: true
                            selectByMouse: true
                            color: root.dark ? "#ffffff" : "#000000"
                            selectionColor: "#99c8ff"
                            selectedTextColor: "#000000"
                            font.family: Theme.font
                            font.pixelSize: 14
                            maximumLength: 3
                            validator: IntValidator {
                                bottom: 0
                                top: 255
                            }
                            text: Math.round(root.mixed[channel.modelData] * 255)
                            onTextEdited: {
                                if (!acceptableInput)
                                    return;
                                const part = {
                                    r: root.mixed.r,
                                    g: root.mixed.g,
                                    b: root.mixed.b
                                };
                                part[channel.modelData] = Number(text) / 255;
                                root.take(Qt.rgba(part.r, part.g, part.b, 1));
                                root.give();
                            }
                        }
                    }
                }
            }

            Repeater {
                model: ["R", "G", "B"]

                Label {
                    required property string modelData
                    required property int index

                    x: 23 + index * 57.3
                    y: 220
                    width: 57
                    height: 24
                    horizontalAlignment: Text.AlignHCenter
                    verticalAlignment: Text.AlignVCenter
                    text: modelData
                    font.pixelSize: 12
                    color: root.dark ? "#ffffff" : "#000000"
                }
            }

            Icon {
                x: 192
                y: 227
                name: "chevrons-up-down"
                size: 10
                color: root.dark ? "#ffffff" : "#000000"
            }
        }
    }

    component Ring: Rectangle {
        radius: width / 2
        color: "transparent"
        border.color: "#ffffff"
        border.width: 2

        Rectangle {
            anchors.fill: parent
            anchors.margins: -1
            radius: width / 2
            color: "transparent"
            border.color: Qt.rgba(0, 0, 0, 0.3)
        }
    }
}
