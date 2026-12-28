pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui

AppFrame {
    id: app

    property date now: new Date()
    property real ticked: Date.now()
    property string tab: "clock"
    readonly property var stopped: ({
            startedAt: null,
            total: 0,
            laps: []
        })
    readonly property var watch: Example.value("clock.stopwatch", stopped)
    readonly property bool running: watch.startedAt !== null
    readonly property real elapsed: watch.total + (running ? Math.max(0, ticked - watch.startedAt) / 1000 : 0)
    readonly property string sw: String(Math.floor(elapsed / 60)).padStart(2, "0") + ":" + String(Math.floor(elapsed % 60)).padStart(2, "0") + "." + Math.floor((elapsed % 1) * 10)
    readonly property var zones: [
        {
            city: "San Francisco",
            offset: 0
        },
        {
            city: "New York",
            offset: 3
        },
        {
            city: "London",
            offset: 8
        },
        {
            city: "Tokyo",
            offset: 16
        }
    ]

    function time(d) {
        return Qt.formatTime(d, "h:mm:ss AP");
    }

    function shift(h) {
        return new Date(now.getTime() + h * 3600000);
    }

    function setRunning(on) {
        if (on === running)
            return;
        ticked = Date.now();
        Example.set("clock.stopwatch", on ? Object.assign({}, watch, {
            startedAt: Date.now()
        }) : Object.assign({}, watch, {
            startedAt: null,
            total: watch.total + (Date.now() - watch.startedAt) / 1000
        }));
    }

    function lap() {
        Example.set("clock.stopwatch", Object.assign({}, watch, {
            laps: [sw].concat(watch.laps)
        }));
    }

    function reset() {
        Example.set("clock.stopwatch", stopped);
    }

    function ask(t) {
        const q = t.toLowerCase();
        if (/start/.test(q)) {
            tab = "stopwatch";
            setRunning(true);
            return "Stopwatch running.";
        }
        if (/stop|pause/.test(q)) {
            setRunning(false);
            return "Stopped at " + sw + ".";
        }
        if (/lap/.test(q)) {
            const at = sw;
            lap();
            return "Lap at " + at + ".";
        }
        if (/reset/.test(q)) {
            reset();
            return "Stopwatch reset.";
        }
        const hit = zones.find(z => q.includes(z.city.toLowerCase().split(" ")[0]));
        if (hit)
            return hit.city + ": " + time(shift(hit.offset));
        if (/time/.test(q))
            return zones.map(z => z.city + ": " + time(shift(z.offset))).join("\n");
        return null;
    }

    Timer {
        interval: 1000
        repeat: true
        running: true
        onTriggered: app.now = new Date()
    }
    Timer {
        interval: 100
        repeat: true
        running: app.running
        triggeredOnStart: true
        onTriggered: app.ticked = Date.now()
    }

    title: "Clock"
    subtitle: tab === "clock" ? time(now) : sw
    consoleSpec: ({
            intro: "Clock console. Ask the time somewhere, or run the stopwatch.",
            suggestions: ["time in tokyo", "start stopwatch", "lap"],
            handler: t => app.ask(t)
        })
    widget: ({
            tab: tab,
            time: time(now),
            date: Qt.formatDate(now, "ddd MMM dd yyyy"),
            stopwatch: sw,
            running: running,
            laps: watch.laps.length
        })
    widgetActions: ({
            stopwatch: () => app.setRunning(!app.running)
        })

    toolbar: [
        ASegmented {
            options: ["clock", "stopwatch"]
            value: app.tab
            onChanged: value => app.tab = value
        }
    ]

    APane {
        anchors.fill: parent
        visible: app.tab === "clock"

        ACard {
            width: parent.width
            pad: 20

            Column {
                width: parent.width

                AText {
                    width: parent.width
                    horizontalAlignment: Text.AlignHCenter
                    text: app.time(app.now)
                    size: 36
                    line: 40
                    mono: true
                    font.weight: Font.DemiBold
                }
                AText {
                    width: parent.width
                    horizontalAlignment: Text.AlignHCenter
                    text: Qt.formatDate(app.now, "ddd MMM dd yyyy")
                    line: 19.5
                    size: 12
                    muted: true
                }
            }
        }

        Column {
            width: parent.width

            ASection {
                text: "World clocks"
            }
            ACard {
                width: parent.width

                Column {
                    width: parent.width

                    Repeater {
                        model: app.zones

                        ARow {
                            id: zone
                            required property var modelData
                            pressable: false

                            Item {
                                width: parent.width
                                height: 18

                                AText {
                                    text: zone.modelData.city
                                    size: 12
                                }
                                Row {
                                    anchors.right: parent.right
                                    spacing: 8

                                    AText {
                                        anchors.verticalCenter: parent.verticalCenter
                                        visible: !app.tiny
                                        text: zone.modelData.offset === 0 ? "local" : "+" + zone.modelData.offset + "h"
                                        size: 10
                                        muted: true
                                    }
                                    AText {
                                        text: app.time(app.shift(zone.modelData.offset))
                                        size: 12
                                        mono: true
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    APane {
        anchors.fill: parent
        visible: app.tab === "stopwatch"

        ACard {
            width: parent.width
            pad: 24

            AText {
                width: parent.width
                horizontalAlignment: Text.AlignHCenter
                text: app.sw
                size: 36
                line: 40
                mono: true
                font.weight: Font.DemiBold
            }
        }

        Row {
            width: parent.width
            spacing: 8
            readonly property real cell: (width - 16) / 3

            AButton {
                width: parent.cell
                variant: "accent"
                icon: app.running ? "pause" : "play"
                iconSize: 13
                text: app.running ? "Stop" : "Start"
                onClicked: app.setRunning(!app.running)
            }
            AButton {
                width: parent.cell
                icon: "flag"
                iconSize: 13
                text: "Lap"
                enabled: app.running
                onClicked: app.lap()
            }
            AButton {
                width: parent.cell
                text: "Reset"
                enabled: app.running || app.elapsed > 0
                onClicked: app.reset()
            }
        }

        ACard {
            visible: app.watch.laps.length > 0
            width: parent.width

            Column {
                width: parent.width

                Repeater {
                    model: app.watch.laps

                    ARow {
                        id: lapRow
                        required property string modelData
                        required property int index
                        pressable: false

                        Row {
                            AText {
                                width: 40
                                text: "#" + (app.watch.laps.length - lapRow.index)
                                size: 12
                                mono: true
                                muted: true
                            }
                            AText {
                                text: lapRow.modelData
                                size: 12
                                mono: true
                            }
                        }
                    }
                }
            }
        }
    }
}
