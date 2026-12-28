import QtQuick
import qs.services
import qs.apps

// Text in a CSS line box: `size` px type on a line 1.5 times as tall, as the
// prototype's apps are set.
Text {
    id: root

    property real size: 13
    property real line: size * 1.5
    property bool muted: false
    property bool mono: false
    property bool wraps: false

    color: muted ? Theme.textMuted : Theme.text
    font.family: mono ? AppStore.mono : Theme.font
    font.pixelSize: Math.round(size)
    textFormat: Text.PlainText
    elide: wraps ? Text.ElideNone : Text.ElideRight
    wrapMode: wraps ? Text.Wrap : Text.NoWrap
    maximumLineCount: wraps ? 1000 : 1
    lineHeightMode: Text.FixedHeight
    lineHeight: line
    // Half the leading above, as in CSS: below zero when the line is tighter
    // than the type.
    topPadding: Math.round((line - metrics.height) / 2)
    height: Math.max(1, lineCount) * line
    clip: false

    FontMetrics {
        id: metrics
        font: root.font
    }
}
