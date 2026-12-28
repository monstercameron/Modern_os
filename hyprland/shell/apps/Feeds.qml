pragma Singleton

import QtQuick
import Quickshell
import qs.services
import qs.apps

// The prototype's live tile feeds (features/tiles/feeds.js): one clock for all
// of them, and never more than two tiles moving on a tick. What the machine can
// answer for itself is real; the rest is the prototype's sample.
Singleton {
    id: root

    // appId -> { data, revision, effect }
    property var state: ({})
    property var due: ({})
    property int revision: 0
    signal notified(string appId, var note)

    readonly property var senders: ["Sarah Chen", "Marcus Webb", "Priya Raman", "Tom Alvarez", "Dana Okoye"]
    readonly property var subjects: ["Re: Project update", "Invoice #4471", "Design review notes", "Lunch tomorrow?", "Deploy went out", "Q3 numbers"]
    readonly property var chats: ["Let us sync at 3", "Pushed the fix", "Are you seeing this?", "Ready when you are", "Nice work on that", "Call in 5"]
    readonly property var headlines: ["Markets close higher for a third day", "New telescope image released", "City transit adds two night routes", "Open source project hits 1.0", "Storm expected to clear by Friday"]
    readonly property var conditions: ["Clear", "Partly cloudy", "Light rain", "Overcast", "Breezy"]

    function rand(min, max) {
        return min + Math.random() * (max - min);
    }
    function pick(list) {
        return list[Math.floor(Math.random() * list.length)];
    }
    function whole(min, max) {
        return Math.round(rand(min, max));
    }

    readonly property var feeds: ({
            email: {
                every: [14000, 26000],
                effect: "flip",
                build: () => ({
                        headline: pick(senders),
                        sub: pick(subjects),
                        notify: true
                    })
            },
            messages: {
                every: [12000, 22000],
                effect: "slide",
                build: () => ({
                        headline: pick(senders).split(" ")[0],
                        sub: pick(chats),
                        notify: true
                    })
            },
            chat: {
                every: [15000, 30000],
                effect: "slide",
                build: () => ({
                        headline: pick(senders).split(" ")[0],
                        sub: pick(chats),
                        status: "live"
                    })
            },
            weather: {
                every: [16000, 28000],
                effect: "roll",
                build: prev => ({
                        value: Math.min(96, Math.max(48, (prev?.value ?? 72) + whole(-3, 3))),
                        unit: "°",
                        headline: pick(conditions),
                        sub: "San Francisco"
                    })
            },
            activity: {
                every: [4000, 7000],
                effect: "roll",
                build: () => ({
                        value: Math.round(Stats.cpu * 100),
                        unit: "%",
                        headline: "CPU",
                        sub: Stats.memoryUsed.toFixed(1) + " GB in use",
                        progress: Stats.cpu,
                        status: Stats.cpu > 0.85 ? "alert" : "live"
                    })
            },
            contacts: {
                every: [5000, 9000],
                effect: "mosaic",
                build: () => ({
                        headline: pick(senders)
                    })
            },
            news: {
                every: [10000, 19000],
                effect: "flip",
                build: () => ({
                        headline: pick(headlines),
                        sub: "Top stories",
                        status: "live"
                    })
            },
            photos: {
                every: [11000, 20000],
                effect: "flip",
                build: prev => ({
                        value: Media.pictures.length || (prev?.value ?? 1234) + whole(1, 4),
                        headline: "New photos",
                        sub: "Camera roll"
                    })
            },
            calendar: {
                every: [18000, 30000],
                effect: "slide",
                build: () => ({
                        headline: pick(["Standup", "Design review", "1:1 with Dana", "Retro"]),
                        sub: "in " + whole(5, 55) + " min",
                        status: "live"
                    })
            },
            tasks: {
                every: [17000, 32000],
                effect: "roll",
                build: prev => {
                    const next = Math.max(0, (prev?.value ?? 7) + (Math.random() < 0.5 ? -1 : 1));
                    return {
                        value: next,
                        unit: "",
                        headline: "Pending",
                        sub: next + " open"
                    };
                }
            },
            database: {
                every: [8000, 15000],
                effect: "roll",
                build: () => ({
                        value: whole(120, 900),
                        unit: "/s",
                        headline: "Queries",
                        sub: "primary",
                        status: "live"
                    })
            },
            voice: {
                every: [22000, 40000],
                effect: "attention",
                build: () => ({
                        headline: "Voicemail",
                        sub: pick(senders),
                        status: "alert"
                    })
            },
            disk: {
                every: [13000, 24000],
                effect: "progress",
                build: () => ({
                        headline: "System",
                        sub: Stats.diskFree.toFixed(0) + " GB free",
                        progress: Stats.disk,
                        value: Math.round(Stats.disk * 100),
                        unit: "%",
                        status: Stats.disk > 0.9 ? "alert" : "ok"
                    })
            },
            podcast: {
                every: [21000, 38000],
                effect: "slide",
                build: () => ({
                        headline: pick(["The Long Now", "Field Notes", "Signal & Noise", "Deep Work"]),
                        sub: "Episode " + whole(12, 240),
                        status: "live"
                    })
            },
            videocall: {
                every: [19000, 33000],
                effect: "attention",
                build: () => ({
                        headline: "Incoming call",
                        sub: pick(senders),
                        status: "alert"
                    })
            },
            code: {
                every: [10000, 20000],
                effect: "flip",
                build: () => {
                    const ok = Math.random() > 0.25;
                    return {
                        headline: ok ? "Build passed" : "Build failed",
                        sub: "main · " + whole(1, 40) + "s ago",
                        status: ok ? "ok" : "alert"
                    };
                }
            },
            recorder: {
                every: [24000, 44000],
                effect: "roll",
                build: prev => ({
                        value: (prev?.value ?? 3) + 1,
                        unit: "",
                        headline: "Clips",
                        sub: "voice memos"
                    })
            },
            taskmgr: {
                every: [6000, 11000],
                effect: "roll",
                build: () => ({
                        value: Desktop.windows.length,
                        unit: "",
                        headline: "Windows",
                        sub: "open",
                        status: "live"
                    })
            }
        })

    function run(id, now) {
        const feed = feeds[id];
        const data = feed.build(state[id]?.data);
        revision += 1;
        const next = Object.assign({}, state);
        next[id] = {
            data: data,
            revision: revision,
            effect: feed.effect
        };
        state = next;
        if (data.notify)
            notified(id, data);
        due[id] = now + rand(feed.every[0], feed.every[1]);
    }

    Component.onCompleted: {
        const now = Date.now();
        for (const id in feeds)
            due[id] = now + rand(feeds[id].every[0] * 0.25, feeds[id].every[1]);
        // The machine's own numbers are there from the start.
        for (const id of ["activity", "disk", "taskmgr"])
            run(id, now);
    }

    // The disk is asked of a program, which has not answered yet at that point.
    Connections {
        target: Stats

        function onDiskChanged() {
            root.run("disk", Date.now());
        }
    }

    Timer {
        interval: 1100
        repeat: true
        running: true
        onTriggered: {
            const now = Date.now();
            const ready = Object.keys(root.feeds).filter(id => root.due[id] <= now).sort((a, b) => root.due[a] - root.due[b]).slice(0, 2);
            for (const id of ready)
                root.run(id, now);
        }
    }
}
