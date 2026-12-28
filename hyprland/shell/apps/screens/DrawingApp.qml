pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui

AppFrame {
    id: app

    property var strokes: Example.value("drawing", []).slice()
    property color colour: "#60a5fa"
    property int brush: 4
    readonly property var palette: ["#60a5fa", "#e3008c", "#7fba00", "#f7a600", "#ffffff", "#111111"]

    function commit(next) {
        strokes = next;
        Example.set("drawing", next);
        canvas.repaint();
    }

    function undo() {
        commit(strokes.slice(0, -1));
    }

    function clear() {
        commit([]);
    }

    function ask(t) {
        const q = t.toLowerCase();
        if (/clear/.test(q)) {
            clear();
            return "Canvas cleared.";
        }
        if (/undo/.test(q)) {
            undo();
            return "Undid the last stroke.";
        }
        if (/size|brush/.test(q)) {
            const n = parseInt(q.replace(/\D+/g, ""), 10);
            if (n) {
                brush = Math.min(20, n);
                return "Brush is " + Math.min(20, n) + "px.";
            }
        }
        const map = {
            blue: "#60a5fa",
            pink: "#e3008c",
            green: "#7fba00",
            orange: "#f7a600",
            white: "#ffffff",
            black: "#111111"
        };
        const found = Object.keys(map).find(k => q.includes(k));
        if (found) {
            colour = map[found];
            return "Brush is now " + found + ".";
        }
        return null;
    }

    Connections {
        target: Example

        function onWasReset() {
            app.strokes = [];
            canvas.repaint();
        }
    }

    title: "Drawing"
    subtitle: brush + "px brush · click and drag"
    consoleSpec: ({
            intro: "Drawing console. Change colour or size, undo, or clear.",
            suggestions: ["color pink", "size 12", "undo", "clear"],
            handler: t => app.ask(t)
        })

    toolbar: [
        Row {
            height: 28
            spacing: 4

            Repeater {
                model: app.palette

                Rectangle {
                    id: swatch
                    required property string modelData
                    anchors.verticalCenter: parent.verticalCenter
                    width: 24
                    height: 24
                    color: modelData
                    border.color: Qt.colorEqual(app.colour, modelData) ? Theme.text : "transparent"
                    scale: over.containsMouse ? 1.25 : 1
                    activeFocusOnTab: true
                    Accessible.role: Accessible.Button
                    Accessible.name: "Colour " + modelData
                    Keys.onSpacePressed: app.colour = modelData
                    Keys.onReturnPressed: app.colour = modelData

                    MouseArea {
                        id: over
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: app.colour = swatch.modelData
                    }
                }
            }
        },
        Range {
            anchors.verticalCenter: parent.verticalCenter
            width: 64
            height: 16
            from: 1
            to: 20
            value: app.brush
            name: "Brush size"
            onMoved: v => app.brush = v
        },
        Row {
            spacing: 4

            AButton {
                compact: true
                variant: "ghost"
                icon: "undo-2"
                iconSize: 13
                tip: "Undo"
                enabled: app.strokes.length > 0
                onClicked: app.undo()
            }
            AButton {
                compact: true
                variant: "ghost"
                icon: "eraser"
                iconSize: 13
                tip: "Clear"
                enabled: app.strokes.length > 0
                onClicked: app.clear()
            }
        }
    ]

    Rectangle {
        anchors.fill: parent
        color: Theme.surfaceAlt
    }

    // The prototype's 900 by 560 picture, stretched to the window.
    Canvas {
        id: canvas

        property var fresh: []
        property bool all: true

        width: 900
        height: 560
        transform: Scale {
            xScale: canvas.parent.width / 900
            yScale: canvas.parent.height / 560
        }

        function repaint() {
            all = true;
            fresh = [];
            requestPaint();
        }

        function dot(ctx, p) {
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
        }

        onPaint: {
            const ctx = getContext("2d");
            if (all) {
                ctx.clearRect(0, 0, width, height);
                for (const stroke of app.strokes)
                    for (const p of stroke)
                        dot(ctx, p);
                all = false;
            } else {
                for (const p of fresh)
                    dot(ctx, p);
            }
            fresh = [];
        }
        onAvailableChanged: repaint()

        MouseArea {
            anchors.fill: parent
            cursorShape: Qt.CrossCursor
            preventStealing: true

            function paint(x, y) {
                const p = {
                    x: x,
                    y: y,
                    color: String(app.colour),
                    size: app.brush
                };
                app.strokes[app.strokes.length - 1].push(p);
                canvas.fresh.push(p);
                canvas.requestPaint();
            }

            onPressed: event => {
                app.strokes.push([]);
                paint(event.x, event.y);
            }
            onPositionChanged: event => paint(event.x, event.y)
            onReleased: app.commit(app.strokes.slice())
        }
    }
}
