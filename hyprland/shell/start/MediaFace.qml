import QtQuick
import Quickshell.Services.Mpris
import qs.services
import qs.components

// What is playing, with its controls under the pointer.
Item {
    id: root

    required property var tile
    required property var live
    property bool hovered: false
    property bool focused: false

    readonly property var player: {
        const players = [...Mpris.players.values];
        return players.find(p => p.isPlaying) ?? players[0] ?? null;
    }
    readonly property bool showControls: live.tier === 3 || (live.tier === 2 && (hovered || focused))
    readonly property bool overControl: previous.hovered || play.hovered || next.hovered

    Item {
        width: parent.width
        height: 40

        Rectangle {
            id: art
            visible: root.live.localWidth >= 200
            width: visible ? 40 : 0
            height: 40
            color: Theme.alpha(Theme.tileText, 0.3)

            Text {
                anchors.centerIn: parent
                visible: picture.status !== Image.Ready
                text: "🎵"
                color: Theme.alpha(Theme.tileText, 0.8)
                font.pixelSize: 10
            }

            Image {
                id: picture
                anchors.fill: parent
                source: root.player?.trackArtUrl ?? ""
                sourceSize: Qt.size(80, 80)
                fillMode: Image.PreserveAspectCrop
                asynchronous: true
            }
        }

        Column {
            x: art.visible ? art.width + 12 : 0
            width: parent.width - x

            Label {
                width: parent.width
                height: 24
                text: root.player?.trackTitle || root.player?.identity || "Nothing playing"
                color: Theme.tileText
                font.pixelSize: 16
                font.weight: Font.DemiBold
                verticalAlignment: Text.AlignVCenter
            }

            Label {
                width: parent.width
                text: (root.player?.trackArtist || root.player?.identity || root.tile.name)
                    + (root.player?.isPlaying ? " · Playing" : "")
                color: Theme.alpha(Theme.tileText, 0.7)
                font.pixelSize: 11
            }
        }
    }

    // Come up from below, gone at once.
    Row {
        id: controls

        visible: root.showControls
        anchors.bottom: parent.bottom
        width: parent.width
        spacing: 4
        transform: Translate {
            id: rise
        }
        onVisibleChanged: if (visible) enter.restart()

        ParallelAnimation {
            id: enter

            NumberAnimation {
                target: controls
                property: "opacity"
                from: 0
                to: 1
                duration: Theme.ms(160)
            }
            NumberAnimation {
                target: rise
                property: "y"
                from: 6
                to: 0
                duration: Theme.ms(160)
                easing.type: Easing.OutQuad
            }
        }

        TileControl {
            id: previous
            visible: root.live.maxControls > 2
            icon: "skip-back"
            enabled: !!root.player?.canGoPrevious
            onUsed: root.player.previous()
        }

        TileControl {
            id: play
            width: parent.width - (previous.visible ? previous.width + controls.spacing : 0)
                - (next.visible ? next.width + controls.spacing : 0)
            icon: root.player?.isPlaying ? "pause" : "play"
            text: root.live.shape === "wide" && root.live.localWidth >= 260 ? (root.player?.isPlaying ? "Pause" : "Play") : ""
            enabled: !!root.player?.canTogglePlaying
            onUsed: root.player.togglePlaying()
        }

        TileControl {
            id: next
            visible: root.live.maxControls > 1
            icon: "skip-forward"
            enabled: !!root.player?.canGoNext
            onUsed: root.player.next()
        }
    }
}
