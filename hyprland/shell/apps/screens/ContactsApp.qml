pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui
import "../data/demoData.mjs" as Demo

AppFrame {
    id: app

    readonly property var contacts: Example.value("contacts", Demo.CONTACTS)
    property string selected: Demo.CONTACTS[0].id
    property var call: null // simulated: { id, seconds, ended }
    readonly property bool ringing: !!call && !call.ended
    property string query
    property string tab: "all"
    readonly property var list: contacts.filter(c => (tab !== "starred" || c.starred) && (c.name + c.role).toLowerCase().includes(query.toLowerCase()))
    readonly property var person: contacts.find(c => c.id === selected) ?? list[0] ?? null

    function startCall(id) {
        call = {
            id: id,
            seconds: 0,
            ended: false
        };
    }

    function endCall() {
        if (call)
            call = Object.assign({}, call, {
                ended: true
            });
    }

    function toggleStar(id) {
        Example.set("contacts", contacts.map(c => c.id === id ? Object.assign({}, c, {
                    starred: !c.starred
                }) : c));
    }

    function ask(t) {
        const q = t.toLowerCase();
        const first = c => c.name.split(" ")[0].toLowerCase();
        if (/^star /i.test(q)) {
            const hit = contacts.find(c => q.includes(first(c)));
            if (hit) {
                const was = hit.starred;
                toggleStar(hit.id);
                return (was ? "Unstarred " : "Starred ") + hit.name + ".";
            }
        }
        const byRole = contacts.filter(c => q.includes(c.role.toLowerCase()));
        if (byRole.length)
            return byRole.map(c => c.name + " — " + c.role + ", " + c.email).join("\n");
        const byName = contacts.find(c => q.includes(first(c)));
        if (byName) {
            selected = byName.id;
            return byName.name + "\n" + byName.role + "\n" + byName.email + "\n" + byName.phone;
        }
        return null;
    }

    Timer {
        interval: 1000
        repeat: true
        running: app.ringing
        onTriggered: app.call = Object.assign({}, app.call, {
            seconds: app.call.seconds + 1
        })
    }

    title: "Contacts"
    subtitle: contacts.length + " people · " + contacts.filter(c => c.starred).length + " starred"
    onIntent: data => {
        const hit = Demo.PEOPLE.find(p => p.name === data.contact);
        if (!hit)
            return;
        selected = hit.id;
        if (data.action === "call")
            startCall(hit.id);
    }
    consoleSpec: ({
            intro: "Contacts console. Find someone by name or role.",
            suggestions: ["who works on data?", "sarah's email", "star mike"],
            handler: t => app.ask(t)
        })
    widget: {
        const called = call ? contacts.find(c => c.id === call.id) : null;
        const c = called ?? person;
        return c ? {
            name: c.name,
            role: c.role,
            email: c.email,
            initials: c.initials,
            color: c.color,
            call: called ? {
                seconds: call.seconds,
                ended: call.ended
            } : null
        } : {
            name: null
        };
    }
    widgetActions: ({
            end: () => app.endCall()
        })

    toolbar: [
        AInput {
            width: 112
            height: 28
            placeholder: "Search"
            text: app.query
            onEdited: text => app.query = text
        }
    ]

    sidebar: Component {
        ASidebar {
            Item {
                width: parent.width
                height: 36

                ASegmented {
                    x: 12
                    options: [
                        {
                            value: "all",
                            label: "All"
                        },
                        {
                            value: "starred",
                            label: "Starred"
                        }
                    ]
                    value: app.tab
                    onChanged: value => app.tab = value
                }
            }

            Repeater {
                model: app.list

                ARow {
                    id: row
                    required property var modelData
                    selected: modelData.id === app.selected
                    name: modelData.name + (modelData.starred ? ", starred" : "")
                    onClicked: app.selected = modelData.id

                    Item {
                        width: parent.width
                        height: 24

                        Avatar {
                            person: row.modelData
                        }
                        AText {
                            x: 32
                            anchors.verticalCenter: parent.verticalCenter
                            width: parent.width - 32 - (row.modelData.starred ? 18 : 0)
                            text: row.modelData.name
                            size: 12
                        }
                        Icon {
                            visible: row.modelData.starred
                            anchors.right: parent.right
                            anchors.verticalCenter: parent.verticalCenter
                            name: "star-filled"
                            size: 10
                            color: Theme.accent
                        }
                    }
                }
            }
        }
    }

    AEmpty {
        anchors.fill: parent
        visible: !app.person
        title: "No matches"
        hint: "Try a different search."
    }

    APane {
        anchors.fill: parent
        visible: !!app.person
        pad: 16
        gap: 16

        Item {
            width: parent.width
            height: 48

            Avatar {
                person: app.person
                size: 48
            }
            AText {
                x: 60
                y: 2
                width: parent.width - 60 - star.width - 12
                text: app.person?.name ?? ""
                size: 16
                font.weight: Font.DemiBold
            }
            AText {
                x: 60
                y: 26
                text: app.person?.role ?? ""
                muted: true
            }
            AButton {
                id: star
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                icon: app.person?.starred ? "star-filled" : "star"
                text: app.person?.starred ? "Starred" : "Star"
                onClicked: app.toggleStar(app.person.id)
            }
        }

        Flow {
            width: parent.width
            spacing: 8

            AButton {
                icon: "phone"
                text: "Call"
                enabled: !(app.ringing && app.call.id === app.person?.id)
                onClicked: app.startCall(app.person.id)
            }
            AButton {
                icon: "video"
                text: "Video"
                onClicked: AppStore.run("videocall", {
                    action: "join"
                })
            }
            AButton {
                icon: "mail"
                text: "Mail"
                onClicked: AppStore.run("email", {
                    action: "compose",
                    to: app.person.id
                })
            }
        }

        ACard {
            visible: !!app.call && app.call.id === app.person?.id
            width: parent.width
            pad: 12
            accent: app.ringing

            Item {
                width: parent.width
                height: Math.max(36, about.height)

                Column {
                    id: about
                    width: parent.width - end.width - 8

                    AText {
                        width: parent.width
                        wraps: true
                        size: 12
                        font.weight: Font.Medium
                        text: !app.call ? "" : (app.call.ended ? "Call ended" : "Calling " + app.person?.name.split(" ")[0]) + " · " + Playback.clockTime(app.call.seconds)
                    }
                    AText {
                        width: parent.width
                        wraps: true
                        size: 11
                        muted: true
                        text: "Simulated call: no number is dialled and no audio is used."
                    }
                }
                AButton {
                    id: end
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    variant: app.call?.ended ? "default" : "danger"
                    text: app.call?.ended ? "Dismiss" : "End call"
                    onClicked: {
                        if (app.call.ended)
                            app.call = null;
                        else
                            app.endCall();
                    }
                }
            }
        }

        ACard {
            width: parent.width

            Column {
                width: parent.width

                Repeater {
                    model: [["Email", "email"], ["Phone", "phone"], ["Team", "role"]]

                    AField {
                        required property var modelData
                        required property int index
                        label: modelData[0]
                        value: app.person?.[modelData[1]] ?? ""
                        divided: index > 0
                    }
                }
            }
        }
    }
}
