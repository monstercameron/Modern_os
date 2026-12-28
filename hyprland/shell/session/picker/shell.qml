// What to share: started by ../picker.sh for each request.
//@ pragma Env QSG_DISTANCEFIELD_ANTIALIASING=gray

import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Wayland

ShellRoot {
    id: root

    FileView {
        id: lookFile
        path: (Quickshell.env("XDG_STATE_HOME") || Quickshell.env("HOME") + "/.local/state") + "/modern-shell/look.json"
        blockLoading: true
        printErrors: false
    }

    readonly property var look: {
        const base = {
            elevated: "#38383b",
            text: "#e0e0e0",
            textMuted: "#9a9aa2",
            border: "#3e3e42",
            accent: "#60a5fa",
            accentText: "#0b1220",
            radius: 0,
            radiusSm: 0,
            font: "Liberation Sans"
        };
        try {
            return Object.assign(base, JSON.parse(lookFile.text()));
        } catch (e) {
            return base;
        }
    }

    // "9:Virtual-1:x:y:w:h;" per screen; "id[HC>]class[HT>]title[HE>]address[HA>]"
    // per window.
    readonly property var choices: {
        const out = [];
        let screens = Quickshell.env("XDPH_OUTPUT_SHARING_LIST") || "";
        let head;
        while ((head = screens.match(/^(\d+):/))) {
            const length = Number(head[1]);
            const name = screens.substr(head[0].length, length);
            const rest = screens.slice(head[0].length + length);
            const size = rest.split(";")[0].split(":");
            out.push({
                kind: "Screen",
                text: name,
                note: size[3] + " × " + size[4],
                value: "screen:" + name
            });
            screens = rest.slice(rest.indexOf(";") + 1);
        }
        for (const entry of (Quickshell.env("XDPH_WINDOW_SHARING_LIST") || "").split("[HA>]")) {
            const parts = entry.match(/^(\d+)\[HC>\](.*)\[HT>\](.*)\[HE>\]/);
            if (!parts || parts[3] === "modern-placing")
                continue;
            out.push({
                kind: "Window",
                text: parts[3] || parts[2],
                note: parts[2],
                value: "window:" + parts[1]
            });
        }
        return out;
    }

    property int at: 0

    FileView {
        id: answer
        path: Quickshell.env("MODERN_PICK_ANSWER")
        blockWrites: true
        printErrors: false
    }

    function pick(choice) {
        if (!choice)
            return;
        answer.setText("[SELECTION]/" + choice.value + "\n");
        Qt.quit();
    }

    PanelWindow {
        color: "#99000000"
        exclusionMode: ExclusionMode.Ignore
        WlrLayershell.namespace: "modern-picker"
        WlrLayershell.layer: WlrLayer.Overlay
        WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
        anchors {
            top: true
            bottom: true
            left: true
            right: true
        }

        MouseArea {
            anchors.fill: parent
            onClicked: Qt.quit()
        }

        Rectangle {
            id: card
            anchors.centerIn: parent
            width: Math.min(440, parent.width - 32)
            height: column.height + 32
            color: root.look.elevated
            border.color: root.look.border
            radius: root.look.radius
            focus: true

            Keys.onEscapePressed: Qt.quit()
            Keys.onUpPressed: root.at = Math.max(0, root.at - 1)
            Keys.onDownPressed: root.at = Math.min(root.choices.length - 1, root.at + 1)
            Keys.onReturnPressed: root.pick(root.choices[root.at])
            Keys.onEnterPressed: root.pick(root.choices[root.at])

            NumberAnimation on opacity {
                from: 0
                to: 1
                duration: 160
            }

            MouseArea {
                anchors.fill: parent
            }

            Column {
                id: column
                x: 16
                y: 16
                width: parent.width - 32
                spacing: 8

                Text {
                    text: "Share your screen"
                    color: root.look.text
                    font.family: root.look.font
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                }

                ListView {
                    width: parent.width
                    height: Math.min(contentHeight, 360)
                    clip: true
                    spacing: 4
                    model: root.choices
                    currentIndex: root.at

                    delegate: Rectangle {
                        id: row
                        required property var modelData
                        required property int index
                        readonly property bool current: root.at === index
                        readonly property color ink: current ? root.look.accentText : root.look.text

                        width: ListView.view.width
                        height: 44
                        radius: root.look.radiusSm
                        color: current ? root.look.accent : Qt.alpha(root.look.text, 0.07)
                        scale: mouse.pressed ? 0.98 : 1

                        Column {
                            anchors.verticalCenter: parent.verticalCenter
                            x: 12
                            width: parent.width - 24

                            Text {
                                width: parent.width
                                text: row.modelData.text
                                textFormat: Text.PlainText
                                elide: Text.ElideRight
                                color: row.ink
                                font.family: root.look.font
                                font.pixelSize: 12
                            }

                            Text {
                                width: parent.width
                                text: row.modelData.kind + " · " + row.modelData.note
                                textFormat: Text.PlainText
                                elide: Text.ElideRight
                                color: row.ink
                                opacity: 0.7
                                font.family: root.look.font
                                font.pixelSize: 11
                            }
                        }

                        MouseArea {
                            id: mouse
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onEntered: root.at = row.index
                            onClicked: root.pick(row.modelData)
                        }
                    }
                }

                Text {
                    text: "Enter to share · Esc to cancel"
                    color: root.look.textMuted
                    font.family: root.look.font
                    font.pixelSize: 11
                }
            }
        }
    }
}
