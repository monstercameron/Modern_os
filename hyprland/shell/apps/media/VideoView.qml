import QtQuick
import QtMultimedia

// A real video in the player's black frame.
Item {
    id: root

    property url source
    property bool playing: false
    readonly property real position: player.position / 1000
    readonly property real duration: player.duration / 1000

    signal ended

    function seek(seconds) {
        player.position = seconds * 1000;
    }

    onPlayingChanged: playing ? player.play() : player.pause()
    onSourceChanged: playing ? Qt.callLater(() => player.play()) : player.pause()

    MediaPlayer {
        id: player
        source: root.source
        videoOutput: screen
        audioOutput: AudioOutput {}
        onMediaStatusChanged: if (mediaStatus === MediaPlayer.EndOfMedia)
            root.ended()
        onSourceChanged: pause()
    }

    VideoOutput {
        id: screen
        anchors.fill: parent
    }
}
