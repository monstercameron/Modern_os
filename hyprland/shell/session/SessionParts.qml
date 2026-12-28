import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Hyprland
import Quickshell.Services.Mpris
import qs.services
import qs.apps

// Everything a daily desktop needs besides the windows and the bar. The lock
// screen itself is a separate process: see lock.sh.
Scope {
    id: root

    Idle {}
    PolkitDialog {}
    PowerMenu {}

    Osd {
        id: osd
    }

    // The lock screen is drawn with the theme in use.
    FileView {
        id: look
        path: (Quickshell.env("XDG_STATE_HOME") || Quickshell.env("HOME") + "/.local/state") + "/modern-shell/look.json"
        printErrors: false
        atomicWrites: true
    }

    readonly property string lookText: JSON.stringify({
        background: String(Theme.background),
        surface: String(Theme.surface),
        elevated: String(Theme.elevated),
        text: String(Theme.text),
        textMuted: String(Theme.textMuted),
        border: String(Theme.border),
        accent: String(Theme.accent),
        accentText: String(Theme.accentText),
        danger: String(Theme.danger),
        focusRing: String(Theme.focusRing),
        radius: Theme.radius.window,
        radiusSm: Theme.radius.control,
        font: Theme.font,
        motion: Theme.motion.level === "none" ? 0 : Theme.motion.speed
    })
    onLookTextChanged: look.setText(lookText)

    Component.onCompleted: {
        Quickshell.execDetached(["mkdir", "-p", look.path.substring(0, look.path.lastIndexOf("/"))]);
        later.start();
        SessionState.script("sleep-watch.sh");
        SessionState.script("portal.sh");
        // The plain lock screen, in case the usual one cannot start.
        SessionState.script("build-fallback.sh");
        // Still locked from before this shell started: the lock screen comes back.
        Quickshell.execDetached(["sh", "-c", "[ -e \"$XDG_RUNTIME_DIR/modern-lock-$HYPRLAND_INSTANCE_SIGNATURE\" ] && exec \"$0\"", Quickshell.shellDir + "/session/lock.sh"]);
    }

    Timer {
        id: later
        interval: 500
        onTriggered: look.setText(root.lookText)
    }

    // The media keys: another player if one is playing, else the shell's own.
    function media(what) {
        const players = [...Mpris.players.values];
        const channel = Playback.state.last ?? "";
        const ownPlaying = channel !== "" && Playback.state[channel].playing;
        const player = players.find(p => p.isPlaying) ?? (ownPlaying ? null : players.find(p => p.trackTitle) ?? null);
        if (player) {
            if (what === "play" && player.canTogglePlaying)
                player.togglePlaying();
            else if (what === "next" && player.canGoNext)
                player.next();
            else if (what === "previous" && player.canGoPrevious)
                player.previous();
        } else if (channel !== "") {
            if (what === "play")
                Playback.toggle(channel);
            else
                Playback.skip(channel, what === "next" ? 1 : -1);
        }
    }

    Instantiator {
        model: ["volume", "mic", "brightness"]

        delegate: GlobalShortcut {
            required property string modelData
            appid: "modern"
            name: "osd_" + modelData
            onPressed: osd.show(modelData)
        }
    }

    Instantiator {
        model: ["play", "next", "previous"]

        delegate: GlobalShortcut {
            required property string modelData
            appid: "modern"
            name: "media_" + modelData
            onPressed: root.media(modelData)
        }
    }

    GlobalShortcut {
        appid: "modern"
        name: "power"
        description: "Power menu"
        onPressed: SessionState.power()
    }

    // quickshell ipc -p <shell folder> call session lock
    IpcHandler {
        target: "session"

        function lock(): void {
            SessionState.lock();
        }

        function power(): void {
            SessionState.power();
        }
    }
}
