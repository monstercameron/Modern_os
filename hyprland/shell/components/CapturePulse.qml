import QtQuick
import Quickshell
import Quickshell.Wayland

// Hyprland copies a captured window only when the screen next draws, and an app
// on a hidden desktop draws its next frame only once it has been copied: on a
// still screen the two wait for each other. While a live picture is up, one
// clear pixel in the corner keeps the screen drawing, ten times a second.
PanelWindow {
    id: root

    property bool on
    property bool beat
    // A tenth of a second keeps a live picture moving; one waited for wants sooner.
    property int every: 100

    visible: on
    implicitWidth: 1
    implicitHeight: 1
    color: beat ? "#01000000" : "#02000000"
    exclusionMode: ExclusionMode.Ignore
    mask: Region {}
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.namespace: "modern-pulse"
    anchors {
        top: true
        left: true
    }

    Timer {
        interval: root.every
        repeat: true
        running: root.on
        onTriggered: root.beat = !root.beat
    }
}
