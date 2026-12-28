import QtQuick
import qs.services

// The prototype's small markdown: headings, bullets, bold and italic.
Column {
    id: root

    property string source

    function inline(line) {
        return line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\b_([^_]+)_\b/g, "<i>$1</i>");
    }

    Repeater {
        model: root.source.split("\n")

        Item {
            id: row
            required property string modelData
            readonly property int level: /^#{1,3}\s/.test(modelData) ? modelData.match(/^#+/)[0].length : 0
            readonly property bool bullet: /^\s*[-*]\s/.test(modelData)
            readonly property bool blank: /^\s*$/.test(modelData)

            width: root.width
            height: blank ? 8 : words.height + (level ? 12 : 0)

            AText {
                visible: row.bullet
                text: "•"
                color: Theme.accent
                line: words.line
            }
            Text {
                id: words
                readonly property real line: row.level === 1 ? 24 : row.level === 2 ? 20 : row.level === 3 ? 19.5 : row.bullet ? 19.5 : 21

                x: row.bullet ? 15 : 0
                y: row.level ? 8 : 0
                width: parent.width - x
                visible: !row.blank
                textFormat: Text.StyledText
                text: root.inline(row.level ? row.modelData.replace(/^#+\s/, "") : row.bullet ? row.modelData.replace(/^\s*[-*]\s/, "") : row.modelData)
                wrapMode: Text.Wrap
                color: Theme.text
                font.family: Theme.font
                font.pixelSize: row.level === 1 ? 16 : row.level === 2 ? 14 : 13
                font.weight: row.level ? Font.DemiBold : Font.Normal
                lineHeightMode: Text.FixedHeight
                lineHeight: line
            }
        }
    }
}
