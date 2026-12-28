pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui

AppFrame {
    id: app

    property string expr
    property var history: []
    property real memory: 0

    function evaluate(input) {
        if (!/^[\d\s+\-*/().%]+$/.test(input))
            throw new Error("only numbers and + - * / ( ) are allowed");
        let value;
        try {
            value = Function("\"use strict\"; return (" + input + ")")();
        } catch (error) {
            // The prototype shows its browser's words; Qt only says "Parse error".
            const lead = input.match(/^\s*([*\/%])/);
            const open = /[+\-*\/%.(]\s*$/.test(input);
            throw new Error(lead ? "Unexpected token '" + lead[1] + "'" : open ? "Unexpected token ')'" : error.message);
        }
        if (typeof value !== "number" || !Number.isFinite(value))
            throw new Error("that does not come out to a number");
        return value;
    }

    function note(entry) {
        history = [entry].concat(history).slice(0, 14);
    }

    function run(input) {
        try {
            const value = evaluate(input);
            note({
                expr: input,
                value: value
            });
            expr = String(value);
            return value;
        } catch (error) {
            note({
                expr: input,
                error: error.message
            });
            return null;
        }
    }

    function press(k) {
        if (k === "=") {
            if (expr.trim())
                run(expr);
        } else {
            expr += k;
        }
    }

    title: "Calculator"
    subtitle: memory ? "Memory: " + memory : history.length + " in history"
    consoleSpec: ({
            intro: "Calculator console. Type an expression and I will work it out.",
            suggestions: ["12 * (3 + 4)", "1024 / 8"],
            handler: t => {
                try {
                    const value = app.evaluate(t);
                    app.note({
                        expr: t,
                        value: value
                    });
                    app.expr = String(value);
                    return t + " = " + value;
                } catch (error) {
                    return "I can't evaluate that — " + error.message + ".";
                }
            }
        })
    widget: ({
            expr: expr,
            memory: memory,
            last: history[0] ?? null
        })

    APane {
        id: pane
        anchors.fill: parent
        focus: true

        // Typing works as soon as the window has the keyboard.
        Keys.onPressed: event => {
            if (event.modifiers & (Qt.ControlModifier | Qt.MetaModifier | Qt.AltModifier))
                return;
            if (event.key === Qt.Key_Escape)
                app.expr = "";
            else if (event.text === "=" || event.key === Qt.Key_Return || event.key === Qt.Key_Enter)
                app.press("=");
            else if (event.key === Qt.Key_Backspace)
                app.expr = app.expr.slice(0, -1);
            else if (/^[\d+\-*\/().%]$/.test(event.text))
                app.expr += event.text;
            else
                return;
            event.accepted = true;
        }
        Component.onCompleted: forceActiveFocus()
        // From the window itself Tab goes to its buttons first.
        Keys.onTabPressed: app.chromeStop.forceActiveFocus(Qt.TabFocusReason)

        ACard {
            width: parent.width
            pad: 12

            TextInput {
                id: display
                AFocusRing {}
                width: parent.width
                height: 32
                leftPadding: 12
                rightPadding: 12
                horizontalAlignment: TextInput.AlignRight
                verticalAlignment: TextInput.AlignVCenter
                color: Theme.text
                selectionColor: "#0041ab"
                selectedTextColor: "white"
                font.family: AppStore.mono
                font.pixelSize: 24
                clip: true
                selectByMouse: true
                activeFocusOnTab: true
                Accessible.name: "Expression"
                onTextEdited: app.expr = text
                onAccepted: app.press("=")
                Keys.onEscapePressed: app.expr = ""

                Binding on text {
                    value: app.expr
                }

                Rectangle {
                    z: -1
                    anchors.fill: parent
                    radius: Theme.radius.control
                    color: Theme.surfaceAlt
                }
                AText {
                    anchors.right: parent.right
                    anchors.rightMargin: 12
                    anchors.verticalCenter: parent.verticalCenter
                    visible: !display.text
                    text: "0"
                    size: 24
                    mono: true
                    color: Theme.alpha(Theme.text, 0.5)
                }
            }
        }

        Row {
            width: parent.width
            spacing: 6
            readonly property real cell: (width - 12) / 3

            AButton {
                width: parent.cell
                text: "MS"
                enabled: app.expr.trim() !== "" && Number.isFinite(Number(app.expr))
                activeFocusOnTab: true
                onClicked: {
                    app.memory = Number(app.expr) || 0;
                    pane.forceActiveFocus();
                }
            }
            AButton {
                width: parent.cell
                text: "MR"
                onClicked: {
                    app.expr += String(app.memory);
                    pane.forceActiveFocus();
                }
            }
            AButton {
                width: parent.cell
                text: "MC"
                enabled: app.memory !== 0
                onClicked: {
                    app.memory = 0;
                    pane.forceActiveFocus();
                }
            }
        }

        Grid {
            id: keys
            width: parent.width
            columns: 4
            spacing: 6

            Repeater {
                model: ["Clear", "←", "(", ")", "7", "8", "9", "/", "4", "5", "6", "*", "1", "2", "3", "-", "0", ".", "=", "+"]

                AButton {
                    required property string modelData
                    required property int index
                    width: (keys.width - 18) / 4
                    variant: modelData === "=" ? "accent" : "default"
                    text: modelData
                    mono: index >= 4
                    name: modelData === "←" ? "Backspace" : modelData
                    enabled: modelData === "Clear" || modelData === "←" ? app.expr !== "" : modelData === "=" ? app.expr.trim() !== "" : true
                    onClicked: {
                        if (modelData === "Clear")
                            app.expr = "";
                        else if (modelData === "←")
                            app.expr = app.expr.slice(0, -1);
                        else
                            app.press(modelData);
                        pane.forceActiveFocus();
                    }
                }
            }
        }

        Column {
            visible: app.history.length > 0
            width: parent.width

            Item {
                width: parent.width
                height: 25

                AText {
                    text: "HISTORY"
                    size: 11
                    muted: true
                    font.weight: Font.DemiBold
                    font.letterSpacing: 0.55
                }
                AText {
                    anchors.right: parent.right
                    text: "Clear"
                    size: 10
                    muted: true

                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: app.history = []
                    }
                }
            }

            Repeater {
                model: app.history

                Item {
                    id: entry
                    required property var modelData
                    width: parent.width
                    height: 22

                    AText {
                        y: 2
                        width: parent.width / 2
                        text: entry.modelData.expr
                        size: 12
                        mono: true
                        muted: true
                    }
                    AText {
                        y: 2
                        anchors.right: parent.right
                        width: Math.min(implicitWidth, parent.width / 2 - 12)
                        text: entry.modelData.error ?? entry.modelData.value
                        size: 12
                        mono: true
                        color: entry.modelData.error ? Theme.dangerInk : Theme.text
                    }
                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: app.expr = entry.modelData.error ? entry.modelData.expr : String(entry.modelData.value)
                    }
                }
            }
        }
    }
}
