pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui
import "../data/demoData.mjs" as Demo

AppFrame {
    id: app

    readonly property var w: Demo.WEATHER
    property string unit: "F"
    property int day: 0
    readonly property var selected: w.days[day]

    function conv(f) {
        return unit === "F" ? f : Math.round((f - 32) * 5 / 9);
    }

    function ask(t) {
        const q = t.toLowerCase();
        if (/celsius|metric/.test(q)) {
            unit = "C";
            return "Switched to Celsius.";
        }
        if (/fahrenheit|imperial/.test(q)) {
            unit = "F";
            return "Switched to Fahrenheit.";
        }
        if (/rain/.test(q))
            return "No rain in the five-day outlook. Fog on Tuesday morning.";
        if (/warm|hot/.test(q)) {
            const best = w.days.slice().sort((a, b) => b.hi - a.hi)[0];
            day = w.days.indexOf(best);
            return best.d + " at " + conv(best.hi) + "°" + unit + ", " + best.condition.toLowerCase() + ".";
        }
        if (/now|today|current/.test(q))
            return conv(w.now.temp) + "°" + unit + ", feels like " + conv(w.now.feels) + "°. " + w.now.condition + ", wind " + w.now.wind + " mph, humidity " + w.now.humidity + "%.";
        const found = w.days.findIndex(x => q.includes(x.d.toLowerCase()));
        if (found >= 0) {
            day = found;
            const d = w.days[found];
            return d.d + ": " + conv(d.hi) + "°/" + conv(d.lo) + "°, " + d.condition.toLowerCase() + ".";
        }
        return null;
    }

    title: "Weather"
    subtitle: w.place + " · " + w.now.condition
    consoleSpec: ({
            intro: "Weather console. Ask about now, the week, or switch units.",
            suggestions: ["will it rain?", "warmest day", "celsius"],
            handler: t => app.ask(t)
        })
    widget: ({
            temp: conv(w.now.temp),
            unit: unit,
            condition: w.now.condition,
            place: w.place,
            day: selected.d,
            hi: conv(selected.hi),
            lo: conv(selected.lo)
        })

    toolbar: [
        ASegmented {
            options: [
                {
                    value: "F",
                    label: "°F"
                },
                {
                    value: "C",
                    label: "°C"
                }
            ]
            value: app.unit
            onChanged: value => app.unit = value
        }
    ]

    APane {
        anchors.fill: parent

        ACard {
            width: parent.width
            pad: 16

            Row {
                width: parent.width
                spacing: 16

                Icon {
                    anchors.verticalCenter: parent.verticalCenter
                    name: "cloud"
                    size: 40
                    color: Theme.accent
                }
                Column {
                    AText {
                        text: app.conv(app.w.now.temp) + "°" + app.unit
                        size: 30
                        line: 30
                        font.weight: Font.DemiBold
                    }
                    AText {
                        text: app.w.now.condition + " · feels like " + app.conv(app.w.now.feels) + "°"
                        size: 12
                        line: 19.5
                        muted: true
                    }
                }
            }
        }

        AStats {
            least: 94

            AStat {
                width: parent.cell
                label: "Wind"
                value: app.w.now.wind + " mph"
            }
            AStat {
                width: parent.cell
                label: "Humidity"
                value: app.w.now.humidity + "%"
            }
            AStat {
                width: parent.cell
                label: "UV index"
                value: app.w.now.uv
                hint: app.w.now.uv > 5 ? "high" : "moderate"
            }
        }

        ACard {
            width: parent.width
            pad: 12

            Column {
                width: parent.width

                ASection {
                    text: "Next eight hours"
                }
                ASparkline {
                    height: 44
                    values: app.w.hourly.map(h => h.t)
                }
                Item {
                    width: 1
                    height: 4
                }
                Row {
                    id: hours
                    width: parent.width
                    readonly property real cell: 20

                    Repeater {
                        model: app.w.hourly

                        Item {
                            id: hour
                            required property var modelData
                            required property int index
                            width: index === 7 ? hours.cell : (hours.width - hours.cell) / 7
                            height: 34.5

                            Column {
                                width: hours.cell

                                AText {
                                    anchors.horizontalCenter: parent.horizontalCenter
                                    text: app.conv(hour.modelData.t) + "°"
                                    size: 10
                                }
                                AText {
                                    anchors.horizontalCenter: parent.horizontalCenter
                                    text: hour.modelData.h
                                    size: 9
                                    line: 19.5
                                    muted: true
                                }
                            }
                        }
                    }
                }
            }
        }

        ACard {
            width: parent.width

            Column {
                width: parent.width

                Repeater {
                    model: app.w.days

                    ARow {
                        id: row
                        required property var modelData
                        required property int index
                        selected: index === app.day
                        name: modelData.d
                        onClicked: app.day = index

                        Item {
                            width: parent.width
                            height: 18

                            AText {
                                text: row.modelData.d
                                size: 12
                            }
                            AText {
                                x: 44
                                width: parent.width - 120
                                text: row.modelData.condition
                                size: 12
                                muted: true
                            }
                            AText {
                                anchors.right: parent.right
                                text: app.conv(row.modelData.hi) + "° / " + app.conv(row.modelData.lo) + "°"
                                size: 12
                                mono: true
                            }
                        }
                    }
                }
            }
        }

        ACard {
            width: parent.width
            pad: 12

            Column {
                width: parent.width

                ASection {
                    text: app.selected.d
                }
                AText {
                    width: parent.width
                    wraps: true
                    size: 12
                    text: app.selected.condition + ". High " + app.conv(app.selected.hi) + "°" + app.unit + ", low " + app.conv(app.selected.lo) + "°" + app.unit + "."
                }
            }
        }
    }
}
