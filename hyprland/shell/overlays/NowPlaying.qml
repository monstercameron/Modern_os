import QtQuick
import Quickshell.Services.Mpris
import Quickshell.Services.Pipewire
import qs.services
import qs.components
import qs.apps

// What is playing, in the panel. Nothing playing means nothing to show.
Item {
    id: root

    readonly property var players: [...Mpris.players.values]
    readonly property var player: players.find(p => p.isPlaying) ?? players.find(p => p.trackTitle) ?? null

    // The shell's own Music, Video and Podcasts share one player and are not on
    // D-Bus. Whichever side last started playing stays shown when paused.
    readonly property string channel: Playback.state.last ?? ""
    readonly property bool ownPlaying: channel !== "" && Playback.state[channel].playing
    readonly property bool otherPlaying: player?.isPlaying === true
    property bool otherLast: false
    onOwnPlayingChanged: otherLast = !ownPlaying && otherPlaying
    onOtherPlayingChanged: otherLast = otherPlaying || !ownPlaying
    readonly property bool own: channel !== "" && (ownPlaying !== otherPlaying ? ownPlaying : !otherLast || !player)
    readonly property var item: own ? Playback.itemOf(channel, Playback.state[channel].id) : null

    readonly property string title: own ? item.title : player?.trackTitle ?? ""
    readonly property string artist: own ? item.artist ?? item.show ?? "Video" : player?.trackArtist ?? ""
    readonly property string album: own ? item.album ?? "" : player?.trackAlbum ?? ""
    readonly property bool playing: own ? Playback.state[channel].playing : player?.isPlaying === true
    // A file of your own says how long it is once it has been opened.
    readonly property real length: own ? (item.duration < 86400 ? item.duration : 0) : player?.lengthSupported ? player.length : 0
    readonly property real position: own ? Playback.positionOf(Playback.state, channel, item.id) : player?.position ?? 0

    readonly property var audio: Pipewire.defaultAudioSink?.audio ?? null
    readonly property bool muted: (own && Playback.state[channel].muted) || !!audio?.muted
    readonly property real volume: !audio || muted ? 0 : audio.volume

    function clock(seconds) {
        const s = Math.max(0, Math.floor(seconds));
        return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
    }

    function unmute() {
        if (own)
            Playback.setOption(channel, "muted", false);
        if (audio)
            audio.muted = false;
    }

    visible: title !== ""
    // 16 above, 16 below and the 12 under the controls, then the rule.
    height: visible ? column.height + 45 : 0

    PwObjectTracker {
        objects: [Pipewire.defaultAudioSink]
    }

    // A player does not say when its position moves on.
    Timer {
        interval: 1000
        repeat: true
        running: root.visible && Ui.panelOpen && !root.own && root.playing
        onTriggered: root.player.positionChanged()
    }

    Column {
        id: column
        x: 16
        y: 16
        width: parent.width - 32
        spacing: 12

        Row {
            width: parent.width
            spacing: 12

            Rectangle {
                width: 56
                height: 56
                color: Theme.surfaceAlt
                clip: true

                Label {
                    anchors.centerIn: parent
                    visible: art.status !== Image.Ready
                    text: "🎵"
                    font.pixelSize: 20
                    color: Theme.textMuted
                    elide: Text.ElideNone
                }

                Image {
                    id: art
                    anchors.fill: parent
                    fillMode: Image.PreserveAspectCrop
                    source: root.own ? "" : root.player?.trackArtUrl ?? ""
                }
            }

            Column {
                width: parent.width - 68

                Label {
                    width: parent.width
                    height: 18
                    text: root.title
                    font.weight: Font.Medium
                }

                Label {
                    width: parent.width
                    height: 16
                    text: root.artist
                    font.pixelSize: 11
                    color: Theme.textMuted
                }

                Label {
                    width: parent.width
                    height: 16
                    visible: text !== ""
                    text: root.album
                    font.pixelSize: 11
                    color: Theme.textMuted
                }
            }
        }

        Column {
            width: parent.width
            spacing: 4
            visible: root.length > 0

            Rectangle {
                width: parent.width
                height: 4
                color: Theme.border

                Rectangle {
                    width: parent.width * Math.min(1, root.position / Math.max(1, root.length))
                    height: parent.height
                    color: Theme.accent
                }

                MouseArea {
                    anchors.fill: parent
                    anchors.margins: -5
                    enabled: root.own || (root.player?.canSeek ?? false)
                    cursorShape: Qt.SizeHorCursor
                    onClicked: event => {
                        const at = Math.max(0, Math.min(1, (event.x - 5) / parent.width)) * root.length;
                        if (root.own)
                            Playback.seek(root.channel, at);
                        else
                            root.player.position = at;
                    }
                }
            }

            Item {
                width: parent.width
                height: 15

                Label {
                    text: root.clock(root.position)
                    font.pixelSize: 10
                    color: Theme.textMuted
                    elide: Text.ElideNone
                }

                Label {
                    anchors.right: parent.right
                    text: root.clock(root.length)
                    font.pixelSize: 10
                    color: Theme.textMuted
                    elide: Text.ElideNone
                }
            }
        }

        Item {
            width: parent.width
            height: 36

            Row {
                anchors.verticalCenter: parent.verticalCenter
                spacing: 8

                Press {
                    anchors.verticalCenter: parent.verticalCenter
                    icon: "skip-back"
                    iconSize: 20
                    name: "Previous track"
                    enabled: root.own || (root.player?.canGoPrevious ?? false)
                    onClicked: root.own ? Playback.skip(root.channel, -1) : root.player.previous()
                }

                Press {
                    anchors.verticalCenter: parent.verticalCenter
                    icon: root.playing ? "pause-filled" : "play-filled"
                    iconSize: 20
                    round: true
                    name: root.playing ? "Pause" : "Play"
                    enabled: root.own || (root.player?.canTogglePlaying ?? false)
                    onClicked: root.own ? Playback.toggle(root.channel) : root.player.togglePlaying()
                }

                Press {
                    anchors.verticalCenter: parent.verticalCenter
                    icon: "skip-forward"
                    iconSize: 20
                    name: "Next track"
                    enabled: root.own || (root.player?.canGoNext ?? false)
                    onClicked: root.own ? Playback.skip(root.channel, 1) : root.player.next()
                }
            }

            Row {
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                spacing: 8

                Press {
                    anchors.verticalCenter: parent.verticalCenter
                    icon: root.volume === 0 ? "volume-x" : "volume-2"
                    iconSize: 16
                    name: root.muted ? "Unmute" : "Mute"
                    onClicked: {
                        if (root.muted)
                            root.unmute();
                        else if (root.own)
                            Playback.setOption(root.channel, "muted", true);
                        else if (root.audio)
                            root.audio.muted = true;
                    }
                }

                Rectangle {
                    anchors.verticalCenter: parent.verticalCenter
                    width: 80
                    height: 4
                    color: Theme.border

                    Rectangle {
                        width: parent.width * Math.min(1, root.volume)
                        height: parent.height
                        color: Theme.accent
                    }

                    MouseArea {
                        function pick(x) {
                            if (!root.audio)
                                return;
                            root.unmute();
                            root.audio.volume = Math.max(0, Math.min(1, x / 80));
                        }

                        anchors.fill: parent
                        anchors.topMargin: -6
                        anchors.bottomMargin: -6
                        preventStealing: true
                        cursorShape: Qt.SizeHorCursor
                        onPressed: event => pick(event.x)
                        onPositionChanged: event => pick(event.x)
                    }
                }
            }
        }
    }

    Rectangle {
        anchors.bottom: parent.bottom
        width: parent.width
        height: 1
        color: Theme.border
    }

    component Press: Item {
        id: press
        property string icon
        property int iconSize: 20
        property bool round: false
        property string name

        signal clicked

        width: round ? 36 : iconSize + 12
        height: width
        opacity: enabled ? 1 : 0.35
        activeFocusOnTab: true
        Accessible.role: Accessible.Button
        Accessible.name: name
        Keys.onReturnPressed: {
            fx.tap();
            clicked();
        }
        Keys.onSpacePressed: {
            fx.tap();
            clicked();
        }

        Rectangle {
            anchors.fill: parent
            visible: press.round
            radius: width / 2
            color: area.containsMouse ? Theme.accentHover : Theme.accent
        }

        Icon {
            anchors.centerIn: parent
            name: press.icon
            size: press.iconSize
            color: press.round ? Theme.accentText : area.containsMouse ? Theme.text : Theme.textMuted
        }

        Rectangle {
            anchors.fill: parent
            visible: press.activeFocus
            radius: press.round ? width / 2 : 0
            color: "transparent"
            border.color: press.round ? Theme.accentText : Theme.focusRing
            border.width: 2
        }

        MouseArea {
            id: area
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: press.clicked()
            PressFeedback {
                id: fx
            }
        }
    }
}
