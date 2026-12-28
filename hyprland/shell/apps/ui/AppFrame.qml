pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps

// The shell every app is drawn inside: a header that is also the window's title
// bar, a sidebar that goes to the top in a narrow window, and the body.
Item {
    id: frame

    required property var win
    property string title
    property string subtitle
    property alias toolbar: strip.data
    property Component sidebar
    // { intro, suggestions, handler(text) -> string or null }
    property var consoleSpec
    // What a small face of this window shows, and what its buttons call.
    property var widget
    property var widgetActions
    // No header of its own, as some of the prototype's apps have none; a
    // floating window still needs one to be moved by.
    property bool bare: false
    default property alias content: main.data

    readonly property bool narrow: width <= 560
    readonly property bool tiny: width <= 380
    readonly property bool floating: win?.floating ?? false
    // The demo's acc(): a floating title bar keeps only these hues (Tailwind's
    // 700s) behind the icon, and gives every other app slate-800.
    readonly property color iconColor: ({
            sky: "#0069a8",
            rose: "#c70036",
            amber: "#bb4d00",
            indigo: "#432dd7",
            periwinkle: "#432dd7",
            iris: "#432dd7",
            purple: "#8200db",
            magenta: "#8200db",
            teal: "#00786f",
            zinc: "#27272a",
            coal: "#27272a"
        })[win?.info?.color] ?? "#1d293d"
    readonly property int room: floating ? 128 : 102
    readonly property real mainHeight: main.height
    readonly property Item host: frame
    // A console drawer goes inside the window, under this header, as in the
    // prototype: the body leaves it the room.
    readonly property string address: win?.window?.address ?? ""
    onAddressChanged: Consoles.setHeader(address, header.height)

    signal intent(var data)

    anchors.fill: parent

    function publish() {
        if (!win)
            return;
        AppStore.publish("consoles", win.title_, consoleSpec ? Object.assign({
            appId: win.appId
        }, consoleSpec) : null);
        AppStore.publish("widgets", win.title_, widget ? {
            appId: win.appId,
            data: widget,
            actions: widgetActions ?? {}
        } : null);
    }

    property string published
    onWidgetChanged: {
        const key = JSON.stringify(widget ?? null);
        if (key !== published) {
            published = key;
            // Not restart(): a stopwatch changes faster than the interval and
            // would put the publish off for ever.
            publishing.start();
        }
    }
    onConsoleSpecChanged: publishing.restart()

    Timer {
        id: publishing
        interval: 100
        onTriggered: frame.publish()
    }

    function takeIntent() {
        const found = AppStore.take(win.appId);
        if (found)
            intent(found);
    }

    Connections {
        target: AppStore

        function onIntentPosted(appId) {
            if (appId === frame.win.appId)
                frame.takeIntent();
        }
    }

    // Where the window's own buttons come in the Tab order (ChromeStop).
    property alias chromeStop: stop

    ChromeStop {
        id: stop
    }

    // ------------------------------------------------------------- header

    Rectangle {
        id: header
        width: parent.width
        height: frame.bare && !frame.floating ? 0 : 40
        onHeightChanged: Consoles.setHeader(frame.address, height)
        visible: height > 0
        color: Theme.surfaceAlt
        z: 30

        readonly property real side: (width - frame.room) / 2

        Rectangle {
            anchors.bottom: parent.bottom
            width: parent.width
            height: 1
            color: Theme.border
        }

        // A floating window is maximised and asked for its menu by the bar. It
        // is dragged by the grip alone, as in the demo.
        MouseArea {
            anchors.fill: parent
            enabled: frame.floating
            acceptedButtons: Qt.LeftButton | Qt.RightButton
            onDoubleClicked: event => {
                if (event.button === Qt.LeftButton)
                    Desktop.act("maximize", frame.win.window.address);
            }
            onClicked: event => {
                if (event.button !== Qt.RightButton)
                    return;
                const at = frame.win.window.at;
                Frames.menu(frame.win.window.address, at[0] + event.x, at[1] + event.y);
            }
        }

        Rectangle {
            visible: frame.floating
            x: 8
            y: 9
            width: 24
            height: 24
            radius: Theme.radius.control
            color: frame.iconColor

            Icon {
                anchors.centerIn: parent
                name: frame.win?.info?.glyph ?? ""
                size: 14
                color: Theme.tileText
            }
        }

        Column {
            x: frame.floating ? 40 : 12
            // An app with no header of its own gets only its name, centred, as
            // the demo's floating title bar has it.
            y: frame.bare ? 12 : 5
            spacing: 1
            width: Math.max(0, header.side - x)
            opacity: header.side - (frame.floating ? 40 : 0) <= 56 ? 0 : 1

            AText {
                width: parent.width
                text: frame.title
                size: 13
                line: 16
                font.weight: Font.DemiBold
            }
            AText {
                width: parent.width
                visible: !frame.bare && text !== ""
                text: frame.subtitle
                size: 11
                line: 14
                muted: true
            }
        }

        Row {
            id: strip
            anchors.right: more.visible ? more.left : parent.right
            anchors.rightMargin: more.visible ? 6 : 6
            y: 7
            height: 28
            spacing: 6
        }

        AButton {
            id: more
            anchors.right: parent.right
            anchors.rightMargin: 6
            y: 7
            compact: true
            variant: "ghost"
            icon: "ellipsis"
            iconSize: 15
            visible: frame.hiddenCount > 0
            name: "More actions"
            onClicked: menu.open = !menu.open
        }
    }

    // Actions that do not fit beside the window's buttons go into a menu,
    // the least important first.
    property var actions: []
    property int hiddenCount: 0

    function arrange() {
        const available = header.side - 8;
        let total = 0;
        for (const item of actions)
            total += item.implicitWidth + 6;
        const keep = new Set(actions);
        if (total - 6 > available) {
            total += 30; // the "…" button
            const order = actions.filter(a => !a.primary).reverse().concat(actions.filter(a => a.primary).reverse());
            for (const item of order) {
                if (total - 6 <= available)
                    break;
                keep.delete(item);
                total -= item.implicitWidth + 6;
            }
        }
        // Put back in order.
        for (const item of actions)
            item.parent = menuFlow;
        for (const item of actions)
            item.parent = keep.has(item) ? strip : menuFlow;
        hiddenCount = actions.length - keep.size;
        if (!hiddenCount)
            menu.open = false;
    }

    onWidthChanged: Qt.callLater(arrange)
    onFloatingChanged: Qt.callLater(arrange)

    Component.onCompleted: {
        const found = [];
        for (let i = 0; i < strip.children.length; i++)
            found.push(strip.children[i]);
        actions = found;
        for (const item of found)
            item.implicitWidthChanged.connect(() => Qt.callLater(frame.arrange));
        Qt.callLater(arrange);
        publishing.restart();
        Qt.callLater(takeIntent);
    }

    MouseArea {
        anchors.fill: parent
        visible: menu.open
        z: 25
        onPressed: menu.open = false
    }

    Rectangle {
        id: menu
        property bool open: false

        visible: open
        z: 40
        anchors.right: parent.right
        anchors.rightMargin: 4
        y: 42
        width: Math.min(248, frame.width - 8, menuFlow.implicit + 18)
        height: menuFlow.height + 18
        color: Theme.surface
        border.color: Theme.border
        radius: Theme.radius.window

        Flow {
            id: menuFlow
            readonly property real implicit: {
                let sum = -6;
                for (const child of children)
                    sum += child.implicitWidth + 6;
                return Math.max(0, sum);
            }
            x: 9
            y: 9
            width: parent.width - 18
            spacing: 6
            layoutDirection: Qt.RightToLeft
        }

        Keys.onEscapePressed: open = false
    }

    // --------------------------------------------------------------- body

    Item {
        id: body
        anchors.top: header.bottom
        anchors.bottom: parent.bottom
        anchors.bottomMargin: Consoles.inset(frame.address, false)
        width: parent.width - Consoles.inset(frame.address, true)

        Rectangle {
            id: side
            visible: !!frame.sidebar
            width: !frame.sidebar ? 0 : frame.narrow ? parent.width : 180
            height: !frame.sidebar ? 0 : frame.narrow ? Math.min(Math.round(body.height * 0.34), (nav.item?.height ?? 0) + 1) : body.height
            color: Theme.surfaceAlt

            Flickable {
                anchors.fill: parent
                anchors.rightMargin: frame.narrow ? 0 : 1
                anchors.bottomMargin: frame.narrow ? 1 : 0
                contentWidth: width
                contentHeight: nav.item?.height ?? 0
                boundsBehavior: Flickable.StopAtBounds
                clip: true

                Loader {
                    id: nav
                    width: parent.width
                    sourceComponent: frame.sidebar
                }
            }

            Rectangle {
                x: frame.narrow ? 0 : parent.width - 1
                y: frame.narrow ? parent.height - 1 : 0
                width: frame.narrow ? parent.width : 1
                height: frame.narrow ? 1 : parent.height
                color: Theme.border
            }
        }

        Item {
            id: main
            x: frame.narrow ? 0 : side.width
            y: frame.narrow ? side.height : 0
            width: parent.width - x
            height: parent.height - y
            clip: true
        }
    }
}
