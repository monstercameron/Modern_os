pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io

// What the user has of their own for the media apps. An empty list means the
// prototype's sample content is shown instead.
Singleton {
    id: root

    property var music: []
    property var videos: []
    property var pictures: []
    property var documents: []
    property var cameras: []
    readonly property string home: Quickshell.env("HOME")

    function scan() {
        if (!finder.running)
            finder.running = true;
    }

    function name(path) {
        return path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "");
    }

    function folder(path) {
        const up = path.slice(0, path.lastIndexOf("/"));
        return up.slice(up.lastIndexOf("/") + 1);
    }

    function url(path) {
        return "file://" + path.split("/").map(encodeURIComponent).join("/");
    }

    Process {
        id: finder
        command: ["sh", "-c", "for d in Music Videos Pictures Documents; do [ -d \"$HOME/$d\" ] && timeout 5 find \"$HOME/$d\" -maxdepth 4 -type f -not -path '*/.*' 2>/dev/null | sort | head -n 500; done; ls /dev/video* 2>/dev/null"]

        stdout: StdioCollector {
            onStreamFinished: {
                const lines = this.text.split("\n").filter(Boolean);
                const under = (dir, kinds) => lines.filter(l => l.startsWith(root.home + "/" + dir + "/") && kinds.test(l));
                root.music = under("Music", /\.(mp3|flac|ogg|opus|m4a|wav|aac)$/i);
                root.videos = under("Videos", /\.(mp4|mkv|webm|mov|avi)$/i);
                root.pictures = under("Pictures", /\.(jpe?g|png|webp|gif|bmp)$/i);
                root.documents = under("Documents", /\.pdf$/i);
                root.cameras = lines.filter(l => l.startsWith("/dev/video"));
            }
        }
    }

    Component.onCompleted: scan()
}
