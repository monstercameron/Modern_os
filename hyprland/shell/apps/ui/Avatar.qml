import QtQuick
import qs.services

// A person's initials on their colour.
Rectangle {
    id: root

    property var person
    property int size: 24
    property bool round: false
    // The demo's readableText: the better of white and its dark ink, or black
    // where neither reaches 4.5:1.
    readonly property color ink: {
        if (!person || !person.color)
            return Theme.accentText;
        const lin = v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        const lum = value => {
            const c = Qt.color(value);
            return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b) + 0.05;
        };
        const back = lum(person.color);
        const ratio = value => Math.max(back, lum(value)) / Math.min(back, lum(value));
        const best = ratio("#ffffff") >= ratio("#0b1220") ? "#ffffff" : "#0b1220";
        return ratio(best) >= 4.5 ? best : "#000000";
    }

    implicitWidth: size
    implicitHeight: size
    color: person && person.color ? person.color : Theme.accent
    radius: round ? size / 2 : Theme.radius.control

    AText {
        anchors.centerIn: parent
        text: root.person?.initials ?? ""
        size: root.size * 0.38
        color: root.ink
        font.weight: Font.DemiBold
    }
}
