pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui
import "../data/demoData.mjs" as Demo

AppFrame {
    id: app

    // Your own pictures when there are any, by the folder they are in.
    readonly property bool own: Media.pictures.length > 0
    readonly property var all: own ? Media.pictures.map(path => ({
                id: path,
                title: Media.name(path),
                album: Media.folder(path),
                tone: "",
                date: "",
                source: Media.url(path)
            })) : Demo.PHOTOS
    property string album: "All"
    property int index: -1
    readonly property var favourites: Example.value("photos.favourites", [])
    readonly property var albums: ["All"].concat([...new Set(all.map(p => p.album))])
    readonly property var shown: album === "All" ? all : all.filter(p => p.album === album)
    readonly property var photo: index < 0 ? null : shown[index] ?? null

    function step(n) {
        index = index < 0 ? 0 : (index + n + shown.length) % shown.length;
    }

    function show(name) {
        album = name;
        index = -1;
    }

    function toggleFavourite(id) {
        Example.set("photos.favourites", favourites.includes(id) ? favourites.filter(x => x !== id) : favourites.concat([id]));
    }

    function ask(t) {
        const q = t.toLowerCase();
        const hitAlbum = albums.find(a => q.includes(a.toLowerCase()));
        if (hitAlbum) {
            show(hitAlbum);
            return "Showing " + hitAlbum + ".";
        }
        const hit = shown.findIndex(p => q.includes(p.title.toLowerCase().split(" ")[0]));
        if (hit >= 0) {
            index = hit;
            return "Opened \"" + shown[hit].title + "\".";
        }
        if (/how many|count/.test(q))
            return all.length + " photos across " + (albums.length - 1) + " albums.";
        return null;
    }

    Component.onCompleted: Media.scan()

    title: "Photos"
    subtitle: shown.length + " in " + album + " · " + favourites.length + " favourites"
    consoleSpec: ({
            intro: "Photos console. Filter by album, or open one.",
            suggestions: ["show trips", "how many photos?", "open rooftop"],
            handler: t => app.ask(t)
        })

    Shortcut {
        sequence: "Right"
        enabled: app.index >= 0
        onActivated: app.step(1)
    }
    Shortcut {
        sequence: "Left"
        enabled: app.index >= 0
        onActivated: app.step(-1)
    }
    Shortcut {
        sequence: "Escape"
        enabled: app.index >= 0
        onActivated: app.index = -1
    }

    sidebar: Component {
        ASidebar {
            Repeater {
                model: app.albums

                ARow {
                    id: row
                    required property string modelData
                    selected: app.album === modelData
                    name: modelData
                    onClicked: app.show(modelData)

                    Item {
                        width: parent.width
                        height: 18

                        AText {
                            text: row.modelData
                            size: 12
                        }
                        AText {
                            anchors.right: parent.right
                            anchors.verticalCenter: parent.verticalCenter
                            text: row.modelData === "All" ? app.all.length : app.all.filter(p => p.album === row.modelData).length
                            size: 10
                            muted: true
                        }
                    }
                }
            }
        }
    }

    Item {
        anchors.fill: parent
        visible: !!app.photo

        Item {
            id: stage
            width: parent.width
            height: parent.height - bar.height

            Rectangle {
                anchors.centerIn: parent
                width: Math.min(448, parent.width - 32, (parent.height - 32) * 4 / 3)
                height: width * 3 / 4
                color: app.photo?.tone || "#000000"
                radius: Theme.radius.window
                clip: true

                Image {
                    anchors.fill: parent
                    visible: app.own
                    asynchronous: true
                    fillMode: Image.PreserveAspectFit
                    sourceSize: Qt.size(1200, 900)
                    source: app.photo?.source ?? ""
                }
                AText {
                    anchors.centerIn: parent
                    visible: !app.own
                    text: app.photo?.title ?? ""
                    color: "#ffffff"
                    size: 14
                }
            }
            AIcon {
                x: 8
                anchors.verticalCenter: parent.verticalCenter
                pad: 8
                icon: "chevron-left"
                size: 20
                color: Theme.textMuted
                name: "Previous photo"
                onClicked: app.step(-1)
            }
            AIcon {
                anchors.right: parent.right
                anchors.rightMargin: 8
                anchors.verticalCenter: parent.verticalCenter
                pad: 8
                icon: "chevron-right"
                size: 20
                color: Theme.textMuted
                name: "Next photo"
                onClicked: app.step(1)
            }
        }

        Item {
            id: bar
            anchors.bottom: parent.bottom
            width: parent.width
            height: 57

            Rectangle {
                width: parent.width
                height: 1
                color: Theme.border
            }
            Column {
                x: 12
                anchors.verticalCenter: parent.verticalCenter
                width: actions.x - x - 8

                AText {
                    width: parent.width
                    text: app.photo?.title ?? ""
                    size: 12
                    font.weight: Font.Medium
                }
                AText {
                    width: parent.width
                    text: app.photo ? app.photo.album + (app.photo.date ? " · " + app.photo.date : "") + " · " + (app.index + 1) + " of " + app.shown.length : ""
                    size: 10
                    muted: true
                }
            }
            Row {
                id: actions
                anchors.right: parent.right
                anchors.rightMargin: 12
                anchors.verticalCenter: parent.verticalCenter
                spacing: 8

                AButton {
                    icon: app.photo && app.favourites.includes(app.photo.id) ? "heart-filled" : "heart"
                    name: "Favourite"
                    onClicked: app.toggleFavourite(app.photo.id)
                }
                AButton {
                    text: "Back"
                    onClicked: app.index = -1
                }
            }
        }
    }

    GridView {
        id: grid
        visible: !app.photo
        x: 12
        y: 12
        width: parent.width - 16
        height: parent.height - 12
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        readonly property int fit: Math.max(1, Math.floor(width / 102))
        cellWidth: Math.floor(width / fit)
        cellHeight: cellWidth
        model: app.shown

        delegate: Item {
            id: cell
            required property var modelData
            required property int index
            width: grid.cellWidth
            height: grid.cellHeight

            Rectangle {
                id: thumb
                width: parent.width - 8
                height: parent.height - 8
                color: cell.modelData.tone || Theme.surfaceAlt
                radius: Theme.radius.control
                clip: true
                scale: over.containsMouse ? 1.03 : 1
                activeFocusOnTab: true
                Accessible.role: Accessible.Button
                Accessible.name: cell.modelData.title
                Keys.onReturnPressed: app.index = cell.index
                Keys.onSpacePressed: app.index = cell.index

                Behavior on scale {
                    NumberAnimation {
                        duration: Theme.ms(Theme.motion.fast)
                    }
                }

                Image {
                    anchors.fill: parent
                    visible: app.own
                    asynchronous: true
                    fillMode: Image.PreserveAspectCrop
                    sourceSize: Qt.size(256, 256)
                    source: cell.modelData.source ?? ""
                }
                AText {
                    x: 6
                    anchors.bottom: parent.bottom
                    anchors.bottomMargin: 4
                    width: parent.width - 12
                    text: cell.modelData.title
                    size: 10
                    color: "#ffffff"
                }
                Icon {
                    visible: app.favourites.includes(cell.modelData.id)
                    anchors.right: parent.right
                    anchors.top: parent.top
                    anchors.margins: 6
                    name: "heart-filled"
                    size: 11
                    color: "#ffffff"
                }
                MouseArea {
                    id: over
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: app.index = cell.index
                }
            }
        }
    }
}
