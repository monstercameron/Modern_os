pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components

// An agent's conversation: who on the left, what on the right, kept at the end.
Flickable {
    id: root

    property var messages: []
    property int nameWidth: 48
    property int edge: 12
    property int edgeY: edge
    // Shown in place of an empty conversation.
    property alias header: top.data

    clip: true
    boundsBehavior: Flickable.StopAtBounds
    contentWidth: width
    contentHeight: column.height + 2 * edgeY

    function spaced(text) {
        const safe = String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
        return "<p style=\"margin:0; white-space:pre-wrap; line-height:141%\">" + safe + "</p>";
    }

    function toEnd() {
        contentY = Math.max(0, contentHeight - height);
    }

    onContentHeightChanged: Qt.callLater(toEnd)
    onHeightChanged: Qt.callLater(toEnd)

    Column {
        id: column
        x: root.edge
        y: root.edgeY
        width: root.width - 2 * root.edge
        spacing: 8

        Item {
            id: top
            width: parent.width
            height: childrenRect.height
            visible: root.messages.length === 0 && children.length > 0
        }

        Repeater {
            model: root.messages

            Item {
                id: line
                required property var modelData
                width: column.width
                height: words.height

                Text {
                    y: 2
                    width: root.nameWidth
                    horizontalAlignment: Text.AlignRight
                    text: line.modelData.from
                    color: line.modelData.from === "you" ? Theme.accentInk : Theme.textMuted
                    font.family: Theme.mono
                    font.pixelSize: 10
                }

                Column {
                    id: words
                    x: root.nameWidth + 8
                    // CSS splits a line's extra height above and below; Qt puts
                    // it all below.
                    y: 2
                    width: line.width - x

                    // Rich text only for the prototype's line height: what is
                    // shown is the message, spaces and lines kept.
                    TextEdit {
                        width: parent.width
                        text: root.spaced(line.modelData.text)
                        textFormat: TextEdit.RichText
                        wrapMode: TextEdit.Wrap
                        readOnly: true
                        selectByMouse: true
                        color: Theme.text
                        selectionColor: "#0041ab"
                        selectedTextColor: "white"
                        font.family: Theme.font
                        font.pixelSize: 12
                    }
                    Label {
                        width: parent.width
                        visible: !!line.modelData.context
                        text: "with " + (line.modelData.context?.length ? line.modelData.context.join(", ") : "no windows")
                        font.pixelSize: 10
                        color: Theme.textMuted
                    }
                }
            }
        }
    }
}
