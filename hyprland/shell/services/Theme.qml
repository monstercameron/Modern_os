pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io
import "themes.js" as Themes

// The shell's one source of looks: the prototype's presets and derived colours
// (themes.js), the user's choice among them, and theme.json for what no preset
// changes (tile colours, fonts, sizes, motion).
Singleton {
    id: root

    FileView {
        id: file
        path: Quickshell.shellDir + "/theme.json"
        blockLoading: true
    }

    FileView {
        id: saved
        path: Quickshell.statePath("theme.json")
        blockLoading: true
        printErrors: false
    }

    readonly property var tokens: JSON.parse(file.text())

    // The preset and what the user changed of it (see themes.js), and motion.
    property var choice: load()
    readonly property var look: Themes.derive(choice)

    readonly property var presets: Themes.presets
    readonly property var order: Themes.order
    readonly property var accents: Themes.accents
    readonly property var corners: Themes.corners

    readonly property string preset: look.preset
    readonly property string mode: look.mode
    readonly property color accent: look.accent
    readonly property color accentText: look.accentText
    readonly property color accentHover: look.accentHover
    readonly property color accentInk: look.accentInk
    readonly property color background: look.background
    readonly property color surface: look.surface
    readonly property color surfaceAlt: look.surfaceAlt
    readonly property color elevated: look.elevated
    readonly property color chrome: look.chrome
    readonly property color chromeBorder: look.chromeBorder
    readonly property color text: look.text
    readonly property color textMuted: look.textMuted
    readonly property color border: look.border
    readonly property color danger: look.danger
    readonly property color dangerText: look.dangerText
    readonly property color dangerInk: look.dangerInk
    readonly property color success: look.success
    readonly property color successInk: look.successInk
    readonly property color focusRing: look.focusRing
    readonly property color tileText: tokens.colors.tileText
    readonly property color shadow: tokens.colors.shadow

    readonly property color accentSoft: alpha(accent, 0.18)
    readonly property color controlBg: alpha(text, 0.07)
    readonly property color controlHover: alpha(text, 0.13)
    readonly property color controlActive: alpha(text, 0.21)
    readonly property color controlBorder: alpha(text, 0.18)
    readonly property color overlay: alpha(shadow, look.overlayAlpha)

    readonly property string font: tokens.fonts.ui
    readonly property string mono: tokens.fonts.mono
    readonly property var space: tokens.space
    // --theme-radius for windows and cards, --theme-radius-sm for controls.
    readonly property var radius: ({
            window: look.radius,
            panel: look.radius,
            control: look.radiusSm
        })
    readonly property var size: tokens.size
    // theme.json's durations and curves, under the user's level, speed and effects.
    readonly property var motion: Object.assign({}, tokens.motion, {
        chosen: choice.motion.level,
        level: systemCalm && choice.motion.level === "full" ? "reduced" : choice.motion.level,
        speed: choice.motion.speed,
        effects: choice.motion.effects
    })
    readonly property var motionLevels: ["full", "reduced", "none"]
    readonly property var motionEffects: ({
            windowTransitions: "Window movement and resize",
            launcher: "Start screen open and close",
            tileHover: "Tile tilt and gloss on hover",
            tileContent: "Live tile content changes",
            badges: "Badge pulses"
        })
    readonly property var shadowLevels: ["none", "soft", "medium", "strong"]
    // The desktop's own "no animations" setting is a floor under Full.
    property bool systemCalm: false

    Process {
        running: true
        command: ["sh", "-c", "gsettings get org.gnome.desktop.interface enable-animations 2>/dev/null"]
        stdout: StdioCollector {
            onStreamFinished: root.systemCalm = text.trim() === "false"
        }
    }
    readonly property int borderWidth: look.borderWidth
    readonly property int tileGap: look.tileGap
    readonly property int windowGap: look.windowGap
    readonly property string shadowLevel: look.shadow

    function defaults() {
        return {
            preset: "dark",
            accent: null,
            radius: null,
            borderWidth: null,
            tileGap: null,
            windowGap: null,
            shadow: null,
            colors: {},
            edited: false,
            motion: {
                level: "full",
                speed: 1,
                effects: {
                    windowTransitions: true,
                    launcher: true,
                    tileHover: true,
                    tileContent: true,
                    badges: true
                }
            }
        };
    }

    // What a saved file or an imported one says, over the defaults.
    function sane(kept) {
        const out = defaults();
        const motion = Object.assign({}, out.motion, kept?.motion ?? {});
        motion.effects = Object.assign({}, out.motion.effects, kept?.motion?.effects ?? {});
        motion.level = ["full", "reduced", "none"].includes(motion.level) ? motion.level : "full";
        motion.speed = Math.min(3, Math.max(0.25, Number(motion.speed) || 1));
        for (const key in out) {
            if (kept && kept[key] !== undefined)
                out[key] = kept[key];
        }
        out.motion = motion;
        return out;
    }

    function load() {
        let kept = {};
        try {
            kept = JSON.parse(saved.text());
        } catch (error) {}
        return sane(kept);
    }

    function keep(patch) {
        choice = Object.assign({}, choice, patch);
        saved.setText(JSON.stringify(choice));
    }

    // A change to the look itself marks the theme as edited.
    function edit(patch) {
        keep(Object.assign({
            edited: true
        }, patch));
    }

    // Changing the preset keeps a chosen accent and the motion settings, as the
    // prototype does.
    function setPreset(key) {
        keep(Object.assign(defaults(), {
            preset: key,
            accent: choice.accent,
            motion: choice.motion
        }));
    }

    function setAccent(value) {
        const colors = Object.assign({}, choice.colors);
        if (value === null) {
            delete colors.accent;
            delete colors.accentText;
        }
        keep({
            accent: value,
            colors: colors
        });
    }

    function setColor(token, value) {
        if (token === "accent") {
            setAccent(value);
            return;
        }
        const colors = Object.assign({}, choice.colors);
        const patch = {
            colors: colors
        };
        // A hand-picked label colour has to outrank the computed one.
        if (token === "accentText") {
            colors.accent = String(look.accent);
            patch.accent = null;
        }
        colors[token] = value;
        edit(patch);
    }

    function setRadius(value) {
        edit({
            radius: value
        });
    }

    // borderWidth, tileGap, windowGap or shadow.
    function setShape(name, value) {
        edit({
            [name]: value
        });
    }

    function setMotion(patch) {
        edit({
            motion: Object.assign({}, choice.motion, patch)
        });
    }

    function setEffect(name, on) {
        setMotion({
            effects: Object.assign({}, choice.motion.effects, {
                [name]: on
            })
        });
    }

    function toggleLightDark() {
        setPreset(mode === "light" ? "dark" : "light");
    }

    function resetTheme() {
        keep(defaults());
    }

    // Is this effect allowed now? "reduced" drops the decorative ones.
    function allows(effect) {
        if (motion.level === "none" || motion.effects[effect] === false)
            return false;
        return !(motion.level === "reduced" && (effect === "tileHover" || effect === "tileContent"));
    }

    function tileColor(name) {
        return tokens.tiles[name] || tokens.tiles.slate;
    }

    function alpha(color, amount) {
        return Qt.rgba(color.r, color.g, color.b, amount);
    }

    // CSS's filter: brightness(), which scales each channel. Qt.lighter scales
    // HSV instead, and pales a colour that is already at full value.
    function brighter(color, factor) {
        return Qt.rgba(Math.min(1, color.r * factor), Math.min(1, color.g * factor), Math.min(1, color.b * factor), color.a);
    }

    // A duration in milliseconds at the chosen speed; none at all at "none".
    function ms(value) {
        return motion.level === "none" ? 0 : Math.round(value * motion.speed);
    }
}
