import QtQuick
import Quickshell
import Quickshell.Io
import qs.services
import qs.components

// Files: the name, and the two documents last used.
Item {
    id: root

    required property var tile
    required property var live

    property var recent: []
    readonly property bool roomy: live.localHeight >= 120 && live.tier >= 2

    function read() {
        const found = [];
        const pattern = /<bookmark href="file:\/\/([^"]+)"[^>]*?modified="([^"]+)"/g;
        const text = list.text() ?? "";
        let match;
        while ((match = pattern.exec(text)) !== null) {
            let path = match[1];
            try {
                path = decodeURIComponent(path);
            } catch (error) {}
            found.push({
                name: path.split("/").pop(),
                at: match[2]
            });
        }
        recent = found.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 2);
    }

    FileView {
        id: list
        path: (Quickshell.env("XDG_DATA_HOME") || Quickshell.env("HOME") + "/.local/share") + "/recently-used.xbel"
        watchChanges: true
        printErrors: false
        onFileChanged: reload()
        onLoaded: root.read()
    }

    Item {
        width: parent.width
        height: 44.5

        Label {
            width: parent.width - 28
            height: 24
            text: root.tile.name
            color: Theme.tileText
            font.pixelSize: 16
            font.weight: Font.DemiBold
            verticalAlignment: Text.AlignVCenter
        }

        Label {
            y: 28
            width: parent.width - 28
            height: 16
            text: "Quick access"
            color: Theme.alpha(Theme.tileText, 0.7)
            font.pixelSize: 11
            verticalAlignment: Text.AlignVCenter
        }

        Icon {
            anchors.right: parent.right
            name: root.tile.glyph || "folder"
            size: 24
            opacity: 0.9
            color: Theme.tileText
        }
    }

    Column {
        visible: root.roomy
        anchors.bottom: parent.bottom
        width: parent.width
        spacing: 4

        Repeater {
            model: root.recent

            Rectangle {
                required property var modelData

                width: parent.width
                height: 22
                color: Theme.alpha(Theme.shadow, 0.2)

                Label {
                    anchors.fill: parent
                    anchors.leftMargin: 8
                    anchors.rightMargin: 8
                    text: "📄 " + modelData.name
                    color: Theme.alpha(Theme.tileText, 0.8)
                    font.pixelSize: 9
                    verticalAlignment: Text.AlignVCenter
                }
            }
        }
    }
}
