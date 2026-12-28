// The lock screen: its own Quickshell, started and kept running by ../lock.sh.
//@ pragma Env QSG_DISTANCEFIELD_ANTIALIASING=gray

import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import Quickshell.Services.Pam

ShellRoot {
    id: root

    readonly property string flag: Quickshell.env("MODERN_LOCK_FLAG")

    // What is typed, shared by the fields of every screen; and what is being
    // checked. Neither is kept once PAM has had it.
    property string draft
    property string secret
    property bool checking: false
    property string error
    signal refused

    function submit() {
        if (checking || draft === "")
            return;
        secret = draft;
        draft = "";
        error = "";
        checking = true;
        if (!pam.start())
            handOver();
    }

    // PAM cannot check anything here: the keeper (lock.sh) swaps in the
    // fallback lock screen, which has its own settings. Still covered meanwhile.
    function handOver() {
        fail("The password could not be checked.");
        fallbackWanted.running = true;
    }

    // Covered, with somewhere to type: only then is the lock confirmed.
    property bool fieldBuilt: false
    readonly property bool confirmed: lock.secure && fieldBuilt
    onConfirmedChanged: if (confirmed)
        mark.running = true

    function fail(message) {
        secret = "";
        checking = false;
        error = message;
        refused();
    }

    function unlock() {
        secret = "";
        draft = "";
        lock.locked = false;
        // Uncovered first, then forgotten: dying in between locks again.
        forget.running = true;
    }

    // The theme as the shell last wrote it; the dark preset if it never did.
    FileView {
        id: lookFile
        path: (Quickshell.env("XDG_STATE_HOME") || Quickshell.env("HOME") + "/.local/state") + "/modern-shell/look.json"
        blockLoading: true
        printErrors: false
    }

    readonly property var look: {
        const base = {
            background: "#1a1a1a",
            surface: "#2d2d30",
            elevated: "#38383b",
            text: "#e0e0e0",
            textMuted: "#9a9aa2",
            border: "#3e3e42",
            accent: "#60a5fa",
            accentText: "#0b1220",
            danger: "#f43f5e",
            focusRing: "#60a5fa",
            radius: 0,
            radiusSm: 0,
            font: "Liberation Sans",
            motion: 1
        };
        try {
            return Object.assign(base, JSON.parse(lookFile.text()));
        } catch (e) {
            return base;
        }
    }

    function ms(value) {
        return Math.round(value * look.motion);
    }

    PamContext {
        id: pam
        configDirectory: "pam"
        config: "lock"

        onPamMessage: {
            if (!responseRequired)
                return;
            respond(root.secret);
            root.secret = "";
        }
        onCompleted: result => {
            if (result === PamResult.Success)
                root.unlock();
            else
                root.fail(result === PamResult.MaxTries ? "Too many attempts. Try again." : "Wrong password.");
        }
        onError: root.handOver()
    }

    Process {
        id: forget
        command: ["rm", "-f", root.flag, root.flag + ".secure"]
        onExited: Qt.quit()
    }

    Process {
        id: mark
        command: ["touch", root.flag + ".secure"]
    }

    Process {
        id: fallbackWanted
        command: ["touch", root.flag + ".usefallback"]
    }

    SystemClock {
        id: clock
        precision: SystemClock.Minutes
    }

    WlSessionLock {
        id: lock
        locked: true

        WlSessionLockSurface {
            color: root.look.background

            Item {
                id: page
                anchors.fill: parent

                Component.onCompleted: {
                    field.forceActiveFocus();
                    entry.start();
                    root.fieldBuilt = true;
                }

                // The prototype's entrance: a short rise as it fades in.
                property real rise: 0
                opacity: 1
                ParallelAnimation {
                    id: entry
                    NumberAnimation {
                        target: page
                        property: "rise"
                        from: 16
                        to: 0
                        duration: root.ms(380)
                        easing.type: Easing.BezierSpline
                        easing.bezierCurve: [0.1, 0.9, 0.2, 1, 1, 1]
                    }
                    NumberAnimation {
                        target: page
                        property: "opacity"
                        from: 0
                        to: 1
                        duration: root.ms(240)
                    }
                }

                // A press anywhere gives the field the keyboard back.
                MouseArea {
                    anchors.fill: parent
                    onPressed: field.forceActiveFocus()
                }

                Column {
                    anchors.horizontalCenter: parent.horizontalCenter
                    y: Math.round(parent.height * 0.18) + page.rise
                    spacing: 8

                    Text {
                        anchors.horizontalCenter: parent.horizontalCenter
                        text: Qt.formatDateTime(clock.date, "HH:mm")
                        color: root.look.text
                        font.family: root.look.font
                        font.pixelSize: 96
                        font.weight: Font.Light
                    }

                    Text {
                        anchors.horizontalCenter: parent.horizontalCenter
                        text: Qt.formatDateTime(clock.date, "dddd, d MMMM")
                        color: root.look.textMuted
                        font.family: root.look.font
                        font.pixelSize: 18
                    }
                }

                Item {
                    id: form
                    property real shake: 0
                    x: Math.round((parent.width - width) / 2) + shake
                    y: Math.round(parent.height * 0.56) + page.rise
                    width: 320
                    height: column.height

                    SequentialAnimation {
                        id: shaking
                        NumberAnimation { target: form; property: "shake"; to: -10; duration: root.ms(50) }
                        NumberAnimation { target: form; property: "shake"; to: 8; duration: root.ms(70) }
                        NumberAnimation { target: form; property: "shake"; to: -5; duration: root.ms(70) }
                        NumberAnimation { target: form; property: "shake"; to: 0; duration: root.ms(60) }
                    }

                    Connections {
                        target: root
                        function onRefused() {
                            shaking.restart();
                            field.forceActiveFocus();
                        }
                        function onDraftChanged() {
                            if (field.text !== root.draft)
                                field.text = root.draft;
                        }
                    }

                    Column {
                        id: column
                        width: parent.width
                        spacing: 12

                        Text {
                            width: parent.width
                            horizontalAlignment: Text.AlignHCenter
                            text: Quickshell.env("USER")
                            textFormat: Text.PlainText
                            color: root.look.text
                            font.family: root.look.font
                            font.pixelSize: 14
                            font.weight: Font.DemiBold
                        }

                        Row {
                            spacing: 8

                            Rectangle {
                                width: column.width - 88
                                height: 36
                                color: root.look.surface
                                border.color: root.error ? root.look.danger : root.look.border
                                radius: root.look.radiusSm

                                Rectangle {
                                    anchors.fill: parent
                                    anchors.margins: -3
                                    visible: field.activeFocus
                                    color: "transparent"
                                    border.color: root.look.focusRing
                                    border.width: 2
                                    radius: parent.radius > 0 ? parent.radius + 3 : 0
                                }

                                TextInput {
                                    id: field
                                    x: 10
                                    width: parent.width - 20
                                    anchors.verticalCenter: parent.verticalCenter
                                    color: root.look.text
                                    font.family: root.look.font
                                    font.pixelSize: 14
                                    echoMode: TextInput.Password
                                    passwordMaskDelay: 0
                                    inputMethodHints: Qt.ImhSensitiveData | Qt.ImhNoPredictiveText
                                    selectByMouse: false
                                    clip: true
                                    text: root.draft
                                    readOnly: root.checking
                                    Accessible.name: "Password"
                                    onTextEdited: {
                                        root.draft = text;
                                        root.error = "";
                                    }
                                    onAccepted: root.submit()
                                    Keys.onEscapePressed: root.draft = ""
                                }

                                Text {
                                    x: 10
                                    anchors.verticalCenter: parent.verticalCenter
                                    visible: field.text === ""
                                    text: "Password"
                                    color: root.look.textMuted
                                    font: field.font
                                }
                            }

                            Rectangle {
                                width: 80
                                height: 36
                                radius: root.look.radiusSm
                                color: root.look.accent
                                opacity: root.draft && !root.checking ? 1 : 0.4
                                scale: press.pressed ? 0.96 : 1
                                Behavior on scale {
                                    NumberAnimation { duration: root.ms(90) }
                                }

                                Text {
                                    anchors.centerIn: parent
                                    text: "Unlock"
                                    color: root.look.accentText
                                    font.family: root.look.font
                                    font.pixelSize: 12
                                    font.weight: Font.DemiBold
                                }

                                MouseArea {
                                    id: press
                                    anchors.fill: parent
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: root.submit()
                                }
                            }
                        }

                        Text {
                            width: parent.width
                            height: 16
                            horizontalAlignment: Text.AlignHCenter
                            text: root.checking ? "Checking…" : root.error
                            color: root.checking ? root.look.textMuted : root.look.danger
                            font.family: root.look.font
                            font.pixelSize: 12
                        }
                    }
                }
            }
        }
    }

    Component.onCompleted: Quickshell.watchFiles = false
}
