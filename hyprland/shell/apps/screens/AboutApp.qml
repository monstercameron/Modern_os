pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui

AppFrame {
    // as many as the bar shows
    readonly property int desktops: Math.max(5, Desktop.workspace, ...Desktop.windows.map(w => w.workspace.id).filter(n => n <= 9))

    id: app

    readonly property string appTitle: win.init?.appTitle ?? ""
    readonly property int windows: Desktop.windows.filter(w => w.address !== Desktop.mark).length

    title: appTitle ? "About " + appTitle : "About"
    subtitle: "Modern OS"
    consoleSpec: ({
            intro: "About console. Ask what this is, or for the current state.",
            suggestions: ["what is this?", "system state"],
            handler: t => {
                if (/state|status|running/i.test(t))
                    return app.windows + " windows across " + app.desktops + " workspaces, workspace " + Desktop.workspace + " on screen.";
                if (/what|about/i.test(t))
                    return "Modern OS is a desktop built on Hyprland and Quickshell. The shell is the product — the apps sit on shared services.";
                return null;
            }
        })
    widget: ({
            app: appTitle || null,
            windows: windows,
            workspaces: desktops
        })

    APane {
        anchors.fill: parent
        pad: 20
        gap: 16

        Row {
            spacing: 12

            Rectangle {
                width: 48
                height: 48
                color: Theme.accent
                radius: Theme.radius.window

                Icon {
                    anchors.centerIn: parent
                    name: "info"
                    size: 22
                    color: Theme.accentText
                }
            }
            Column {
                anchors.verticalCenter: parent.verticalCenter

                AText {
                    text: "Modern OS"
                    size: 16
                    font.weight: Font.DemiBold
                }
                AText {
                    text: "A desktop on Hyprland and Quickshell"
                    line: 19.5
                    size: 12
                    muted: true
                }
            }
        }

        AText {
            width: Math.min(408, parent.width)
            wraps: true
            line: 21
            text: "The shell is the product. Windows, workspaces, tiling, theming and input all run on shared services, and the apps are demos that sit on top of them. Everything is local — there is no backend."
        }

        ACard {
            width: Math.min(408, parent.width)

            Column {
                width: parent.width

                AField {
                    label: "Windows"
                    value: app.windows
                }
                AField {
                    divided: true
                    label: "Workspaces"
                    value: app.desktops + ", on " + Desktop.workspace
                }
                AField {
                    divided: true
                    label: "Modifier"
                    value: "Super"
                }
                AField {
                    divided: true
                    label: "Built with"
                    value: "Quickshell · QML · Hyprland"
                }
            }
        }

        Column {
            spacing: 4

            Repeater {
                model: [["Super+`", "opens any app’s console"], ["Super+1..5", "switch workspace"], ["Super+V", "float or tile a window"]]

                Row {
                    id: hint
                    required property var modelData
                    height: 21
                    spacing: 8

                    KeyCap {
                        quiet: true
                        anchors.verticalCenter: parent.verticalCenter
                        text: hint.modelData[0]
                    }
                    AText {
                        anchors.verticalCenter: parent.verticalCenter
                        text: hint.modelData[1]
                        size: 12
                        muted: true
                    }
                }
            }
        }
    }
}
