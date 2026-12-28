import QtQuick
import qs.services
import qs.apps

// Several lines of writing that scroll.
Flickable {
    id: root

    property string text
    property string placeholder
    property bool mono: false
    property real size: 13
    property real line: size * 1.625
    property int pad: 12
    property int padTop: pad
    property alias edit: edit

    signal edited(string text)

    contentWidth: width
    contentHeight: edit.height
    boundsBehavior: Flickable.StopAtBounds
    clip: true

    // TextEdit has no line height of its own; a rich document does, so the
    // writing is laid into one and read back as plain text.
    function plain() {
        return edit.getText(0, edit.length).replace(/[\u2029\u2028]/g, "\n");
    }

    property bool filling: false

    function fill() {
        const escaped = l => l.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        const style = "margin:0; white-space:pre-wrap; line-height:" + root.line + "px; -qt-line-height-type:fixed;";
        filling = true;
        edit.text = root.text.split("\n").map(l => l ? "<p style=\"" + style + "\">" + escaped(l) + "</p>" : "<p style=\"-qt-paragraph-type:empty; " + style + "\"><br /></p>").join("");
        filling = false;
    }

    // A value set from outside leaves the caret at the end, as a textarea's does.
    property bool ready: false
    onTextChanged: if (plain() !== text) {
        fill();
        if (ready)
            edit.cursorPosition = edit.length;
    }
    Component.onCompleted: ready = true

    function follow(r) {
        if (contentY > r.y)
            contentY = r.y;
        else if (contentY + height < r.y + r.height + pad)
            contentY = r.y + r.height + pad - height;
    }

    // The browser's textarea has a darker ground than the window.
    Rectangle {
        parent: root
        z: -1
        anchors.fill: parent
        color: Theme.surfaceAlt
    }

    TextEdit {
        id: edit
        width: root.width
        height: Math.max(root.height, contentHeight + root.padTop + root.pad)
        leftPadding: root.pad
        rightPadding: root.pad
        topPadding: Math.max(0, root.padTop - 2) // Qt sits a fixed line 2px lower than a browser
        bottomPadding: root.pad
        color: Theme.text
        selectionColor: "#0041ab"
        selectedTextColor: "white"
        font.family: root.mono ? AppStore.mono : Theme.font
        font.pixelSize: Math.round(root.size)
        textFormat: TextEdit.RichText
        wrapMode: TextEdit.Wrap
        selectByMouse: true
        persistentSelection: true
        // Tab leaves a textarea; it does not write in it.
        Keys.onTabPressed: nextItemInFocusChain(true)?.forceActiveFocus(Qt.TabFocusReason)
        Keys.onBacktabPressed: nextItemInFocusChain(false)?.forceActiveFocus(Qt.BacktabFocusReason)
        activeFocusOnTab: true
        Accessible.name: root.placeholder
        onTextChanged: {
            if (root.filling)
                return;
            // Only reported: assigning text here would break the owner's binding.
            const now = root.plain();
            if (now !== root.text)
                root.edited(now);
        }
        onCursorRectangleChanged: if (activeFocus)
            root.follow(cursorRectangle)
        Component.onCompleted: root.fill()

        FontMetrics {
            id: metrics
            font: edit.font
        }

        AText {
            x: root.pad
            y: root.padTop
            visible: edit.length === 0
            text: root.placeholder
            size: root.size
            color: Theme.alpha(Theme.text, 0.5)
        }
    }
}
