import QtQuick

// The prototype's grid of numbers: as many columns of `least` px as fit, the
// spare width shared.
Grid {
    property int least: 104
    readonly property int fit: Math.max(1, Math.floor((width + 8) / (least + 8)))
    readonly property int count: {
        let n = 0;
        for (const child of children)
            if (child.visible && child.implicitHeight > 0)
                n++;
        return n;
    }
    readonly property real cell: Math.floor((width - (columns - 1) * 8) / columns)

    // As in a CSS grid, the cards of a row are as tall as its tallest.
    function tallest(item) {
        const cells = [];
        for (const child of children)
            if (child.visible && child.implicitHeight > 0)
                cells.push(child);
        const at = cells.indexOf(item);
        if (at < 0)
            return item.implicitHeight;
        const first = at - at % columns;
        return Math.max(...cells.slice(first, first + columns).map(c => c.implicitHeight));
    }

    width: parent ? parent.width : 0
    columns: Math.max(1, Math.min(fit, count))
    spacing: 8
}
