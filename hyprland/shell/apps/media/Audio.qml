import QtQuick
import QtMultimedia

// Plays one file. Loaded by name, so that a machine without Qt's multimedia
// module loses the sound and nothing else.
Item {
    id: root

    property url source
    property bool playing: false
    property bool muted: false
    property real rate: 1
    readonly property real position: player.position / 1000
    readonly property real duration: player.duration / 1000

    signal ended

    function seek(seconds) {
        player.position = seconds * 1000;
    }

    onPlayingChanged: playing ? player.play() : player.pause()
    onSourceChanged: if (playing)
        Qt.callLater(() => player.play())

    MediaPlayer {
        id: player
        source: root.source
        playbackRate: root.rate
        audioOutput: AudioOutput {
            muted: root.muted
        }
        onMediaStatusChanged: if (mediaStatus === MediaPlayer.EndOfMedia)
            root.ended()
    }
}
