import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.components

// The bar's theme and accent popover. The desktop behind it is not dimmed:
// watching it change is the point.
PanelWindow {
    id: win

    property bool open: Ui.themeOpen

    // #rrggbb of a colour.
    function hexOf(color) {
        const part = v => Math.round(v * 255).toString(16).padStart(2, "0");
        return "#" + part(color.r) + part(color.g) + part(color.b);
    }

    // Black or white, whichever reads on `color`.
    function readable(color) {
        const c = Qt.color(color);
        const lin = v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        const l = 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
        const white = 1.05 / (l + 0.05);
        return white >= 4.5 ? "#ffffff" : "#000000";
    }

    screen: Desktop.screenNamed(Desktop.focusedMonitor?.name)
    visible: open
    color: "transparent"
    WlrLayershell.namespace: "modern-theme"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }

    onOpenChanged: {
        if (!open)
            return;
        picker.open = false;
        rise.restart();
        panel.forceActiveFocus();
    }

    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.AllButtons
        onPressed: Ui.themeOpen = false
    }

    ParallelAnimation {
        id: rise

        NumberAnimation {
            target: holder
            property: "opacity"
            from: 0
            to: 1
            duration: Theme.ms(Theme.motion.fast)
        }
        NumberAnimation {
            target: holder
            property: "y"
            from: 0
            to: 4
            duration: Theme.ms(Theme.motion.fast)
        }
    }

    Item {
        id: holder
        x: win.width - width - 8
        y: 4
        width: Math.min(336, win.width - 16)
        height: panel.height

        Shadow {
            target: panel
        }

        Rectangle {
            id: panel
            width: parent.width
            height: Math.min(header.height + scroll.contentHeight + 2, win.height - 12)
            color: Theme.elevated
            border.color: Theme.chromeBorder
            radius: Theme.radius.panel
            focus: true

            Keys.onEscapePressed: Ui.themeOpen = false

            // Presses on the panel stay on it.
            MouseArea {
                anchors.fill: parent
                onPressed: panel.forceActiveFocus()
            }

            Rectangle {
                id: header
                x: 1
                y: 1
                width: parent.width - 2
                height: 40
                color: Theme.surfaceAlt
                topLeftRadius: Math.max(0, panel.radius - 1)
                topRightRadius: Math.max(0, panel.radius - 1)

                Rectangle {
                    anchors.bottom: parent.bottom
                    width: parent.width
                    height: 1
                    color: Theme.chromeBorder
                }

                Icon {
                    id: badge
                    x: 12
                    anchors.verticalCenter: parent.verticalCenter
                    name: "palette"
                    size: 15
                }

                Label {
                    anchors.left: badge.right
                    anchors.leftMargin: 8
                    anchors.verticalCenter: parent.verticalCenter
                    text: "Theme & Accent"
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                }

                IconButton {
                    anchors.right: parent.right
                    anchors.rightMargin: 6
                    anchors.verticalCenter: parent.verticalCenter
                    size: 28
                    iconSize: 14
                    icon: "x"
                    tip: "Close theme picker"
                    activeFocusOnTab: true
                    onClicked: Ui.themeOpen = false
                }
            }

            Flickable {
                id: scroll
                x: 1
                y: header.height + 1
                width: parent.width - 2
                height: parent.height - y - 1
                contentWidth: width
                contentHeight: sections.height + 24
                boundsBehavior: Flickable.StopAtBounds
                acceptedButtons: Qt.NoButton
                clip: true

                Column {
                    id: sections
                    x: 12
                    y: 12
                    width: scroll.width - 24
                    spacing: 12

                    Column {
                        width: parent.width
                        spacing: 6

                        Heading {
                            text: "Theme"
                        }

                        Grid {
                            width: parent.width
                            columns: 2
                            spacing: 8

                            Repeater {
                                model: Theme.order

                                Choice {
                                    id: card
                                    required property string modelData
                                    readonly property var preset: Theme.presets[modelData]

                                    width: (sections.width - 8) / 2
                                    height: 42
                                    kind: "card"
                                    chosen: Theme.preset === modelData
                                    name: preset.name
                                    onClicked: Theme.setPreset(modelData)

                                    // A miniature of the preset, in its own colours.
                                    Rectangle {
                                        id: mini
                                        x: 9
                                        anchors.verticalCenter: parent.verticalCenter
                                        width: 32
                                        height: 24
                                        color: card.preset.colors.background
                                        border.color: card.preset.colors.border

                                        Rectangle {
                                            x: 3
                                            y: 9
                                            width: 16
                                            height: 12
                                            color: card.preset.colors.surface
                                        }

                                        Rectangle {
                                            x: 21
                                            y: 9
                                            width: 8
                                            height: 12
                                            color: Theme.choice.accent || card.preset.colors.accent
                                        }
                                    }

                                    Label {
                                        anchors.left: mini.right
                                        anchors.leftMargin: 8
                                        anchors.right: parent.right
                                        anchors.rightMargin: 8
                                        anchors.verticalCenter: parent.verticalCenter
                                        text: card.preset.name
                                        font.weight: Font.Medium
                                    }
                                }
                            }
                        }
                    }

                    Column {
                        width: parent.width
                        spacing: 6

                        Heading {
                            text: "Accent"
                        }

                        Flow {
                            width: parent.width
                            spacing: 6

                            Repeater {
                                model: Theme.accents

                                Choice {
                                    id: swatch
                                    required property var modelData
                                    readonly property bool picked: (Theme.choice.accent ?? "").toLowerCase() === modelData.value

                                    width: 24
                                    height: 24
                                    kind: "swatch"
                                    fill: modelData.value
                                    hoverFill: modelData.value
                                    border.color: picked ? Theme.text : Theme.controlBorder
                                    name: modelData.name
                                    onClicked: Theme.setAccent(modelData.value)

                                    Icon {
                                        anchors.centerIn: parent
                                        visible: swatch.picked
                                        name: "check"
                                        size: 13
                                        strokeWidth: 3
                                        color: win.readable(swatch.modelData.value)
                                    }

                                    Tooltip {
                                        target: swatch
                                        text: swatch.name
                                        shown: swatch.hovered
                                    }
                                }
                            }

                            Choice {
                                id: own
                                width: ownRow.width + 18
                                height: 24
                                chosen: !Theme.choice.accent
                                name: "Theme"
                                onClicked: Theme.setAccent(null)

                                Tooltip {
                                    target: own
                                    shown: own.hovered
                                    text: "Use the theme's own accent"
                                }

                                Row {
                                    id: ownRow
                                    anchors.centerIn: parent
                                    spacing: 6

                                    Rectangle {
                                        anchors.verticalCenter: parent.verticalCenter
                                        width: 10
                                        height: 10
                                        color: Theme.presets[Theme.preset].colors.accent
                                        border.color: own.ink
                                    }

                                    Label {
                                        text: "Theme"
                                        font.pixelSize: 11
                                        color: own.ink
                                    }
                                }
                            }

                            Choice {
                                id: custom
                                readonly property bool used: !!Theme.choice.accent && !Theme.accents.some(a => a.value === Theme.choice.accent.toLowerCase())

                                width: customRow.width + 14
                                height: 24
                                kind: "swatch"
                                border.color: used ? Theme.accent : Theme.controlBorder
                                name: "Custom accent color"
                                onClicked: picker.show(input, String(Theme.accent), value => Theme.setAccent(value))

                                Row {
                                    id: customRow
                                    anchors.centerIn: parent
                                    spacing: 6

                                    Icon {
                                        anchors.verticalCenter: parent.verticalCenter
                                        name: "pipette"
                                        size: 12
                                    }

                                    Rectangle {
                                        anchors.verticalCenter: parent.verticalCenter
                                        width: 16
                                        height: 8
                                        color: Theme.accent
                                        border.color: "#777777"

                                        // The browser's colour input around the
                                        // swatch: the picker opens under it.
                                        Item {
                                            id: input
                                            anchors.centerIn: parent
                                            width: 20
                                            height: 16
                                        }
                                    }

                                    Label {
                                        text: win.hexOf(Theme.accent)
                                        font.family: Theme.mono
                                        font.pixelSize: 11
                                    }
                                }
                            }
                        }
                    }

                    Column {
                        width: parent.width
                        spacing: 6

                        Heading {
                            text: "Corners"
                        }

                        Row {
                            spacing: 6

                            Repeater {
                                model: Theme.corners

                                Choice {
                                    id: corner
                                    required property var modelData

                                    width: (sections.width - 12) / 3
                                    height: 27
                                    chosen: Theme.radius.window === modelData.value
                                    name: modelData.name
                                    onClicked: Theme.setRadius(modelData.value)

                                    Label {
                                        anchors.centerIn: parent
                                        text: corner.modelData.name + " " + corner.modelData.value + "px"
                                        font.pixelSize: 11
                                        color: corner.ink
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // The colour picker the prototype leaves to the browser.
    ColorPopup {
        id: picker
        anchors.fill: parent
    }

    component Heading: Label {
        height: 15
        verticalAlignment: Text.AlignVCenter
        font.pixelSize: 10
        font.weight: Font.DemiBold
        font.capitalization: Font.AllUppercase
        font.letterSpacing: 0.5
        color: Theme.textMuted
    }
}
