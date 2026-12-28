import QtQuick

// The prototype's "▦": the browser's glyph for it, pixel for pixel. The
// guest's fonts draw it smaller, as a solid block.
Canvas {
    id: root

    property color ink: "#ffffff"
    // Cover of each pixel, out of 100: two kinds of column across four kinds of row.
    readonly property var rows: [[61, 56, 56, 77, 56, 67, 67, 56, 78, 56, 56, 60], [56, 0, 0, 56, 0, 32, 31, 1, 58, 0, 0, 56], [58, 31, 31, 67, 31, 50, 49, 31, 68, 31, 31, 58]]
    readonly property var order: [0, 1, 2, 0, 1, 2, 2, 1, 0, 2, 1, 0]

    width: 12
    height: 12
    onInkChanged: requestPaint()
    onPaint: {
        const context = getContext("2d");
        context.reset();
        for (let y = 0; y < 12; y++)
            for (let x = 0; x < 12; x++) {
                context.fillStyle = Qt.rgba(ink.r, ink.g, ink.b, rows[order[y]][x] / 100);
                context.fillRect(x, y, 1, 1);
            }
    }
}
