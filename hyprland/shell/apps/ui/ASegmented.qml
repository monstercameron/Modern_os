import QtQuick
import qs.services
import qs.components

// Mutually exclusive options drawn as one control.
Rectangle {
    id: root

    // Strings, or { value, label }.
    property var options: []
    property var value
    property bool capital: true

    signal changed(var value)

    implicitWidth: row.implicitWidth + 4
    implicitHeight: 28
    color: Theme.surfaceAlt
    radius: Theme.radius.control

    Row {
        id: row
        x: 2
        anchors.verticalCenter: parent.verticalCenter

        Repeater {
            model: root.options

            Rectangle {
                id: option
                required property var modelData
                readonly property var mine: typeof modelData === "object" ? modelData.value : modelData
                readonly property string words: String(typeof modelData === "object" ? modelData.label : modelData)
                readonly property bool active: root.value === mine

                width: label.implicitWidth + 16
                height: 24
                color: active ? (mouse.containsMouse ? Theme.brighter(Qt.tint(Theme.accent, Theme.alpha(Theme.accentText, 0.08)), 1.12) : Theme.accent) : mouse.containsMouse ? Theme.alpha(Theme.textMuted, 0.09) : "transparent"
                radius: Theme.radius.control
                activeFocusOnTab: true
                Accessible.role: Accessible.Button
                Accessible.name: words

                property bool byMouse: false
                onActiveFocusChanged: if (!activeFocus && Window.active)
                    byMouse = false
                Keys.onPressed: event => {
                    byMouse = false;
                    event.accepted = false;
                }

                Keys.onReturnPressed: root.changed(mine)
                Keys.onSpacePressed: root.changed(mine)
                Keys.onLeftPressed: nextItemInFocusChain(false)?.forceActiveFocus(Qt.TabFocusReason)
                Keys.onRightPressed: nextItemInFocusChain(true)?.forceActiveFocus(Qt.TabFocusReason)

                AText {
                    id: label
                    anchors.centerIn: parent
                    text: root.capital ? option.words.charAt(0).toUpperCase() + option.words.slice(1) : option.words
                    size: 11
                    font.weight: Font.Medium
                    color: option.active ? Theme.accentText : Theme.textMuted
                }

                Rectangle {
                    anchors.fill: parent
                    visible: option.activeFocus && !option.byMouse
                    color: "transparent"
                    border.color: option.active ? Theme.accentText : Theme.focusRing
                    border.width: 2
                }

                MouseArea {
                    id: mouse
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onPressed: {
                        option.byMouse = true;
                        option.forceActiveFocus(Qt.MouseFocusReason);
                    }
                    onClicked: root.changed(option.mine)

                    PressFeedback {}
                }
            }
        }
    }
}
