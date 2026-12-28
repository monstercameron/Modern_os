pragma ComponentBehavior: Bound

import QtQuick
import QtQuick.Shapes
import qs.services
import qs.components
import qs.apps
import qs.apps.ui

AppFrame {
    id: app

    readonly property var places: [
        {
            id: 1,
            name: "Work",
            eta: 12,
            via: "Market St",
            traffic: "Light",
            steps: ["Head north on 3rd", "Right onto Market St", "Arrive on the left"]
        },
        {
            id: 2,
            name: "Home",
            eta: 18,
            via: "Highway 84",
            traffic: "Moderate",
            steps: ["Merge onto Highway 84", "Exit 12 toward Oak", "Arrive on the right"]
        },
        {
            id: 3,
            name: "Coffee Shop",
            eta: 5,
            via: "3rd St",
            traffic: "Light",
            steps: ["Walk south on 3rd", "Arrive on the corner"]
        }
    ]
    property int at: 0
    readonly property var dest: places[at]
    property real zoom: 1
    property bool navigating: false
    property int step: 0

    function choose(i) {
        at = i;
        step = 0;
    }

    function ask(t) {
        const q = t.toLowerCase();
        const hit = places.findIndex(p => q.includes(p.name.toLowerCase()));
        if (hit >= 0) {
            choose(hit);
            return dest.name + ": " + dest.eta + " min via " + dest.via + ", traffic " + dest.traffic.toLowerCase() + ".";
        }
        if (/traffic/.test(q))
            return places.map(p => p.name + ": " + p.traffic).join("\n");
        if (/start|navigate|go/.test(q)) {
            navigating = true;
            step = 0;
            return "Navigating to " + dest.name + ".";
        }
        if (/stop|cancel/.test(q)) {
            navigating = false;
            return "Navigation cancelled.";
        }
        if (/step|direction/.test(q))
            return dest.steps.map((s, i) => (i + 1) + ". " + s).join("\n");
        return null;
    }

    Timer {
        interval: 2200
        repeat: true
        running: app.navigating
        onTriggered: {
            if (app.step + 1 < app.dest.steps.length) {
                app.step++;
            } else {
                app.navigating = false;
                app.step = 0;
            }
        }
    }

    title: "Maps"
    subtitle: dest.name + " · " + dest.eta + " min via " + dest.via
    onIntent: data => {
        if (data.action !== "navigate")
            return;
        choose(Math.max(0, places.findIndex(p => p.name === data.destination)));
        navigating = true;
    }
    consoleSpec: ({
            intro: "Maps console. Ask for a route, traffic, or start navigation.",
            suggestions: ["route to home", "how is traffic?", "start"],
            handler: t => app.ask(t)
        })

    toolbar: [
        Row {
            spacing: 4

            AButton {
                compact: true
                variant: "ghost"
                icon: "zoom-out"
                iconSize: 13
                name: "Zoom out"
                enabled: app.zoom > 0.61
                onClicked: app.zoom = Math.max(0.6, app.zoom - 0.2)
            }
            AButton {
                compact: true
                variant: "ghost"
                icon: "zoom-in"
                iconSize: 13
                name: "Zoom in"
                enabled: app.zoom < 1.99
                onClicked: app.zoom = Math.min(2, app.zoom + 0.2)
            }
        }
    ]

    sidebar: Component {
        ASidebar {
            Repeater {
                model: app.places

                ARow {
                    id: row
                    required property var modelData
                    required property int index
                    selected: index === app.at
                    name: modelData.name
                    onClicked: app.choose(index)

                    Column {
                        width: parent.width

                        Row {
                            spacing: 6

                            Icon {
                                anchors.verticalCenter: parent.verticalCenter
                                name: "map-pin"
                                size: 11
                                color: Theme.text
                            }
                            AText {
                                text: row.modelData.name
                                size: 12
                            }
                        }
                        AText {
                            text: row.modelData.eta + " min · " + row.modelData.traffic
                            line: 19.5
                            size: 10
                            muted: true
                        }
                    }
                }
            }
        }
    }

    Rectangle {
        width: parent.width
        height: parent.height - about.height
        color: Theme.surfaceAlt
        clip: true

        // The prototype's 400 by 260 sketch, filling the space and cropped.
        Item {
            anchors.centerIn: parent
            width: 400
            height: 260
            scale: Math.max(parent.width / 400, parent.height / 260) * app.zoom

            Behavior on scale {
                NumberAnimation {
                    duration: Theme.ms(Theme.motion.normal)
                }
            }

            Repeater {
                model: 9

                Rectangle {
                    required property int index
                    x: index * 50 - 0.5
                    width: 1
                    height: 260
                    color: Theme.border
                }
            }
            Repeater {
                model: 6

                Rectangle {
                    required property int index
                    y: index * 52 - 0.5
                    width: 400
                    height: 1
                    color: Theme.border
                }
            }
            Shape {
                anchors.fill: parent
                preferredRendererType: Shape.CurveRenderer

                ShapePath {
                    strokeColor: Theme.accent
                    strokeWidth: 4
                    fillColor: "transparent"
                    capStyle: ShapePath.RoundCap
                    joinStyle: ShapePath.RoundJoin

                    PathSvg {
                        path: "M50,210 L50,104 L200,104 L200,52 L350,52"
                    }
                }
            }
            Rectangle {
                x: 44
                y: 204
                width: 12
                height: 12
                radius: 6
                color: Theme.accent
            }
            Rectangle {
                x: 344
                y: 46
                width: 12
                height: 12
                radius: 6
                color: Theme.success
            }
            Path {
                id: route
                startX: 50
                startY: 210

                PathLine {
                    x: 50
                    y: 104
                }
                PathLine {
                    x: 200
                    y: 104
                }
                PathLine {
                    x: 200
                    y: 52
                }
                PathLine {
                    x: 350
                    y: 52
                }
            }
            Rectangle {
                id: dot
                visible: app.navigating
                width: 10
                height: 10
                radius: 5
                color: Theme.text
            }
            PathAnimation {
                target: dot
                path: route
                anchorPoint: Qt.point(5, 5)
                duration: 6000
                loops: Animation.Infinite
                running: app.navigating
            }
        }

        Rectangle {
            x: 8
            y: 8
            width: percent.implicitWidth + 16
            height: 23
            color: Theme.surface
            radius: Theme.radius.control

            AText {
                id: percent
                anchors.centerIn: parent
                text: Math.round(app.zoom * 100) + "%"
                size: 10
            }
        }
    }

    Column {
        id: about
        anchors.bottom: parent.bottom
        width: parent.width

        Rectangle {
            width: parent.width
            height: 1
            color: Theme.border
        }
        Item {
            width: parent.width
            height: 61.5

            Column {
                x: 12
                anchors.verticalCenter: parent.verticalCenter
                width: parent.width - go.width - 36

                AText {
                    width: parent.width
                    text: app.dest.name
                    size: 12
                    font.weight: Font.Medium
                }
                AText {
                    width: parent.width
                    text: app.dest.eta + " min · via " + app.dest.via + " · traffic " + app.dest.traffic.toLowerCase()
                    line: 19.5
                    size: 11
                    muted: true
                }
            }
            AButton {
                id: go
                anchors.right: parent.right
                anchors.rightMargin: 12
                anchors.verticalCenter: parent.verticalCenter
                variant: app.navigating ? "danger" : "accent"
                icon: app.navigating ? "" : "play"
                text: app.navigating ? "Stop" : "Start"
                onClicked: {
                    app.navigating = !app.navigating;
                    app.step = 0;
                }
            }
        }
        Column {
            visible: app.navigating
            x: 12
            width: parent.width - 24
            bottomPadding: 12

            Repeater {
                model: app.dest.steps

                Row {
                    id: line
                    required property string modelData
                    required property int index
                    height: 22
                    spacing: 8
                    opacity: index === app.step ? 1 : 0.45

                    AText {
                        width: 16
                        anchors.verticalCenter: parent.verticalCenter
                        horizontalAlignment: Text.AlignHCenter
                        text: line.index + 1
                        size: 10
                        mono: true
                        color: line.index === app.step ? Theme.accentInk : Theme.textMuted
                    }
                    AText {
                        anchors.verticalCenter: parent.verticalCenter
                        text: line.modelData
                        size: 12
                    }
                }
            }
        }
    }
}
