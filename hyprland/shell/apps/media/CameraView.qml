import QtQuick
import QtMultimedia

// The machine's camera, in the viewfinder.
Item {
    id: root

    signal saved(string path)

    function capture(folder) {
        shot.captureToFile(folder + "/IMG_" + Qt.formatDateTime(new Date(), "yyyyMMdd_hhmmss_zzz") + ".jpg");
    }

    CaptureSession {
        camera: Camera {
            active: true
        }
        imageCapture: ImageCapture {
            id: shot
            onImageSaved: (id, path) => root.saved(path)
        }
        videoOutput: screen
    }

    VideoOutput {
        id: screen
        anchors.fill: parent
        fillMode: VideoOutput.PreserveAspectCrop
    }
}
