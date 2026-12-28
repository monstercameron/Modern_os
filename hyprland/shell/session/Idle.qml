import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import qs.services

// Dim, then lock, then screens off, when nothing is touched. Apps that ask to
// keep the screen awake (a video playing) stop all three.
Scope {
    id: root

    // Changes are logged: journalctl -b -t vm-session or -t modern-session.
    function note(what) {
        console.log("idle: " + what);
    }

    // No input, whatever inhibitors say. When it is this long and the lock
    // monitor still sees something keeping the screen awake, ask what.
    IdleMonitor {
        id: untouched
        enabled: SessionState.lockAfter > 0
        timeout: Math.max(1, SessionState.lockAfter)
        respectInhibitors: false
        onIsIdleChanged: root.note("no input=" + isIdle)
    }

    // Hyprland can stay "inhibited" after the window that asked has gone, and
    // then none of the monitors below ever fire. So while nothing is touched and
    // nothing is locked, look for a real reason every few seconds. After a whole
    // lock period without one, lock anyway: longer than the lock monitor takes
    // once an inhibitor is properly gone, so it does not cut that short.
    property double unexplainedSince: 0

    Timer {
        interval: Math.max(2000, Math.min(30000, SessionState.lockAfter * 250))
        repeat: true
        running: untouched.isIdle && !lockIdle.isIdle
        onRunningChanged: root.unexplainedSince = 0
        onTriggered: reason.running = true
    }

    Process {
        id: reason
        command: ["sh", "-c", "[ -e \"$XDG_RUNTIME_DIR/modern-lock-$HYPRLAND_INSTANCE_SIGNATURE\" ] && echo locked; hyprctl -j clients"]
        stdout: StdioCollector {
            onStreamFinished: {
                if (text.startsWith("locked"))
                    return;
                let window;
                try {
                    window = JSON.parse(text).find(c => c.inhibitingIdle);
                } catch (e) {}
                if (window || root.watching) {
                    root.unexplainedSince = 0;
                } else if (!root.unexplainedSince) {
                    root.unexplainedSince = Date.now();
                } else if (untouched.isIdle && Date.now() - root.unexplainedSince >= SessionState.lockAfter * 1000 + 5000) {
                    console.warn("idle: inhibited with nothing to show for it; locking anyway");
                    root.unexplainedSince = 0;
                    SessionState.lock();
                }
            }
        }
    }

    readonly property bool watching: SessionState.watching > 0
    onWatchingChanged: note("own video=" + watching)

    IdleMonitor {
        id: dim
        enabled: SessionState.dimAfter > 0
        timeout: Math.max(1, SessionState.dimAfter)
        respectInhibitors: true
    }

    IdleMonitor {
        id: lockIdle
        enabled: SessionState.lockAfter > 0
        timeout: Math.max(1, SessionState.lockAfter)
        respectInhibitors: true
        onIsIdleChanged: {
            root.note("lock timer=" + isIdle);
            if (isIdle)
                SessionState.lock();
        }
    }

    IdleMonitor {
        id: off
        enabled: SessionState.offAfter > 0
        timeout: Math.max(1, SessionState.offAfter)
        respectInhibitors: true
        onIsIdleChanged: Desktop.dispatch('hl.dsp.dpms({ action = "' + (isIdle ? "disable" : "enable") + '" })')
    }

    // Darkens every screen as a warning; the next movement clears it. The lock
    // screen covers it.
    Variants {
        model: Quickshell.screens

        PanelWindow {
            required property var modelData
            property real shade: dim.isIdle ? 0.55 : 0

            screen: modelData
            visible: shade > 0
            color: Qt.rgba(0, 0, 0, shade)
            exclusionMode: ExclusionMode.Ignore
            WlrLayershell.namespace: "modern-dim"
            WlrLayershell.layer: WlrLayer.Overlay
            mask: Region {}
            anchors {
                top: true
                bottom: true
                left: true
                right: true
            }

            Behavior on shade {
                NumberAnimation {
                    duration: Theme.ms(dim.isIdle ? 1200 : Theme.motion.fast)
                }
            }
        }
    }

    // The shell's own players are not windows of their own to Hyprland.
    PanelWindow {
        id: awake
        implicitWidth: 1
        implicitHeight: 1
        color: "transparent"
        exclusionMode: ExclusionMode.Ignore
        WlrLayershell.namespace: "modern-awake"
        mask: Region {}
        anchors {
            top: true
            left: true
        }
    }

    IdleInhibitor {
        window: awake
        enabled: root.watching
    }
}
