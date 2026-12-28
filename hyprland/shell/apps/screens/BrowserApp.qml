pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui

// The prototype's demo browser: its own pages only, nothing is fetched.
AppFrame {
    id: app

    readonly property var pages: ({
            "modernos:start": "Start",
            "modernos:docs": "Docs",
            "modernos:changelog": "Changelog",
            "modernos:keys": "Shortcuts"
        })
    property string url: "modernos:start"
    property var stack: ["modernos:start"]
    property int pointer: 0
    readonly property var bookmarks: Example.value("browser.bookmarks", ["modernos:docs"])
    property bool loading: false
    readonly property string pageName: pages[url] ?? ""

    function show(next) {
        url = next;
        address.text = next;
    }

    function go(typed) {
        const next = typed.trim();
        if (!next)
            return false;
        reload();
        stack = stack.slice(0, pointer + 1).concat([next]);
        pointer++;
        show(next);
        return true;
    }

    function back() {
        if (pointer > 0)
            show(stack[--pointer]);
    }

    function forward() {
        if (pointer < stack.length - 1)
            show(stack[++pointer]);
    }

    function reload() {
        loading = true;
        spinner.restart();
    }

    function bookmark(on) {
        const rest = bookmarks.filter(x => x !== url);
        Example.set("browser.bookmarks", on ? rest.concat([url]) : rest);
    }

    Timer {
        id: spinner
        interval: 260
        onTriggered: app.loading = false
    }

    title: "Browser"
    subtitle: (pageName || "Offline") + " · " + url
    onIntent: data => {
        if (data.url)
            go(data.url);
    }
    consoleSpec: ({
            intro: "Browser console. Open a page, or list what is available.",
            suggestions: ["open docs", "list pages", "bookmark this"],
            handler: t => {
                const q = t.toLowerCase();
                if (/list|pages|available/.test(q))
                    return Object.keys(app.pages).map(u => u + " — " + app.pages[u]).join("\n");
                if (/bookmark/.test(q)) {
                    if (!app.bookmarks.includes(app.url))
                        app.bookmark(true);
                    return "Bookmarked " + app.url + ".";
                }
                const hit = Object.keys(app.pages).find(u => q.includes(app.pages[u].toLowerCase()));
                if (hit) {
                    app.go(hit);
                    return "Opened " + app.pages[hit] + ".";
                }
                return null;
            }
        })
    widget: ({
            title: pageName || "Offline",
            url: url,
            offline: !pageName,
            loading: loading,
            bookmarked: bookmarks.includes(url)
        })

    Column {
        id: chrome
        width: parent.width

        Item {
            width: parent.width
            height: 44

            Row {
                id: nav
                x: 8
                y: 8
                spacing: 6

                AButton {
                    variant: "ghost"
                    icon: "arrow-left"
                    iconSize: 13
                    name: "Back"
                    enabled: app.pointer > 0
                    onClicked: app.back()
                }
                AButton {
                    variant: "ghost"
                    icon: "arrow-right"
                    iconSize: 13
                    name: "Forward"
                    enabled: app.pointer < app.stack.length - 1
                    onClicked: app.forward()
                }
                AButton {
                    variant: "ghost"
                    icon: "rotate-cw"
                    iconSize: 13
                    name: "Reload"
                    onClicked: app.reload()
                }
            }
            Rectangle {
                x: nav.x + nav.width + 6
                y: 8
                width: star.x - x - 6
                height: 28
                color: Theme.surfaceAlt
                border.color: Theme.border
                radius: Theme.radius.control

                Icon {
                    x: 9
                    anchors.verticalCenter: parent.verticalCenter
                    name: "lock"
                    size: 10
                    color: Theme.success
                }
                TextInput {
                    id: address
                    AFocusRing {}
                    x: 25
                    width: parent.width - 33
                    height: parent.height
                    verticalAlignment: TextInput.AlignVCenter
                    color: Theme.text
                    selectionColor: "#0041ab"
                    selectedTextColor: "white"
                    font.family: Theme.font
                    font.pixelSize: 12
                    clip: true
                    selectByMouse: true
                    activeFocusOnTab: true
                    text: "modernos:start"
                    Accessible.name: "Address"
                    onAccepted: app.go(text)
                }
            }
            AButton {
                id: star
                anchors.right: parent.right
                anchors.rightMargin: 8
                y: 8
                variant: "ghost"
                icon: app.bookmarks.includes(app.url) ? "star-filled" : "star"
                iconSize: 13
                tint: app.bookmarks.includes(app.url) ? Theme.accent : Theme.textMuted
                name: "Bookmark"
                onClicked: app.bookmark(!app.bookmarks.includes(app.url))
            }
        }
        Rectangle {
            width: parent.width
            height: 1
            color: Theme.border
        }
        Flickable {
            width: parent.width
            height: 30.5
            contentWidth: marks.width + 16
            clip: true
            boundsBehavior: Flickable.StopAtBounds

            Row {
                id: marks
                x: 8
                y: 4
                spacing: 6

                Repeater {
                    model: app.bookmarks

                    AButton {
                        id: mark
                        required property string modelData
                        implicitHeight: 22.5
                        name: app.pages[modelData] ?? modelData
                        onClicked: app.go(modelData)

                        AText {
                            text: mark.name
                            size: 11
                            muted: true
                        }
                    }
                }
                AText {
                    visible: app.bookmarks.length === 0
                    leftPadding: 4
                    text: "No bookmarks yet."
                    size: 11
                    muted: true
                }
            }
        }
        Rectangle {
            width: parent.width
            height: 1
            color: Theme.border
        }
        Rectangle {
            visible: app.loading
            width: parent.width
            height: 2
            color: Theme.accent
        }
    }

    APane {
        id: view
        anchors.top: chrome.bottom
        anchors.bottom: parent.bottom
        width: parent.width
        pad: 20
        gap: 8

        // Start
        Column {
            visible: app.url === "modernos:start"
            width: Math.min(536, parent.width)

            AText {
                text: "Modern OS"
                size: 20
                line: 28
                font.weight: Font.DemiBold
            }
            Item {
                width: 1
                height: 4
            }
            AText {
                width: parent.width
                wraps: true
                text: "A demo browser. These pages are rendered locally — nothing here reaches the network."
                muted: true
            }
            Item {
                width: 1
                height: 16
            }
            AStats {
                least: 150

                Repeater {
                    model: ["modernos:docs", "modernos:changelog", "modernos:keys"]

                    ACard {
                        id: link
                        required property string modelData
                        width: parent.cell
                        pad: 12
                        pressable: true
                        name: app.pages[modelData]
                        onClicked: app.go(modelData)

                        Column {
                            width: parent.width

                            AText {
                                text: app.pages[link.modelData]
                                size: 12
                                font.weight: Font.Medium
                            }
                            AText {
                                width: parent.width
                                text: link.modelData
                                line: 19.5
                                size: 11
                                muted: true
                            }
                        }
                    }
                }
            }
        }

        // Docs
        Column {
            visible: app.url === "modernos:docs"
            width: Math.min(536, parent.width)
            spacing: 12

            AText {
                text: "Architecture"
                size: 18
                line: 28
                font.weight: Font.DemiBold
            }
            AText {
                width: parent.width
                wraps: true
                line: 21
                text: "The desktop runs on a headless kernel: a pure reducer owns windows, workspaces and the launcher, and the UI reads it through selectors. Layout is a binary tree per workspace, so opening a window splits the focused pane rather than stacking on top."
            }
            ACard {
                width: parent.width
                pad: 12

                Column {
                    width: parent.width

                    ASection {
                        text: "Services"
                    }
                    Column {
                        spacing: 4

                        Repeater {
                            model: ["event bus — namespaced pub/sub", "keymap — one listener, scoped bindings", "theme — colours, shape, depth, motion", "persistence — one namespaced store"]

                            AText {
                                required property string modelData
                                text: modelData
                                size: 12
                            }
                        }
                    }
                }
            }
        }

        // Changelog
        Column {
            visible: app.url === "modernos:changelog"
            width: Math.min(536, parent.width)
            spacing: 8

            AText {
                text: "Changelog"
                size: 18
                line: 36
                font.weight: Font.DemiBold
            }
            Repeater {
                model: [["Launcher", "Column flow, type-to-filter, keyboard navigation"], ["Apps", "Shared frame, ~ console, responsive layouts"], ["Theme", "Motion levels, speed and per-effect switches"], ["Input", "Ctrl+Shift keymap with a reserved-chord audit"], ["Tiling", "Dwindle BSP with floating toggle"]]

                Item {
                    id: change
                    required property var modelData
                    width: parent.width
                    height: Math.max(19.5, what.height)

                    ATag {
                        id: area
                        tone: "accent"
                        text: change.modelData[0]
                    }
                    AText {
                        id: what
                        x: area.width + 12
                        width: parent.width - x
                        wraps: true
                        text: change.modelData[1]
                    }
                }
            }
        }

        // Shortcuts, as the desktop has them bound.
        Column {
            visible: app.url === "modernos:keys"
            width: Math.min(536, parent.width)

            AText {
                text: "Keyboard"
                size: 18
                line: 28
                font.weight: Font.DemiBold
            }
            Item {
                width: 1
                height: 12
            }
            ACard {
                width: parent.width

                Column {
                    width: parent.width

                    Repeater {
                        model: Binds.list.slice(0, 12)

                        Item {
                            id: bind
                            required property var modelData
                            required property int index
                            width: parent.width
                            height: 34

                            Rectangle {
                                visible: bind.index > 0
                                width: parent.width
                                height: 1
                                color: Theme.border
                            }
                            KeyCap {
                                quiet: true
                                x: 12
                                anchors.verticalCenter: parent.verticalCenter
                                text: bind.modelData.keys
                            }
                            AText {
                                x: 180
                                anchors.verticalCenter: parent.verticalCenter
                                width: parent.width - 192
                                text: bind.modelData.text
                                size: 12
                            }
                        }
                    }
                }
            }
        }

        AEmpty {
            visible: !app.pageName
            height: Math.max(implicitHeight, view.height - 40)
            title: "This demo browser is offline"
            hint: "No request was sent to \"" + app.url + "\". Only the modernos: pages are built in."

            AButton {
                text: "Go to start"
                onClicked: app.go("modernos:start")
            }
        }
    }
}
