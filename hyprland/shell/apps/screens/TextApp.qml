pragma ComponentBehavior: Bound

import QtQuick
import qs.services
import qs.components
import qs.apps
import qs.apps.ui
import "../ui/ADocs.mjs" as Docs

AppFrame {
    id: app

    readonly property string sample: "# Metro OS design\n\nThe shell is the product. Apps are tenants that sit on shared services:\nan event bus, a window kernel, a theme engine and one keymap.\n\n## Open questions\n\n- Should split ratios be draggable?\n- Does monocle mode belong in the layout or the window state?\n"
    // A file opened from elsewhere is its own window; the scratch document is
    // saved.
    readonly property bool scratch: win.init?.body === undefined
    property string opened: win.init?.body ?? ""
    readonly property string doc: scratch ? Example.value("text", sample) : opened
    property string mode: "write"
    readonly property int words: doc.trim() ? doc.trim().split(/\s+/).length : 0
    readonly property int lines: doc.split("\n").length
    readonly property int reading: Math.max(1, Math.round(words / 200))

    function put(next) {
        if (scratch)
            Example.set("text", next);
        else
            opened = next;
    }

    // Wraps the selection; with none, puts a sample word at the caret.
    function wrap(before) {
        const from = editor.edit.selectionStart;
        const to = editor.edit.selectionEnd;
        put(doc.slice(0, from) + before + (doc.slice(from, to) || "text") + before + doc.slice(to));
    }

    function ask(t) {
        const q = t.toLowerCase();
        if (q.includes("count"))
            return words + " words, " + doc.length + " characters, " + lines + " lines, about " + reading + " minute" + (reading === 1 ? "" : "s") + " to read.";
        if (q.startsWith("append ")) {
            put(doc + "\n" + t.slice(7));
            return "Appended.";
        }
        if (q.includes("heading")) {
            const hs = doc.split("\n").filter(l => l.startsWith("#"));
            return hs.length ? hs.join("\n") : "No headings.";
        }
        return null;
    }

    title: "Text"
    subtitle: words + " words · " + lines + " lines · ~" + reading + " min read"
    consoleSpec: ({
            intro: "Text console. Count words, list headings, or append a line.",
            suggestions: ["word count", "headings", "append - draggable ratios"],
            handler: t => app.ask(t)
        })
    widget: Object.assign({
        words: words
    }, Docs.forFace(doc))

    toolbar: [
        Row {
            spacing: 4

            AButton {
                compact: true
                text: "B"
                tip: "Bold"
                onClicked: app.wrap("**")
            }
            AButton {
                compact: true
                name: "Italic"
                tip: "Italic"
                onClicked: app.wrap("_")

                AText {
                    text: "i"
                    size: 12
                    font.italic: true
                }
            }
            AButton {
                compact: true
                text: "•"
                tip: "Bullet"
                onClicked: app.put(app.doc + "\n- ")
            }
        },
        ASegmented {
            options: [
                {
                    value: "write",
                    label: "Write"
                },
                {
                    value: "preview",
                    label: "Preview"
                }
            ]
            value: app.mode
            onChanged: value => app.mode = value
        }
    ]

    ATextArea {
        id: editor
        visible: app.mode === "write"
        anchors.fill: parent
        mono: true
        pad: 16
        line: 21
        text: app.doc
        onEdited: text => {
            if (text !== app.doc)
                app.put(text);
        }
    }

    APane {
        visible: app.mode === "preview"
        anchors.fill: parent
        pad: 16

        AMarkdown {
            width: Math.min(672 - 32, parent.width)
            source: app.doc
        }
    }
}
