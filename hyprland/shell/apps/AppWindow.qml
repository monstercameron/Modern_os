import QtQuick
import Quickshell
import qs.services
import qs.apps
// The screens are loaded by name, so what they import is named here for
// Quickshell to find.
import qs.apps.ui
import qs.components
import qs.apps.faces

// A window of one of the prototype's apps: a window like any other, so it
// tiles, floats, stacks and shows in the bar.
FloatingWindow {
    id: win

    required property string appId
    required property string title_
    property var init

    readonly property var info: AppStore.byId(appId)
    readonly property var window: AppStore.windowTitled(title_)
    readonly property bool floating: !!window && window.floating && !window.fullscreen

    property string lastAddress
    onWindowChanged: if (window)
        lastAddress = window.address
    Component.onDestruction: Consoles.forget(lastAddress)

    title: title_
    implicitWidth: 900
    implicitHeight: 620
    color: Theme.surface

    onClosed: AppStore.closed(title_)

    Item {
        anchors.fill: parent

        Loader {
            id: screen
            anchors.fill: parent
            Component.onCompleted: setSource("screens/" + win.appId.charAt(0).toUpperCase() + win.appId.slice(1) + "App.qml", {
                win: win
            })
        }

        // As in a browser, a press outside a field takes its focus away. On top
        // so that it sees every press, and lets each one through.
        MouseArea {
            anchors.fill: parent
            acceptedButtons: Qt.AllButtons
            onPressed: mouse => {
                mouse.accepted = false;
                const field = screen.Window.activeFocusItem;
                if (!field || field.cursorPosition === undefined || field.contains(field.mapFromItem(this, mouse.x, mouse.y)))
                    return;
                // Later, so that a field that was pressed has taken it first.
                Qt.callLater(() => {
                    if (screen.Window.activeFocusItem === field)
                        screen.item.forceActiveFocus(Qt.MouseFocusReason);
                });
            }
        }
    }

    // A small tile of the focus view: the app's summary face, laid out at the
    // tile's real size and scaled up by as much as the window is scaled down.
    readonly property var place: window ? FocusView.placeOf(window.address) : null

    Loader {
        id: summary
        anchors.fill: parent
        active: !!win.place && !!AppStore.widgets[win.title_]
        z: 10
        // A Loader sizes what it loads, so the face sits one level in.
        sourceComponent: Item {
            SummaryFace {
                appId: win.appId
                entry: AppStore.widgets[win.title_] ?? null
                visible: usable
                Component.onCompleted: AppStore.faces[win.title_] = this
                Component.onDestruction: delete AppStore.faces[win.title_]
                width: win.place?.slot.w ?? 1
                height: win.place?.slot.h ?? 1
                transform: Scale {
                    xScale: win.width / Math.max(1, win.place?.slot.w ?? 1)
                    yScale: win.height / Math.max(1, win.place?.slot.h ?? 1)
                }
            }
        }
    }
}
