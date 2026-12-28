import QtQuick

// A column that scrolls, with the prototype's padding.
Flickable {
    id: root

    property int pad: 12
    property int gap: 12
    default property alias content: column.data

    contentWidth: width
    contentHeight: column.height + pad * 2
    boundsBehavior: Flickable.StopAtBounds
    clip: true

    // Keeps what the keyboard is on in view.
    readonly property Item focused: Window.activeFocusItem
    onFocusedChanged: {
        let inside = false;
        for (let item = focused; item; item = item.parent)
            inside = inside || item === column;
        if (!inside)
            return;
        const at = focused.mapToItem(contentItem, 0, 0);
        if (at.y < contentY + 4)
            contentY = Math.max(0, at.y - 16);
        else if (at.y + focused.height > contentY + height - 4)
            contentY = Math.max(0, Math.min(contentHeight - height, at.y + focused.height + 16 - height));
    }

    Column {
        id: column
        x: root.pad
        y: root.pad
        width: root.width - root.pad * 2
        spacing: root.gap
    }
}
