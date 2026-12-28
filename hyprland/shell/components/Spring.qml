import QtQuick
import qs.services

// A spring like the prototype's (framer-motion): `value` follows `to` with the
// same stiffness, damping and mass.
FrameAnimation {
    id: root

    property real to: 0
    property real value: 0
    property real stiffness: 400
    property real damping: 30
    property real mass: 1
    property real velocity: 0

    property bool ready: false

    function jump() {
        running = false;
        velocity = 0;
        value = to;
    }

    onToChanged: {
        if (!ready || Theme.ms(100) === 0)
            jump();
        else
            running = true;
    }

    Component.onCompleted: {
        value = to;
        ready = true;
    }

    onTriggered: {
        const speed = Math.max(0.1, Theme.ms(1000) / 1000);
        const span = Math.min(frameTime, 0.064) / speed;
        const steps = Math.max(1, Math.ceil(span / 0.004));
        const h = span / steps;
        let x = value;
        let v = velocity;
        for (let i = 0; i < steps; i++) {
            v += (-stiffness * (x - to) - damping * v) / mass * h;
            x += v * h;
        }
        if (Math.abs(v) < 0.005 && Math.abs(x - to) < 0.001) {
            jump();
            return;
        }
        velocity = v;
        value = x;
    }
}
