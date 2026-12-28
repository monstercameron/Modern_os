import QtQuick
import qs.services
import "lucide.js" as Lucide

// A line icon from lucide.js, drawn in any colour.
Image {
    id: root

    property string name
    property color color: Theme.text
    property int size: 16
    property real strokeWidth: 2

    function hex(value) {
        return Math.round(value * 255).toString(16).padStart(2, "0");
    }

    width: size
    height: size
    sourceSize: Qt.size(size * Screen.devicePixelRatio, size * Screen.devicePixelRatio)
    source: {
        // "star-filled" is the star, filled.
        const filled = name.endsWith("-filled");
        const paths = Lucide.icons[filled ? name.slice(0, -7) : name];
        if (!paths)
            return "";
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="${filled ? "#" + hex(color.r) + hex(color.g) + hex(color.b) : "none"}" `
            + `stroke="#${hex(color.r)}${hex(color.g)}${hex(color.b)}" stroke-opacity="${color.a}" `
            + `stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
        return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
    }
}
