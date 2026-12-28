pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Io
import qs.services
import qs.components
import qs.apps
import qs.apps.ui

AppFrame {
    id: app

    // Your own documents when there are any, drawn a page at a time by
    // poppler; else the sample report.
    readonly property bool own: Media.documents.length > 0
    property string path: Media.documents[0] ?? ""
    property int ownPage: 1
    property int ownPages: 1
    readonly property string fileName: own ? path.slice(path.lastIndexOf("/") + 1) : "Q3 Report.pdf"
    readonly property int page: own ? ownPage : Example.value("pdf.page", 12)
    readonly property int total: own ? ownPages : 24
    property real zoom: 1
    readonly property var thumbs: Array.from({
        length: 8
    }, (_, i) => page - 2 + i).filter(n => n >= 1 && n <= total)
    property string image
    readonly property string cache: Quickshell.cachePath("pdf")

    function go(n) {
        const next = Math.max(1, Math.min(total, n));
        if (own)
            ownPage = next;
        else
            Example.set("pdf.page", next);
    }

    function render() {
        if (!own || !path)
            return;
        renderer.running = false;
        const out = cache + "/" + Qt.md5(path) + "-" + ownPage;
        renderer.out = out + ".png";
        renderer.command = ["sh", "-c", "mkdir -p \"$1\" && { [ -f \"$2.png\" ] || pdftoppm -png -singlefile -f \"$3\" -l \"$3\" -scale-to-x 1360 -scale-to-y -1 -- \"$4\" \"$2\"; }", "sh", cache, out, String(ownPage), path];
        image = "";
        renderer.running = true;
    }

    function ask(t) {
        const q = t.toLowerCase();
        if (/how many|total/.test(q))
            return total + " pages.";
        if (/zoom in/.test(q)) {
            zoom = Math.min(2, zoom + 0.2);
            return "Zoomed in.";
        }
        if (/zoom out/.test(q)) {
            zoom = Math.max(0.6, zoom - 0.2);
            return "Zoomed out.";
        }
        const n = parseInt(q.replace(/\D+/g, ""), 10);
        if (n >= 1 && n <= total) {
            go(n);
            return "Showing page " + n + ".";
        }
        return null;
    }

    onPathChanged: {
        ownPage = 1;
        counter.running = false;
        counter.running = own;
        render();
    }
    onOwnPageChanged: render()
    Component.onCompleted: {
        Media.scan();
        if (own) {
            counter.running = true;
            render();
        }
    }

    Process {
        id: counter
        command: ["pdfinfo", "--", app.path]
        stdout: StdioCollector {
            onStreamFinished: app.ownPages = Number(this.text.match(/^Pages:\s+(\d+)/m)?.[1] ?? 1)
        }
    }
    Process {
        id: renderer
        property string out
        onExited: code => {
            if (code === 0)
                app.image = Media.url(renderer.out);
        }
    }

    title: "PDF"
    subtitle: fileName + " · page " + page + " of " + total + " · " + Math.round(zoom * 100) + "%"
    onIntent: data => {
        if (data.action === "continue" && !own)
            go(data.page);
    }
    consoleSpec: ({
            intro: "PDF console. Jump to a page or zoom.",
            suggestions: ["go to page 20", "how many pages?", "zoom in"],
            handler: t => app.ask(t)
        })

    toolbar: [
        Row {
            spacing: 4

            AButton {
                compact: true
                variant: "ghost"
                icon: "zoom-out"
                iconSize: 13
                name: "Zoom out"
                enabled: app.zoom > 0.61
                onClicked: app.zoom = Math.max(0.6, app.zoom - 0.2)
            }
            AButton {
                compact: true
                variant: "ghost"
                icon: "zoom-in"
                iconSize: 13
                name: "Zoom in"
                enabled: app.zoom < 1.99
                onClicked: app.zoom = Math.min(2, app.zoom + 0.2)
            }
        },
        Row {
            spacing: 4

            AButton {
                compact: true
                variant: "ghost"
                text: "Prev"
                enabled: app.page > 1
                onClicked: app.go(app.page - 1)
            }
            AButton {
                compact: true
                variant: "ghost"
                text: "Next"
                enabled: app.page < app.total
                onClicked: app.go(app.page + 1)
            }
        }
    ]

    sidebar: Component {
        ASidebar {
            Grid {
                id: pages
                x: 8
                width: parent.width - 16
                columns: 2
                spacing: 6

                Repeater {
                    model: app.thumbs

                    Rectangle {
                        id: thumb
                        required property int modelData
                        width: (pages.width - 6) / 2
                        height: width * 4 / 3
                        color: Theme.surface
                        border.color: modelData === app.page ? Theme.accent : Theme.border
                        activeFocusOnTab: true
                        Accessible.role: Accessible.Button
                        Accessible.name: "Page " + modelData
                        Keys.onReturnPressed: app.go(modelData)
                        Keys.onSpacePressed: app.go(modelData)

                        AText {
                            anchors.centerIn: parent
                            text: thumb.modelData
                            size: 10
                            muted: true
                        }
                        MouseArea {
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            onClicked: app.go(thumb.modelData)
                        }
                    }
                }
            }

            // Your other documents.
            Column {
                visible: app.own && Media.documents.length > 1
                width: parent.width
                topPadding: 8

                Repeater {
                    model: app.own ? Media.documents.slice(0, 40) : []

                    ARow {
                        id: doc
                        required property string modelData
                        selected: modelData === app.path
                        name: Media.name(modelData)
                        onClicked: app.path = modelData

                        AText {
                            width: parent.width
                            text: Media.name(doc.modelData)
                            size: 11
                        }
                    }
                }
            }
        }
    }

    Flickable {
        anchors.fill: parent
        contentWidth: Math.max(width, sheet.width + 32)
        contentHeight: column.height + 32
        boundsBehavior: Flickable.StopAtBounds
        clip: true

        Column {
            id: column
            x: (parent.width - width) / 2
            y: 16
            width: sheet.width
            spacing: 12

            Rectangle {
                id: sheet
                width: 340 * app.zoom
                height: app.own ? (picture.status === Image.Ready ? width * picture.implicitHeight / picture.implicitWidth : width * 1.414) : body.height + 42
                color: Theme.surfaceAlt
                border.color: Theme.border
                radius: Theme.radius.control

                Behavior on width {
                    NumberAnimation {
                        duration: Theme.ms(Theme.motion.normal)
                    }
                }

                Image {
                    id: picture
                    anchors.fill: parent
                    anchors.margins: 1
                    visible: app.own
                    source: app.own ? app.image : ""
                    fillMode: Image.PreserveAspectFit
                }

                Column {
                    id: body
                    visible: !app.own
                    x: 21
                    y: 21
                    width: parent.width - 42

                    AText {
                        text: "Q3 Report — page " + app.page
                        size: 11
                        font.weight: Font.DemiBold
                    }
                    Item {
                        width: 1
                        height: 12
                    }
                    Column {
                        width: parent.width
                        spacing: 6

                        Repeater {
                            model: 14

                            Rectangle {
                                required property int index
                                width: body.width * (55 + (app.page * 7 + index * 13) % 45) / 100
                                height: 6
                                radius: 2
                                color: Theme.border
                            }
                        }
                    }
                }
            }

            AMeter {
                anchors.horizontalCenter: parent.horizontalCenter
                width: Math.min(384, app.width - (app.narrow ? 32 : 212))
                value: app.page
                max: app.total
            }
        }
    }
}
