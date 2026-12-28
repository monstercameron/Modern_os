import QtQuick
import QtQuick.Templates as T
import qs.services

// Where a window's own buttons come in its Tab order: first in the window, so
// after its last control. The frame plugin takes the keyboard from here, walks
// the console's strip and the buttons, and hands Tab back. A Control, which
// knows whether Tab or Shift+Tab brought the focus.
T.Control {
    id: stop

    activeFocusOnTab: true
    onActiveFocusChanged: if (activeFocus)
        Qt.callLater(hand)

    function hand() {
        if (activeFocus && (focusReason === Qt.TabFocusReason || focusReason === Qt.BacktabFocusReason))
            Desktop.lua("modern.chrome_keys(true, " + (focusReason === Qt.BacktabFocusReason) + ", true)");
    }
}
