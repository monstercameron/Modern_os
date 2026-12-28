pragma Singleton

import QtQuick
import Quickshell
import qs.services

// Putting something from the start screen where it should go. An unseen window
// of the shell's own (overlays/PlaceWindow) is dragged in its stead, so the
// tiles move aside as they do for a window in hand (modern.place_*, or the focus
// view's own drag). On release the thing is launched and takes that place.
Singleton {
    id: root

    // "", "aim" while something is being placed, "wait" for its window.
    property string stage: ""
    // The stand-in is dragging, so it can be told where to go.
    property bool started: false
    property bool inView: false
    // { address, zone } as hyprland.lua judges it; zone "" is nowhere.
    property var choice: null

    property var point: null    // the latest the pointer was, not yet sent
    property var asked: null    // a keyboard choice made before the stand-in was there
    property var refuses: []    // snapshot tiles that cannot take it
    property var kept: null     // the focus view as the release left it
    property var wanted: null   // { app, before } while the real window is awaited
    property point last: Qt.point(0, 0)

    // `first` is the keyboard's opening choice, outside the focus view.
    function begin(refused, first) {
        end();
        FocusView.gone = "";
        refuses = refused;
        inView = FocusView.on;
        stage = "aim";
        choice = asked = inView ? null : first ?? null;
        if (inView)
            Desktop.refresh();
        start();
    }

    // The pointer, in the layout's coordinates.
    function move(x, y) {
        point = Qt.point(x, y);
        last = point;
        if (!throttle.running)
            send();
    }

    function send() {
        if (!started || !point || stage !== "aim")
            return;
        const p = point;
        point = null;
        if (inView)
            FocusView.move_(p.x, p.y);
        else
            Desktop.lua("modern.place_move(" + Math.round(p.x) + "," + Math.round(p.y) + ")");
        throttle.restart();
    }

    function choose(address, zone) {
        point = null;
        choice = {
            address: address,
            zone: zone
        };
        if (!started)
            asked = choice;
        else
            Desktop.lua("modern.place_choose('" + address + "','" + zone + "')");
    }

    function judged(zone, address) {
        if (stage === "aim" && !inView)
            choice = {
                address: address,
                zone: zone
            };
    }

    // Let go. False when there was no place for it.
    function release() {
        if (stage !== "aim" || !started) {
            cancel();
            return false;
        }
        send();
        if (inView) {
            if (!FocusView.drag?.aim) {
                cancel();
                return false;
            }
            FocusView.end(last.x, last.y);
            kept = JSON.stringify(FocusView.views[FocusView.desktop] ?? null);
        } else {
            if (!choice?.zone) {
                cancel();
                return false;
            }
            Desktop.lua("modern.place_end()");
        }
        stage = "wait";
        return true;
    }

    // `app` is the tile's desktop id, or "" for a snapshot tile.
    function await(app) {
        wanted = {
            app: app,
            before: Desktop.windows.map(w => w.address)
        };
        borrow.restart();
        giveUp.restart();
    }

    function put(address) {
        if (inView)
            FocusView.replace(Desktop.mark, address, JSON.parse(kept));
        else
            Desktop.lua("modern.place_fill('" + address + "')");
        end(inView);
    }

    function cancel() {
        if (stage !== "aim")
            return;
        if (started) {
            if (inView)
                FocusView.cancel();
            else
                Desktop.lua("modern.place_cancel()");
        }
        end(inView);
    }

    // `park`: the focus view had the stand-in on the desktop; put it away.
    function end(park) {
        throttle.stop();
        borrow.stop();
        giveUp.stop();
        if (park && Desktop.mark) {
            FocusView.gone = Desktop.mark;
            Desktop.lua("modern.place_park('" + Desktop.mark + "')");
        }
        stage = "";
        started = false;
        inView = false;
        choice = null;
        point = null;
        asked = null;
        kept = null;
        wanted = null;
    }

    function start() {
        const mark = Desktop.mark;
        if (stage !== "aim" || started || !mark)
            return;
        if (inView) {
            // First onto the desktop, where the view seats it; then in hand.
            if (!Desktop.windows.some(w => w.address === mark && w.workspace.id === Desktop.workspace)) {
                Desktop.lua("modern.place_seat('" + mark + "')");
                return;
            }
            if (!FocusView.places[mark] || !FocusView.begin(mark, -100000, -100000, true))
                return;
        } else {
            // One command: two sent apart may arrive the other way round.
            Desktop.lua("modern.place_begin('" + mark + "', {" + refuses.map(a => "['" + a + "']=true").join(",") + "})" + (asked ? " modern.place_choose('" + asked.address + "','" + asked.zone + "')" : ""));
        }
        started = true;
        send();
    }

    onStartedChanged: if (started && inView && asked)
        FocusView.aimAt(asked)

    Connections {
        target: Desktop

        function onUpdated() {
            if (!root.started)
                root.start();
            const what = root.wanted;
            if (!what)
                return;
            const open = what.app ? Apps.windowsOf(what.app) : Desktop.windows.filter(w => w.class === "org.quickshell");
            const fresh = open.find(w => !what.before.includes(w.address) && w.address !== Desktop.mark);
            if (fresh)
                root.put(fresh.address);
        }
    }

    Timer {
        id: throttle
        interval: 30
        onTriggered: root.send()
    }

    // A program with one window only brings that one forward: that is the one.
    Timer {
        id: borrow
        interval: 4000
        onTriggered: {
            const open = root.wanted?.app ? Apps.windowsOf(root.wanted.app) : [];
            if (open.length === 1)
                root.put(open[0].address);
        }
    }

    Timer {
        id: giveUp
        interval: 12000
        onTriggered: root.end(root.inView)
    }
}
