pragma ComponentBehavior: Bound

import QtQuick
import Quickshell.Io
import qs.services
import qs.components
import qs.apps
import qs.apps.ui

// The prototype's terminal. Its own commands report on the real desktop;
// anything else is run by a real shell in the current folder.
AppFrame {
    id: app

    readonly property string home: Media.home
    property string cwd: home
    readonly property string shownCwd: cwd === home ? "~" : cwd.startsWith(home + "/") ? "~" + cwd.slice(home.length) : cwd
    property var history: [
        {
            kind: "out",
            text: "Modern OS shell. Type `help` for what this understands."
        }
    ]
    property var past: []
    property int pastIndex: -1
    readonly property bool busy: shell.running || mover.running || lister.running

    function say(text) {
        history = history.concat([
            {
                kind: "out",
                text: text
            }
        ]).slice(-200);
    }

    function place(w) {
        return "ws" + w.workspace.id + " " + (w.floating ? "floating" : "tiled") + (w.workspace.id < 0 ? " hidden" : "");
    }

    function appName(w) {
        return AppStore.appOf(w)?.id ?? (w.class === "org.quickshell" ? w.title.toLowerCase() : w.class);
    }

    function run(raw) {
        const line = raw.trim();
        if (!line || busy)
            return;
        past = [line].concat(past).slice(0, 100);
        pastIndex = -1;
        history = history.concat([
            {
                kind: "in",
                text: line,
                cwd: shownCwd
            }
        ]).slice(-200);

        const [cmd, ...args] = line.split(/\s+/);
        const windows = Desktop.windows.filter(w => w.address !== Desktop.mark);
        switch (cmd) {
        case "help":
            say(["help              this list", "ls                list the current directory", "cd <dir>          change directory (.. to go up)", "pwd               print the working directory", "windows           list open windows from the kernel", "ws                show workspaces and their contents", "theme             show the active theme tokens", "keys              list the desktop key bindings", "echo <text>       print text", "<command>         anything else runs in a real shell", "clear             clear the screen"].join("\n"));
            break;
        case "cd":
            {
                const target = line.slice(2).trim() || "~";
                mover.command = ["sh", "-c", "cd -- \"$1\" || exit 1; t=$2; case $t in '~') t=$HOME;; '~/'*) t=$HOME/${t#??};; esac; cd -- \"$t\" 2>/dev/null && pwd", "sh", cwd, target];
                mover.target = target;
                mover.running = true;
                break;
            }
        case "pwd":
            say(shownCwd);
            break;
        case "ls":
            if (args.length) {
                sh(line);
            } else {
                lister.command = ["sh", "-c", "cd -- \"$1\" && ls -1", "sh", cwd];
                lister.running = true;
            }
            break;
        case "windows":
            say(windows.length ? windows.map(w => w.address.slice(-8).padEnd(10) + " " + appName(w).padEnd(12) + " " + place(w)).join("\n") : "No windows open.");
            break;
        case "ws":
            // as many as the bar shows
            say(Array.from({
                length: Math.max(5, Desktop.workspace, ...windows.map(w => w.workspace.id).filter(n => n <= 9))
            }, (_, i) => i + 1).map(n => {
                const on = windows.filter(w => w.workspace.id === n);
                return (n === Desktop.workspace ? "*" : " ") + " " + n + "  " + (on.length ? on.map(appName).join(", ") : "(empty)");
            }).join("\n"));
            break;
        case "theme":
            say([["accent", Theme.accent], ["background", Theme.background], ["surface", Theme.surface], ["text", Theme.text], ["border", Theme.border], ["radius", Theme.radius.window + "px"], ["border-width", Theme.borderWidth + "px"], ["window-gap", Theme.windowGap + "px"]].map(p => "--theme-" + p[0] + ": " + p[1]).join("\n"));
            break;
        case "keys":
            say(Binds.list.slice(0, 14).map(b => b.keys.padEnd(22) + " " + b.text).join("\n") || "No bindings registered.");
            break;
        case "echo":
            say(args.join(" "));
            break;
        case "clear":
            history = [];
            break;
        default:
            sh(line);
        }
    }

    function sh(line) {
        shell.command = ["sh", "-c", "cd -- \"$1\" && exec timeout 30 sh -c \"$2\" 2>&1 < /dev/null | head -c 20000", "sh", cwd, line];
        shell.running = true;
    }

    function recall(step) {
        const next = pastIndex + step;
        if (next < 0) {
            pastIndex = -1;
            input.text = "";
        } else if (past[next] !== undefined) {
            pastIndex = next;
            input.text = past[next];
        }
    }

    Process {
        id: shell
        stdout: StdioCollector {
            onStreamFinished: {
                const out = this.text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\n$/, "");
                if (out)
                    app.say(out);
            }
        }
    }
    Process {
        id: lister
        stdout: StdioCollector {
            onStreamFinished: app.say(this.text.split("\n").filter(Boolean).slice(0, 200).join("  ") || "(empty)")
        }
    }
    Process {
        id: mover
        property string target
        stdout: StdioCollector {
            id: moved
        }
        onExited: code => {
            if (code === 0)
                app.cwd = moved.text.trim();
            else
                app.say("cd: no such directory: " + target);
        }
    }

    title: "Terminal"
    subtitle: shownCwd + " · " + past.length + " commands"
    onIntent: data => {
        if (data.action === "rerun")
            run(data.command);
    }
    consoleSpec: ({
            intro: "Terminal console. Ask in plain words and I will run the matching command.",
            suggestions: ["what windows are open?", "show the theme", "list keys"],
            handler: t => {
                const q = t.toLowerCase();
                const found = [[/window/, "windows"], [/workspace/, "ws"], [/theme|colour|color/, "theme"], [/key|shortcut|binding/, "keys"], [/file|list|director/, "ls"]].find(p => p[0].test(q));
                if (!found)
                    return null;
                app.run(found[1]);
                return "Ran `" + found[1] + "`.";
            }
        })
    widget: ({
            cwd: shownCwd,
            input: input.text,
            lines: history.slice(-14).flatMap(h => h.kind === "in" ? [h.cwd + "$ " + h.text] : h.text.split("\n")).slice(-14)
        })

    Rectangle {
        anchors.fill: parent
        color: "#0a0a0a"
    }

    Flickable {
        id: screen
        anchors.fill: parent
        contentHeight: column.height + 24
        boundsBehavior: Flickable.StopAtBounds
        clip: true
        onContentHeightChanged: contentY = Math.max(0, contentHeight - height)

        // Typing works as soon as the window has the keyboard: the first key
        // moves to the prompt, which is not focused until then.
        focus: true
        Component.onCompleted: forceActiveFocus()
        Keys.onTabPressed: app.chromeStop.forceActiveFocus(Qt.TabFocusReason)
        Keys.onPressed: event => {
            if (input.activeFocus || event.modifiers & (Qt.ControlModifier | Qt.MetaModifier | Qt.AltModifier))
                return;
            const enter = event.key === Qt.Key_Return || event.key === Qt.Key_Enter;
            const typed = event.text.length === 1 && event.text >= " " && event.text !== "~" && event.text !== "\x7f";
            if (!typed && !enter && event.key !== Qt.Key_Backspace && event.key !== Qt.Key_Up && event.key !== Qt.Key_Down)
                return;
            input.forceActiveFocus();
            if (typed)
                input.insert(input.cursorPosition, event.text);
            else if (enter)
                input.accepted();
            else if (event.key === Qt.Key_Backspace)
                input.text = input.text.slice(0, -1);
            else
                app.recall(event.key === Qt.Key_Up ? 1 : -1);
            event.accepted = true;
        }

        MouseArea {
            width: screen.width
            height: Math.max(screen.height, screen.contentHeight)
            cursorShape: Qt.IBeamCursor
            onClicked: input.forceActiveFocus()
        }

        Column {
            id: column
            x: 12
            y: 12
            width: parent.width - 24

            Repeater {
                model: app.history

                Row {
                    id: entry
                    required property var modelData
                    spacing: 7

                    AText {
                        visible: entry.modelData.kind === "in"
                        text: (entry.modelData.cwd ?? "") + "$"
                        size: 12
                        line: 19.5
                        mono: true
                        color: "#5eead4"
                    }
                    AText {
                        width: entry.modelData.kind === "in" ? implicitWidth : column.width
                        wraps: entry.modelData.kind !== "in"
                        text: entry.modelData.text
                        size: 12
                        line: 19.5
                        mono: true
                        color: entry.modelData.kind === "in" ? "#6ee7a8" : "#a7f3d0"
                    }
                }
            }

            Item {
                width: parent.width
                height: 20

                AText {
                    id: prompt
                    text: app.shownCwd + "$"
                    size: 12
                    line: 19.5
                    mono: true
                    color: "#5eead4"
                }
                Rectangle {
                    x: prompt.width + 6
                    width: parent.width - x
                    y: -3
                    height: 24
                    color: Theme.surfaceAlt

                    // the demo rings its focused prompt
                    Rectangle {
                        anchors.fill: parent
                        visible: input.activeFocus
                        color: "transparent"
                        border.color: Theme.focusRing
                        border.width: 2
                    }

                    TextInput {
                        id: input
                        anchors.fill: parent
                        verticalAlignment: TextInput.AlignVCenter
                        color: "#6ee7a8"
                        selectionColor: "#0041ab"
                        selectedTextColor: "white"
                        font.family: AppStore.mono
                        font.pixelSize: 12
                        clip: true
                        activeFocusOnTab: true
                        Accessible.name: "Terminal input"
                        onAccepted: {
                            if (app.busy)
                                return;
                            app.run(text);
                            text = "";
                        }
                        Keys.onUpPressed: app.recall(1)
                        Keys.onDownPressed: app.recall(-1)
                        Keys.onPressed: event => {
                            // Ctrl+C stops the command that is running.
                            if (event.key === Qt.Key_C && event.modifiers & Qt.ControlModifier && shell.running) {
                                shell.signal(2);
                                event.accepted = true;
                            }
                        }
                    }
                }
            }
        }
    }
}
