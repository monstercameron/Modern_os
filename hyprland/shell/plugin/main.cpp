// Plugin entry: hands the frame to every window, takes the presses that land on
// it, and tells the shell about drags and menus.
//
// Lua:      hl.plugin.modern.style{...}, .merged(regex), .look(class, svg, argb),
//           .bar_height(address), .snapshot(address), .stack_step(by),
//           .ghost(address, on), .tell(text),
//           .split_on(address)
// Events:   "modern>>menu,ADDR,X,Y", "modern>>drag,begin|move|end|cancel,ADDR,X,Y"
//           and "modern>>super,down|up" for the modifier held on its own
#include "modern.hpp"

#include <hyprland/src/Compositor.hpp>
#include <hyprland/src/desktop/state/FocusState.hpp>
#include <hyprland/src/desktop/state/LayerState.hpp>
#include <hyprland/src/desktop/state/ViewHitTester.hpp>
#include <hyprland/src/desktop/state/WindowState.hpp>
#include <hyprland/src/desktop/view/Group.hpp>
#include <hyprland/src/desktop/view/LayerSurface.hpp>
#include <hyprland/src/desktop/view/window/WindowGroupMembership.hpp>
#include <hyprland/src/desktop/view/window/WindowMetadata.hpp>
#include <hyprland/src/desktop/view/window/WindowPresentation.hpp>
#include <hyprland/src/event/EventBus.hpp>
#include <hyprland/src/ipc/s2/S2.hpp>
#include <hyprland/src/layout/LayoutManager.hpp>
#include <hyprland/src/managers/SeatManager.hpp>
#include <hyprland/src/managers/eventLoop/EventLoopManager.hpp>
#include <hyprland/src/managers/input/InputManager.hpp>
#include <hyprland/src/pointer/cursor/CursorShapeOverrideController.hpp>
#include <hyprland/src/protocols/LayerShell.hpp>
#include <hyprland/src/render/Renderer.hpp>
#include <hyprland/src/render/decorations/DecorationPositioner.hpp>
#include <hyprland/src/state/MonitorState.hpp>

#include <linux/input-event-codes.h>

extern "C" {
#include <lua.h>
#include <lauxlib.h>
}

using namespace std::chrono;

namespace Later {
    static std::set<uint64_t> waiting;

    void run(std::function<void()> fn) {
        const auto seq = std::make_shared<uint64_t>(0);
        *seq           = g_pEventLoopManager->doLater([seq, fn = std::move(fn)] {
            waiting.erase(*seq);
            fn();
        });
        waiting.insert(*seq);
    }

    void clear() {
        for (const auto seq : waiting)
            g_pEventLoopManager->removeDoLater(seq);
        waiting.clear();
    }
}

namespace {
    std::vector<CHyprSignalListener> listeners;

    // The press on the frame that is being followed.
    struct SPress {
        bool                                  shell = false; // begun by the shell
        PHLWINDOWREF             window;
        uint32_t                 mouse    = 0; // the mouse button down, 0 when none is ours
        int                      button   = BTN_NONE;
        int                      cell     = -1;
        int                      pill     = HIT_NONE;
        bool                     strip    = false; // the console's resting strip
        Vector2D                 at;
        bool                     dragging = false;
        bool                     tiled    = false; // hyprland.lua carries a tiled window
        bool                     resizing = false; // by one of a floating window's handles
        steady_clock::time_point told;
    } press;

    steady_clock::time_point lastGutterPress;
    bool                     gutterHeld = false;
    // Buttons pressed on something else: its drag passes over the controls unheeded.
    std::set<uint32_t> elsewhere;

    PHLWINDOWREF             lastBarWindow;
    steady_clock::time_point lastBarPress;
    std::string              cursorShape;

    CControlsDeco*           controlsOf(PHLWINDOW window) {
        for (auto* c : g_controls) {
            if (window && c->m_window.lock() == window)
                return c;
        }
        return nullptr;
    }

    CBarDeco* barOf(PHLWINDOW window) {
        for (auto* b : g_bars) {
            if (window && b->m_window.lock() == window)
                return b;
        }
        return nullptr;
    }

    CConsoleDeco* consoleOf(PHLWINDOW window) {
        for (auto* c : g_consoleDecos) {
            if (window && c->m_window.lock() == window)
                return c;
        }
        return nullptr;
    }

    // The resting strip is a button; an open drawer is the shell's own.
    bool onStrip(PHLWINDOW window, const Vector2D& pos) {
        return window && hasConsole(window) && !g_state.consoles.contains(addressOf(window)) && consoleBox(window).containsPoint(pos);
    }

    CStackDeco* stackOf(PHLWINDOW window) {
        for (auto* p : g_stacks) {
            if (window && p->m_window.lock() == window)
                return p;
        }
        return nullptr;
    }

    void cursor(const std::string& shape) {
        if (shape == cursorShape)
            return;
        cursorShape = shape;
        if (shape.empty())
            Pointer::Cursor::overrideController->unsetOverride(Pointer::Cursor::CURSOR_OVERRIDE_SPECIAL_ACTION);
        else
            Pointer::Cursor::overrideController->setOverride(shape, Pointer::Cursor::CURSOR_OVERRIDE_SPECIAL_ACTION);
    }

    // Window actions live in hyprland.lua, so keys, buttons and the bar agree.
    // Windows that move under a still pointer are hovered once they arrive.
    SP<CEventLoopTimer> rehover;
    void                lookAgain() {
        if (rehover)
            rehover->updateTimeout(milliseconds(450));
    }

    void act(const std::string& code) {
        lookAgain();
        Later::run([code] { HyprlandAPI::invokeHyprctlCommand("eval", code); });
    }

    void tell(const std::string& what, PHLWINDOW window, const Vector2D& pos) {
        IPC::Socket2::sock()->postEvent(IPC::Socket2::SEvent{"modern", std::format("{},{},{},{}", what, addressOf(window), (int)pos.x, (int)pos.y)});
    }

    // The window whose frame or surface is under the pointer, unless the shell is over it.
    PHLWINDOW windowUnder(const Vector2D& pos) {
        // An open picker is part of its window even where it sticks out of it.
        for (auto* c : g_controls) {
            if (c->m_window && c->usable() && c->overPicker(pos))
                return c->m_window.lock();
        }
        const auto monitor = Desktop::focusState()->monitor();
        if (!monitor)
            return nullptr;
        Desktop::CViewHitTester tester{*Desktop::viewState()};
        for (const auto level : {ZWLR_LAYER_SHELL_V1_LAYER_OVERLAY, ZWLR_LAYER_SHELL_V1_LAYER_TOP}) {
            PHLLS    layer = nullptr;
            Vector2D coords;
            tester.layerSurfaceAt(pos, &monitor->m_layerSurfaceLayers[level], &coords, &layer);
            if (!layer)
                continue;
            // A window's resize edges stay above its console drawer.
            if (!layer->m_namespace.starts_with("modern-console"))
                return nullptr;
            const auto below = tester.windowAt(pos, Desktop::View::RESERVED_EXTENTS | Desktop::View::INPUT_EXTENTS | Desktop::View::ALLOW_FLOATING);
            return handleAt(below, pos) ? below : nullptr;
        }
        return tester.windowAt(pos, Desktop::View::RESERVED_EXTENTS | Desktop::View::INPUT_EXTENTS | Desktop::View::ALLOW_FLOATING);
    }

    // A console drawer holds the keyboard by a seat grab, unlike an app's menu.
    bool drawerGrab() {
        for (auto& monitor : State::monitorState()->monitors()) {
            for (const auto& level : monitor->m_layerSurfaceLayers) {
                for (const auto& ref : level) {
                    const auto layer = ref.lock();
                    if (layer && layer->m_namespace.starts_with("modern-console") && layer->wlSurface() &&
                        g_pSeatManager->m_seatGrab->accepts(layer->wlSurface()->resource()))
                        return true;
                }
            }
        }
        return false;
    }

    bool overDrawer(const Vector2D& pos) {
        const auto monitor = Desktop::focusState()->monitor();
        if (!monitor)
            return false;
        PHLLS    layer = nullptr;
        Vector2D coords;
        Desktop::CViewHitTester{*Desktop::viewState()}.layerSurfaceAt(pos, &monitor->m_layerSurfaceLayers[ZWLR_LAYER_SHELL_V1_LAYER_TOP], &coords, &layer);
        return layer && layer->m_namespace.starts_with("modern-console");
    }

    bool onBar(PHLWINDOW window, const Vector2D& pos) {
        // Tiled or floating: the bar takes the menu and the double press.
        if (!hasTitleBar(window))
            return false;
        const CBox frame = outerBox(window);
        return CBox{frame.x, frame.y, frame.w, (double)TITLE_HEIGHT}.containsPoint(pos);
    }

    // A tile's frame with its border: what the gaps lie between.
    CBox tileBox(PHLWINDOW window) {
        CBox box = outerBox(window);
        return box.expand(window->presentation().borderSize());
    }

    bool isTile(PHLWINDOW window, PHLMONITOR monitor) {
        // (the focus view's shared middle floats only as far as Hyprland knows)
        return validMapped(window) && !window->isHidden() && (!window->isFloating() || seatOf(window) == 's') && window->m_workspace == monitor->m_activeWorkspace &&
            !isMaximized(window);
    }

    // The line along the gap between `first` and `second`: as long as everything
    // that touches it on either side.
    CBox gutterLine(PHLWINDOW first, PHLWINDOW second, bool vertical, PHLMONITOR monitor) {
        const CBox a = tileBox(first), b = tileBox(second);
        const double near = vertical ? a.x + a.w : a.y + a.h, far = vertical ? b.x : b.y;
        double       from = 1e9, to = -1e9;
        for (const auto& w : Desktop::windowState()->windows()) {
            if (!isTile(w, monitor))
                continue;
            const CBox box = tileBox(w);
            if (std::abs((vertical ? box.x + box.w : box.y + box.h) - near) > 3 && std::abs((vertical ? box.x : box.y) - far) > 3)
                continue;
            from = std::min(from, vertical ? box.y : box.x);
            to   = std::max(to, vertical ? box.y + box.h : box.x + box.w);
        }
        const double middle = std::round((near + far) / 2) - 1;
        return vertical ? CBox{middle, from, 2, to - from} : CBox{from, middle, to - from, 2};
    }

    bool findGutter(const Vector2D& pos, PHLMONITOR monitor, PHLWINDOW& first, PHLWINDOW& second, bool& vertical) {
        for (const auto& a : Desktop::windowState()->windows()) {
            if (!isTile(a, monitor))
                continue;
            for (const auto& b : Desktop::windowState()->windows()) {
                if (a == b || !isTile(b, monitor))
                    continue;
                const CBox one = tileBox(a), two = tileBox(b);
                for (const bool across : {true, false}) {
                    const double near = across ? one.x + one.w : one.y + one.h, far = across ? two.x : two.y;
                    const double at = across ? pos.x : pos.y, along = across ? pos.y : pos.x;
                    const double from = std::max(across ? one.y : one.x, across ? two.y : two.x);
                    const double to   = std::min(across ? one.y + one.h : one.x + one.w, across ? two.y + two.h : two.x + two.w);
                    if (far <= near || far - near > 24 || along < from || along > to || at < near - 1 || at > far + 1)
                        continue;
                    first    = a;
                    second   = b;
                    vertical = across;
                    return true;
                }
            }
        }
        return false;
    }

    void damageGutter() {
        CBox line = g_gutter.line;
        if (line.w > 0)
            g_pHyprRenderer->damageBox(line.expand(3));
    }

    // Shows the line under the pointer, or keeps it on the one being dragged.
    void gutter(const Vector2D& pos, bool clear) {
        const auto monitor = Desktop::focusState()->monitor();
        if (!monitor)
            return;
        PHLWINDOW first, second;
        bool      vertical = true;
        bool      found    = false;
        if (gutterHeld) {
            first    = g_gutter.first.lock();
            second   = g_gutter.second.lock();
            vertical = g_gutter.vertical;
            found    = first && second && isTile(first, monitor) && isTile(second, monitor);
        } else if (clear)
            found = findGutter(pos, monitor, first, second, vertical);

        if (found) {
            const CBox line = gutterLine(first, second, vertical, monitor);
            if (!g_gutter.shown) {
                g_gutter.shown = true;
                g_gutter.since = steady_clock::now();
            }
            damageGutter();
            g_gutter.first    = first;
            g_gutter.second   = second;
            g_gutter.vertical = vertical;
            g_gutter.line     = line;
            damageGutter();
            cursor(vertical ? "col-resize" : "row-resize");
        } else if (g_gutter.shown) {
            cursor("");
            g_gutter.shown = false;
            g_gutter.since = steady_clock::now();
            damageGutter();
        }
    }

    // Run after Hyprland has taken the press or the move: its drag sets a corner
    // cursor over ours.
    void followGutter(const Vector2D& pos) {
        Later::run([pos] {
            if (!gutterHeld)
                return;
            cursorShape.clear();
            gutter(pos, false);
        });
    }

    void hover(const Vector2D& pos, Event::SCallbackInfo* info) {
        // Hyprland reaches a window from the gap beside it (to resize); the
        // prototype's gutter is not the window, and hovering it hovers nothing.
        auto window = windowUnder(pos);
        if (window && !window->hasPopupAt(pos) && !outerBox(window).expand(g_state.style.borderWidth).containsPoint(pos)) {
            const auto c = controlsOf(window);
            if (!c || !c->overPicker(pos))
                window.reset();
        }
        for (auto* c : g_controls) {
            const bool under = window && c->m_window.lock() == window && c->usable();
            if (under || c->m_hovered)
                c->setHovered(under);
        }

        auto*       c = controlsOf(window);
        std::string shape;
        // A floating window's edges and corners, over whatever the app has there.
        const uint8_t edge = handleAt(window, pos);
        for (auto* other : g_controls)
            other->setEdge(other == c ? edge : 0);
        if (c && c->usable()) {
            c->pointerAt(pos);
            const int button = c->buttonAt(pos);
            if (button == BTN_GRAB)
                shape = "grab";
            else if (button != BTN_NONE || c->cellAt(pos) >= 0)
                shape = "pointer";
            else if (c->overPicker(pos) || c->groupBox().containsPoint(pos) || onBar(window, pos))
                shape = "default";
            // As in the prototype, what lies under the controls is not hovered
            // through them: the app is told the pointer has left.
            if (info && (c->groupBox().containsPoint(pos) || c->overPicker(pos))) {
                info->cancelled = true;
                if (g_pSeatManager->m_state.pointerFocus)
                    g_pSeatManager->setPointerFocus(nullptr, {});
            }
        }
        for (auto* d : g_consoleDecos) {
            const bool under = d->m_window.lock() == window && onStrip(window, pos);
            d->setState(under, under && press.strip && press.window.lock() == window);
            if (under)
                shape = "pointer";
        }
        for (auto* p : g_stacks) {
            if (window && p->m_window.lock() == window) {
                p->pointerAt(pos);
                if (p->m_hot != HIT_NONE)
                    shape = p->m_hot == HIT_IN ? "default" : "pointer";
            } else if (p->m_hot != HIT_NONE)
                p->leave();
        }
        if (edge) {
            using namespace Layout;
            const bool across = edge & (CORNER_LEFT | CORNER_RIGHT), down = edge & (CORNER_TOP | CORNER_BOTTOM);
            shape = !down ? "ew-resize" : !across ? "ns-resize" : (edge == CORNER_TOPLEFT || edge == CORNER_BOTTOMRIGHT) ? "nwse-resize" : "nesw-resize";
            if (info)
                info->cancelled = true;
        }
        if (shape.empty() && g_gutter.shown)
            shape = g_gutter.vertical ? "col-resize" : "row-resize";
        cursor(shape);
    }

    void startDrag() {
        const auto window = press.window.lock();
        if (!validMapped(window))
            return;
        press.dragging = true;
        press.tiled    = !isLoose(window);
        if (!press.tiled)
            HyprlandAPI::invokeHyprctlCommand("eval", "modern.remember('" + addressOf(window) + "')");
        if (auto* c = controlsOf(window)) {
            c->m_held    = true;
            c->m_pressed = BTN_NONE;
            c->closePicker();
            c->hideTip();
        }
        if (press.tiled)
            act(std::format("modern.tile_begin('{}', {}, {})", addressOf(window), (int)press.at.x, (int)press.at.y));
        else {
            // The window follows from where it was pressed, not from where the drag was noticed.
            g_layoutManager->moveTarget(g_pInputManager->getMouseCoordsInternal() - press.at, window->layoutTarget());
            g_layoutManager->beginDragTarget(window->layoutTarget(), MBIND_MOVE);
        }
        cursor("grabbing");
        tell("drag,begin", window, press.at);
    }

    // The floating window the pointer is on, or has just come from. The prototype
    // watches the pointer leave one for a tile rather than each window's enter:
    // windows also move out from under a still pointer, and that is not leaving.
    struct SFloater {
        PHLWINDOWREF window;
        CBox         box;
    } from;

    bool dropped(const PHLWINDOW& window) {
        return window->m_ruleApplicator->m_tagKeeper.isTagged("below");
    }

    // The taskbar is neither a window nor a gap beside one.
    bool overBar(const Vector2D& pos) {
        const auto monitor = Desktop::focusState()->monitor();
        if (!monitor)
            return false;
        PHLLS    layer = nullptr;
        Vector2D coords;
        Desktop::CViewHitTester{*Desktop::viewState()}.layerSurfaceAt(pos, &monitor->m_layerSurfaceLayers[ZWLR_LAYER_SHELL_V1_LAYER_TOP], &coords, &layer);
        return layer && layer->m_namespace == "modern-bar";
    }

    void departing(const Vector2D& pos) {
        // A held button is a drag, a resize or a selection, never a departure.
        if (press.mouse)
            return;
        const auto window = windowUnder(pos);
        if (!window) {
            if (overBar(pos))
                from = {};
            return;
        }
        if (isLoose(window)) {
            // A dropped one only shows through the gaps, and counts as one.
            if (isMaximized(window))
                from = {};
            else if (!dropped(window))
                from = {window, outerBox(window)};
            return;
        }
        const auto left = from.window.lock();
        const auto box  = validMapped(left) && isLoose(left) && !dropped(left) && left->m_workspace == window->m_workspace ? outerBox(left) : CBox{};
        if (box.x != from.box.x || box.y != from.box.y || box.w != from.box.w || box.h != from.box.h || box.w <= 0) {
            from = {};
            return;
        }
        // Reaching just past its edge to resize it is not leaving.
        if (CBox{box}.expand(8).containsPoint(pos))
            return;
        from = {};
        act("modern.left_float('" + addressOf(window) + "')");
    }

    void onMove(const Vector2D& pos, Event::SCallbackInfo& info) {
        if (press.mouse && press.button == BTN_GRAB && !press.dragging && pos.distance(press.at) > 6)
            startDrag();
        if (press.dragging) {
            if (const auto window = press.window.lock(); window && steady_clock::now() - press.told > milliseconds(16)) {
                press.told = steady_clock::now();
                if (press.tiled)
                    act(std::format("modern.tile_move({}, {})", (int)pos.x, (int)pos.y));
                tell("drag,move", window, pos);
            }
            return;
        }
        // Hyprland is dragging the divider: the line goes with it, once the
        // windows have taken this move.
        if (gutterHeld)
            followGutter(pos);
        if (!elsewhere.empty())
            return;
        departing(pos);
        hover(pos, &info);
        gutter(pos, !windowUnder(pos) || !outerBox(windowUnder(pos)).containsPoint(pos));
    }

    void release(const Vector2D& pos) {
        const auto was    = press;
        const auto window = was.window.lock();
        press             = {};
        if (was.resizing) {
            g_layoutManager->endDragTarget();
            hover(pos, nullptr);
            return;
        }
        auto* c           = controlsOf(window);
        if (c) {
            c->m_pressed = BTN_NONE;
            c->m_held    = false;
            c->damageEntire();
        }
        auto* stack = stackOf(window);
        if (stack) {
            stack->m_pressed = HIT_NONE;
            stack->damageEntire();
        }
        if (was.dragging && was.tiled) {
            act(std::format("modern.tile_end({}, {})", (int)pos.x, (int)pos.y));
            if (window)
                tell("drag,end", window, pos);
            hover(pos, nullptr);
            return;
        }
        if (was.dragging) {
            // Carried to another desktop, it lands where it was in hand.
            const auto monitor = Desktop::focusState()->monitor();
            const bool carried = window && monitor && window->m_workspace != monitor->m_activeWorkspace;
            const CBox held    = window ? window->getWindowMainSurfaceBox() : CBox{};
            g_layoutManager->endDragTarget();
            if (carried)
                act(std::format("modern.put('{}', {}, {})", addressOf(window), (int)held.x, (int)held.y));
            if (window)
                tell("drag,end", window, pos);
            hover(pos, nullptr);
            return;
        }
        if (auto* d = consoleOf(window))
            d->setState(onStrip(window, pos), false);
        if (!window || !c || was.mouse != BTN_LEFT)
            return;
        if (was.strip) {
            if (onStrip(window, pos))
                tell("consoleopen", window, pos);
            return;
        }

        const auto address = "'" + addressOf(window) + "'";
        if (was.pill != HIT_NONE) {
            if (!stack || stack->hitAt(pos) != was.pill)
                return;
            stack->hideTip();
            if (was.pill == HIT_NEXT)
                act("modern.stack_next(" + address + ")");
            else if (was.pill == HIT_UNSTACK)
                act("modern.unstack(" + address + ")");
            else if (was.pill >= 0)
                act("modern.stack_show(" + address + ", " + std::to_string(was.pill + 1) + ")");
        } else if (was.cell >= 0 && c->cellAt(pos) == was.cell) {
            static const char* CELLS[] = {"tl", "top", "tr", "left", "full", "right", "bl", "bottom", "br"};
            c->closePicker();
            act("modern.snap(" + address + ", '" + CELLS[was.cell] + "')");
        } else if (was.button != BTN_NONE && c->buttonAt(pos) == was.button) {
            c->closePicker();
            switch (was.button) {
                case BTN_GRAB: act("modern.float(" + address + ")"); break;
                case BTN_MIN: act("modern.hide(" + address + ")"); break;
                case BTN_MAX: act("modern.maximize(" + address + ")"); break;
                case BTN_CLOSE: act("modern.close(" + address + ")"); break;
                case BTN_RING: act("modern.focus_ring(" + address + ")"); break;
            }
        }
    }

    // Super on its own, so the shell can show the key list while it is held.
    // Any other key or button while it is down, or letting go, ends it.
    std::set<uint32_t> keysDown;
    bool               superAlone = false;

    void holdSuper(bool held) {
        if (held == superAlone)
            return;
        superAlone = held;
        IPC::Socket2::sock()->postEvent(IPC::Socket2::SEvent{"modern", held ? "super,down" : "super,up"});
    }

    void watchSuper(const IKeyboard::SKeyEvent& e) {
        const bool down  = e.state == WL_KEYBOARD_KEY_STATE_PRESSED;
        const bool super = e.keycode == KEY_LEFTMETA || e.keycode == KEY_RIGHTMETA;
        if (down)
            keysDown.insert(e.keycode);
        else
            keysDown.erase(e.keycode);
        if (super && down && keysDown.size() == 1)
            holdSuper(true);
        else if (down || super)
            holdSuper(false);
    }

    void onButton(const IPointer::SButtonEvent& e, Event::SCallbackInfo& info) {
        const Vector2D pos = g_pInputManager->getMouseCoordsInternal();
        if (e.state == WL_POINTER_BUTTON_STATE_PRESSED)
            holdSuper(false);
        if (e.state != WL_POINTER_BUTTON_STATE_PRESSED) {
            elsewhere.erase(e.button);
            // Let go off the floating window, the pointer has not come from it.
            if (const auto window = windowUnder(pos); window ? !isLoose(window) : overBar(pos))
                from = {};
            // Where the divider was let go is looked at again once it has settled.
            if (gutterHeld) {
                cursorShape.clear();
                lookAgain();
            }
            gutterHeld = false;
            if (press.mouse && e.button == press.mouse) {
                // The shell saw this press go down, so it sees it come up.
                info.cancelled = !press.shell;
                release(pos);
            }
            return;
        }
        if (press.mouse) {
            info.cancelled = true;
            return;
        }
        elsewhere.insert(e.button);
        // On a divider: Hyprland drags it; twice evens the sizes out.
        if (e.button == BTN_LEFT && g_gutter.shown) {
            // The focus view's divider takes its own presses; the line stays with it.
            if (seatOf(g_gutter.first.lock()) == 's') {
                gutterHeld = true;
                return;
            }
            if (steady_clock::now() - lastGutterPress < milliseconds(400)) {
                lastGutterPress = {};
                info.cancelled  = true;
                elsewhere.erase(e.button);
                act("modern.equalize()");
                return;
            }
            lastGutterPress = steady_clock::now();
            gutterHeld      = true;
            followGutter(pos);
            return;
        }
        // Super drags keep their presses.
        if (!!(g_pInputManager->getModsFromAllKBs() & Input::HL_MODIFIER_META))
            return;
        // So do menus of apps. A console drawer's grab would eat the next press
        // wherever it landed, so it lets go first unless the press is its own.
        if (g_pSeatManager->m_seatGrab) {
            if (!drawerGrab() || (overDrawer(pos) && !windowUnder(pos)))
                return;
            g_pSeatManager->setGrab(nullptr);
        }

        const auto window = windowUnder(pos);
        // Gone to: a press counts even on the window already in focus, as hovering
        // may have focused it without bringing its layer forward.
        if (window && e.button == BTN_LEFT)
            act("modern.go_to('" + addressOf(window) + "')");
        auto* c = controlsOf(window);
        if (!c || !c->usable())
            return;

        if (e.button == BTN_LEFT && handleAt(window, pos) && !window->hasPopupAt(pos)) {
            if (Desktop::focusState()->window() != window)
                Desktop::focusState()->fullWindowFocus(window, Desktop::FOCUS_REASON_CLICK);
            Desktop::windowState()->raise(window);
            info.cancelled = true;
            elsewhere.erase(e.button);
            press          = {};
            press.window   = window;
            press.mouse    = e.button;
            press.resizing = true;
            press.at       = pos;
            g_layoutManager->beginDragTarget(window->layoutTarget(), MBIND_RESIZE, static_cast<Layout::eRectCorner>(handleAt(window, pos)));
            return;
        }

        const int  cell   = c->cellAt(pos);
        const int  button = c->buttonAt(pos);
        const bool picker = c->overPicker(pos);
        const bool group  = c->m_hovered && c->groupBox().containsPoint(pos);
        const bool bar    = onBar(window, pos);
        auto*      stack  = stackOf(window);
        const int  pill   = stack && !picker ? stack->hitAt(pos) : (int)HIT_NONE;
        const bool strip  = !picker && onStrip(window, pos);
        if (cell < 0 && button == BTN_NONE && !picker && !group && !bar && !strip && pill == HIT_NONE)
            return;
        if (window->hasPopupAt(pos))
            return;

        if (Desktop::focusState()->window() != window)
            Desktop::focusState()->fullWindowFocus(window, Desktop::FOCUS_REASON_CLICK);
        if (isLoose(window))
            Desktop::windowState()->raise(window);

        info.cancelled = true;
        elsewhere.erase(e.button);
        press          = {};
        press.window   = window;
        press.mouse    = e.button;
        press.button   = button;
        press.cell     = cell;
        press.pill     = pill;
        press.strip    = strip && e.button == BTN_LEFT;
        press.at       = pos;
        if (auto* d = consoleOf(window); d && press.strip)
            d->setState(true, true);

        if (e.button == BTN_LEFT) {
            if (pill != HIT_NONE) {
                stack->m_pressed = pill;
                stack->hideTip();
            } else if (button != BTN_NONE) {
                c->m_pressed = button;
                c->m_held    = button == BTN_GRAB;
                c->damageEntire();
            } else if (bar && !group && !picker) {
                // The bar does not drag; twice on it maximizes.
                if (lastBarWindow.lock() == window && steady_clock::now() - lastBarPress < milliseconds(400)) {
                    lastBarWindow.reset();
                    act("modern.maximize('" + addressOf(window) + "')");
                } else {
                    lastBarWindow = window;
                    lastBarPress  = steady_clock::now();
                }
            }
        } else if (e.button == BTN_RIGHT && bar && button == BTN_NONE)
            tell("menu", window, pos);
    }

    // The stops on the focused window, in order: its control buttons, the
    // pill's Next, dots and Unstack, then the console's resting strip. The
    // shell's own apps have their controls between the strip and the buttons,
    // so theirs starts with the strip.
    std::vector<SChrome> chromeStops() {
        std::vector<SChrome> out;
        const auto           window = Desktop::focusState()->window();
        if (!window)
            return out;
        const bool ours  = window->metadata().appID() == "org.quickshell";
        const bool strip = consoleOf(window) && hasConsole(window) && !g_state.consoles.contains(addressOf(window));
        if (strip && ours)
            out.push_back({true, false, 0, true});
        if (auto* c = controlsOf(window)) {
            if (c->usable()) {
                for (const auto& [button, box] : c->buttons())
                    out.push_back({true, false, (int)button});
            }
        }
        for (auto* p : g_stacks) {
            if (p->m_window.lock() != window || !p->stacked())
                continue;
            out.push_back({true, true, HIT_NEXT});
            for (int i = 0; i < (int)window->grouping().group()->size(); i++)
                out.push_back({true, true, i});
            out.push_back({true, true, HIT_UNSTACK});
        }
        if (strip && !ours)
            out.push_back({true, false, 0, true});
        return out;
    }

    // Light whichever part the keyboard is on, and only that.
    void chromeShow() {
        const auto window = Desktop::focusState()->window();
        for (auto* c : g_controls) {
            const bool mine = g_chrome.on && !g_chrome.stack && !g_chrome.strip && c->m_window.lock() == window;
            if (mine)
                c->keyed(g_chrome.what);
            else if (c->m_hovered || c->m_hot != BTN_NONE)
                c->keyed(BTN_NONE);
        }
        for (auto* p : g_stacks) {
            const bool mine = g_chrome.on && g_chrome.stack && p->m_window.lock() == window;
            if (mine)
                p->keyed(g_chrome.what);
            else if (p->m_hot != HIT_NONE)
                p->keyed(HIT_NONE);
        }
        for (auto* d : g_consoleDecos)
            d->keyed(g_chrome.on && g_chrome.strip && d->m_window.lock() == window);
    }

    void chromeEnd() {
        if (!g_chrome.on)
            return;
        g_chrome.on = false;
        chromeShow();
    }

    void chromePress() {
        const auto window = Desktop::focusState()->window();
        if (!window)
            return;
        const auto address = "'" + addressOf(window) + "'";
        const int  what    = g_chrome.what;
        if (g_chrome.strip) {
            chromeEnd();
            tell("consoleopen", window, g_pInputManager->getMouseCoordsInternal());
            return;
        }
        if (g_chrome.stack) {
            if (what == HIT_NEXT)
                act("modern.stack_next(" + address + ")");
            else if (what == HIT_UNSTACK)
                act("modern.unstack(" + address + ")");
            else
                act("modern.stack_show(" + address + ", " + std::to_string(what + 1) + ")");
        } else {
            switch (what) {
                case BTN_GRAB: act("modern.float(" + address + ")"); break;
                case BTN_MIN: act("modern.hide(" + address + ")"); break;
                case BTN_MAX: act("modern.maximize(" + address + ")"); break;
                case BTN_CLOSE: act("modern.close(" + address + ")"); break;
                case BTN_RING: act("modern.focus_ring(" + address + ")"); break;
            }
        }
        // The same part, on whichever window came up.
        Later::run([] { chromeShow(); });
    }

    // The focus view's small tiles show on this desktop: Tab goes on to them.
    bool ringShown() {
        const auto monitor = Desktop::focusState()->monitor();
        if (!monitor || !monitor->m_activeWorkspace)
            return false;
        for (const auto& w : Desktop::windowState()->windows()) {
            if (validMapped(w) && seatOf(w) == 'r' && w->m_workspace == monitor->m_activeWorkspace)
                return true;
        }
        return false;
    }

    // True when the key was for the controls, not the app.
    bool chromeKey(const IKeyboard::SKeyEvent& e) {
        if (!g_chrome.on || e.state != WL_KEYBOARD_KEY_STATE_PRESSED)
            return false;
        switch (e.keycode) {
            case KEY_LEFTSHIFT:
            case KEY_RIGHTSHIFT: return false;
        }
        const auto mods = g_pInputManager->getModsFromAllKBs();
        if (!!(mods & (Input::HL_MODIFIER_META | Input::HL_MODIFIER_CTRL | Input::HL_MODIFIER_ALT)))
            return false;
        const bool back = !!(mods & Input::HL_MODIFIER_SHIFT);
        int        step = 0;
        switch (e.keycode) {
            case KEY_TAB: step = back ? -1 : 1; break;
            case KEY_RIGHT:
            case KEY_DOWN: step = 1; break;
            case KEY_LEFT:
            case KEY_UP: step = -1; break;
            case KEY_ENTER:
            case KEY_KPENTER:
            case KEY_SPACE: chromePress(); return true;
            case KEY_ESC: chromeEnd(); return true;
            default: chromeEnd(); return false;
        }
        const auto stops = chromeStops();
        int        at    = -1;
        for (int i = 0; i < (int)stops.size(); i++) {
            if (stops[i].stack == g_chrome.stack && stops[i].strip == g_chrome.strip && stops[i].what == g_chrome.what)
                at = i;
        }
        const int n    = stops.size();
        const int next = std::max(at, 0) + step;
        if (e.keycode == KEY_TAB && (next < 0 || next >= n) && ringShown()) {
            // Past either end, on to the small tiles, which the shell drives.
            chromeEnd();
            act("modern.focus_keys(" + std::to_string(step) + ")");
            return true;
        }
        // The shell's own apps have the buttons in their Tab order, as the
        // prototype's windows do: past either end the key is the app's.
        const auto focused = Desktop::focusState()->window();
        if (e.keycode == KEY_TAB && (next < 0 || next >= n) && !g_chrome.stack && focused && focused->metadata().appID() == "org.quickshell") {
            chromeEnd();
            return false;
        }
        if (stops.empty())
            return true;
        g_chrome = stops[(next % n + n) % n];
        chromeShow();
        return true;
    }

    void onAxis(const IPointer::SAxisEvent& e, Event::SCallbackInfo& info) {
        if (e.axis != WL_POINTER_AXIS_VERTICAL_SCROLL)
            return;
        const auto pos = g_pInputManager->getMouseCoordsInternal();
        for (auto* p : g_stacks) {
            if (p->hitAt(pos) != HIT_NONE && p->wheel(e.delta)) {
                p->pointerAt(pos); // another dot is under the pointer now
                info.cancelled = true;
            }
        }
    }

    // .chrome_keys(on, back, fromApp): put the keyboard on the focused window's
    // controls; `back` from the far end, `fromApp` when an app's Tab came round.
    int luaChromeKeys(lua_State* L) {
        const bool on = lua_toboolean(L, 1);
        if (!on) {
            chromeEnd();
            return 0;
        }
        const auto stops = chromeStops();
        if (!stops.empty()) {
            const bool back = lua_toboolean(L, 2), fromApp = lua_toboolean(L, 3);
            // Our apps' strip leads the list but ends the window: a key starts
            // on the buttons going forward and on the strip going back.
            const bool leads = stops.front().strip && stops.size() > 1;
            if (back)
                g_chrome = leads && !fromApp ? stops.front() : stops.back();
            else
                g_chrome = leads && !fromApp ? stops[1] : stops.front();
            chromeShow();
        }
        return 0;
    }

    void onKey(const IKeyboard::SKeyEvent& e, Event::SCallbackInfo& info) {
        watchSuper(e);
        if (chromeKey(e)) {
            info.cancelled = true;
            return;
        }
        if (!press.dragging || e.keycode != KEY_ESC || e.state != WL_KEYBOARD_KEY_STATE_PRESSED)
            return;
        info.cancelled    = true;
        const auto window = press.window.lock();
        press.dragging    = false;
        press.button      = BTN_NONE;
        press.cell        = -1;
        if (!press.tiled)
            g_layoutManager->endDragTarget();
        if (auto* c = controlsOf(window)) {
            c->m_held = false;
            c->damageEntire();
        }
        if (window) {
            act(press.tiled ? std::string("modern.tile_cancel()") : "modern.restore('" + addressOf(window) + "')");
            tell("drag,cancel", window, g_pInputManager->getMouseCoordsInternal());
        }
        cursor("");
    }

    void attach(PHLWINDOW window) {
        if (!window || controlsOf(window) || barOf(window))
            return;
        HyprlandAPI::addWindowDecoration(PHANDLE, window, makeShared<CBarDeco>(window));
        HyprlandAPI::addWindowDecoration(PHANDLE, window, makeShared<CConsoleDeco>(window));
        // Under the controls: its transitions cover the content, not them.
        HyprlandAPI::addWindowDecoration(PHANDLE, window, makeShared<CStackDeco>(window));
        HyprlandAPI::addWindowDecoration(PHANDLE, window, makeShared<CControlsDeco>(window));
    }

    void refresh(PHLWINDOW window) {
        PHLWINDOWREF ref = window;
        Later::run([ref] {
            const auto window = ref.lock();
            if (auto* bar = barOf(window)) {
                bar->reposition();
                bar->damageEntire();
            }
            if (auto* c = controlsOf(window))
                c->damageEntire();
            if (auto* d = consoleOf(window)) {
                d->reposition();
                d->damageEntire();
            }
        });
    }

    void refreshAll() {
        Later::run([] {
            for (auto* bar : g_bars) {
                bar->reposition();
                bar->damageEntire();
            }
            for (auto* c : g_controls)
                c->damageEntire();
            for (auto* p : g_stacks)
                p->damageEntire();
            for (auto* d : g_consoleDecos) {
                d->reposition();
                d->damageEntire();
            }
        });
    }

    CHyprColor colorField(lua_State* L, const char* key, const CHyprColor& fallback) {
        lua_getfield(L, 1, key);
        const CHyprColor out = lua_isinteger(L, -1) ? CHyprColor((uint64_t)lua_tointeger(L, -1)) : fallback;
        lua_pop(L, 1);
        return out;
    }

    double numberField(lua_State* L, const char* key, double fallback) {
        lua_getfield(L, 1, key);
        const double out = lua_isnumber(L, -1) ? lua_tonumber(L, -1) : fallback;
        lua_pop(L, 1);
        return out;
    }

    int luaStyle(lua_State* L) {
        luaL_checktype(L, 1, LUA_TTABLE);
        auto& s       = g_state.style;
        s.surfaceAlt  = colorField(L, "surfaceAlt", s.surfaceAlt);
        s.elevated    = colorField(L, "elevated", s.elevated);
        s.chrome      = colorField(L, "chrome", s.chrome);
        s.border      = colorField(L, "border", s.border);
        s.text        = colorField(L, "text", s.text);
        s.textMuted   = colorField(L, "textMuted", s.textMuted);
        s.accent      = colorField(L, "accent", s.accent);
        s.danger      = colorField(L, "danger", s.danger);
        s.background  = colorField(L, "background", s.background);
        s.radius      = numberField(L, "radius", s.radius);
        s.borderWidth = numberField(L, "borderWidth", s.borderWidth);
        s.speed       = numberField(L, "speed", s.speed);
        lua_getfield(L, 1, "scales");
        if (lua_isboolean(L, -1))
            s.scales = lua_toboolean(L, -1);
        lua_pop(L, 1);
        lua_getfield(L, 1, "font");
        if (lua_isstring(L, -1))
            s.font = lua_tostring(L, -1);
        lua_pop(L, 1);
        lua_getfield(L, 1, "mono");
        if (lua_isstring(L, -1))
            s.mono = lua_tostring(L, -1);
        lua_pop(L, 1);
        Draw::clearCache();
        refreshAll();
        return 0;
    }

    int luaMerged(lua_State* L) {
        g_state.merged = luaL_checkstring(L, 1);
        refreshAll();
        return 0;
    }

    // How much of a window's frame its title bar takes once it floats.
    int luaSeat(lua_State* L) {
        const std::string address = luaL_checkstring(L, 1);
        const std::string seat    = luaL_optstring(L, 2, "");
        if (seat.empty())
            g_seats.erase(address);
        else
            g_seats[address] = seat[0];
        for (auto* c : g_controls) {
            if (seat == "r" && addressOf(c->m_window.lock()) == address)
                c->setHovered(false);
        }
        lookAgain();
        for (const auto& w : Desktop::windowState()->windows()) {
            if (addressOf(w) == address && validMapped(w))
                g_pHyprRenderer->damageWindow(w);
        }
        return 0;
    }

    int luaBarHeight(lua_State* L) {
        const std::string address = luaL_checkstring(L, 1);
        for (const auto& w : Desktop::windowState()->windows()) {
            if (addressOf(w) == address) {
                lua_pushinteger(L, drawsOwnHeader(w) ? 0 : TITLE_HEIGHT);
                return 1;
            }
        }
        lua_pushinteger(L, TITLE_HEIGHT);
        return 1;
    }

    PHLWINDOW windowAt(const std::string& address) {
        for (const auto& w : Desktop::windowState()->windows()) {
            if (addressOf(w) == address)
                return w;
        }
        return nullptr;
    }

    // A drag begun on the shell's own surfaces (a small tile of the focus view):
    // from here on the pointer is followed here, whatever moves under it.
    int luaCarry(lua_State* L) {
        const std::string address = luaL_checkstring(L, 1);
        const auto        window  = windowAt(address);
        if (!validMapped(window) || press.mouse || !g_pInputManager->hasHeldButtons()) {
            lua_pushboolean(L, false);
            return 1;
        }
        elsewhere.clear();
        press          = {};
        press.window   = window;
        press.mouse    = BTN_LEFT;
        press.dragging = true;
        press.tiled    = true;
        press.shell    = true;
        press.at       = g_pInputManager->getMouseCoordsInternal();
        cursor("grabbing");
        tell("drag,begin", window, press.at);
        lua_pushboolean(L, true);
        return 1;
    }

    int luaSnapshot(lua_State* L) {
        Stack::snapshot(windowAt(luaL_checkstring(L, 1)));
        return 0;
    }

    // The layout splits the window in focus, and Hyprland refuses focus to any
    // while a layer surface holds the keyboard. Focus it all the same, and hand
    // the keyboard back.
    int luaSplitOn(lua_State* L) {
        const auto window = windowAt(luaL_checkstring(L, 1));
        if (!window)
            return 0;
        const auto keyboard = Desktop::focusState()->surface();
        const auto held     = std::exchange(g_pInputManager->m_exclusiveKeyboardLSes, {});
        Desktop::focusState()->fullWindowFocus(window, Desktop::FOCUS_REASON_KEYBIND);
        if (!held.empty())
            Desktop::focusState()->rawSurfaceFocus(keyboard);
        g_pInputManager->m_exclusiveKeyboardLSes = held;
        return 0;
    }

    // A window in hand is not seen while it waits, or while it marks its place.
    int luaGhost(lua_State* L) {
        if (const auto window = windowAt(luaL_checkstring(L, 1)))
            window->presentation().alpha(Desktop::View::WINDOW_ALPHA_FADE)->setValueAndWarp(lua_toboolean(L, 2) ? 0 : 1);
        return 0;
    }

    int luaTell(lua_State* L) {
        IPC::Socket2::sock()->postEvent(IPC::Socket2::SEvent{"modern", luaL_checkstring(L, 1)});
        return 0;
    }

    int luaStackStep(lua_State* L) {
        Stack::step(luaL_checkinteger(L, 1));
        return 0;
    }

    // .console(address, side, size): room for the drawer; no size closes it.
    int luaConsole(lua_State* L) {
        const std::string address = luaL_checkstring(L, 1);
        const bool        side    = lua_toboolean(L, 2);
        const int         size    = luaL_optinteger(L, 3, 0);
        const int         under   = luaL_optinteger(L, 4, -1);
        if (size > 0)
            g_state.consoles[address] = {side, size, under};
        else
            g_state.consoles.erase(address);
        const auto window = windowAt(address);
        if (auto* d = consoleOf(window)) {
            d->reposition();
            d->damageEntire();
            g_pDecorationPositioner->forceRecalcFor(window);
        }
        return 0;
    }

#if __has_include(<hyprland/src/desktop/view/LayerAttachment.hpp>)
    // .attaches(): there when the compositor draws a layer named for a window
    // as part of that window, as the patched Hyprland does.
    int luaAttaches(lua_State* L) {
        lua_pushboolean(L, 1);
        return 1;
    }
#endif

    // .bare(address): a window with no app to ask, so no console strip.
    int luaBare(lua_State* L) {
        const std::string address = luaL_checkstring(L, 1);
        g_state.bare.insert(address);
        g_state.consoles.erase(address);
        const auto window = windowAt(address);
        if (auto* d = consoleOf(window)) {
            d->reposition();
            d->damageEntire();
            g_pDecorationPositioner->forceRecalcFor(window);
        }
        return 0;
    }

    // .faced({address, ...}): all the windows whose app shows a summary face now.
    // The face covers the whole window, so they keep no console strip meanwhile.
    int luaFaced(lua_State* L) {
        luaL_checktype(L, 1, LUA_TTABLE);
        std::set<std::string> changed = std::move(g_state.faced);
        g_state.faced.clear();
        for (int i = 1, n = luaL_len(L, 1); i <= n; ++i) {
            lua_rawgeti(L, 1, i);
            g_state.faced.insert(luaL_checkstring(L, -1));
            lua_pop(L, 1);
        }
        changed.insert(g_state.faced.begin(), g_state.faced.end());
        for (const auto& address : changed) {
            const auto window = windowAt(address);
            if (auto* d = consoleOf(window)) {
                d->reposition();
                d->damageEntire();
                g_pDecorationPositioner->forceRecalcFor(window);
            }
        }
        return 0;
    }

    // What a window's console takes of its frame: right, bottom.
    int luaConsoleSize(lua_State* L) {
        const auto     window = windowAt(luaL_checkstring(L, 1));
        const Vector2D taken  = window ? consoleExtents(window) : Vector2D{};
        lua_pushinteger(L, (int)taken.x);
        lua_pushinteger(L, (int)taken.y);
        return 2;
    }

    int luaConsoleReset(lua_State* L) {
        g_state.consoles.clear();
        refreshAll();
        return 0;
    }

    int luaLook(lua_State* L) {
        g_state.looks[luaL_checkstring(L, 1)] = {luaL_checkstring(L, 2), CHyprColor((uint64_t)luaL_checkinteger(L, 3))};
        if (lua_isstring(L, 4))
            g_state.names[lua_tostring(L, 1)] = lua_tostring(L, 4);
        refreshAll();
        return 0;
    }
}

APICALL EXPORT std::string PLUGIN_API_VERSION() {
    return HYPRLAND_API_VERSION;
}

APICALL EXPORT PLUGIN_DESCRIPTION_INFO PLUGIN_INIT(HANDLE handle) {
    PHANDLE = handle;

    if (std::string(__hyprland_api_get_hash()) != __hyprland_api_get_client_hash()) {
        HyprlandAPI::addNotification(PHANDLE, "[modern] built for another Hyprland: run make -C shell/plugin", CHyprColor{1.0, 0.2, 0.2, 1.0}, 8000);
        throw std::runtime_error("[modern] version mismatch");
    }

    HyprlandAPI::addLuaFunction(PHANDLE, "modern", "style", ::luaStyle);
    HyprlandAPI::addLuaFunction(PHANDLE, "modern", "merged", ::luaMerged);
    HyprlandAPI::addLuaFunction(PHANDLE, "modern", "look", ::luaLook);
    HyprlandAPI::addLuaFunction(PHANDLE, "modern", "bar_height", ::luaBarHeight);
    HyprlandAPI::addLuaFunction(PHANDLE, "modern", "console", ::luaConsole);
    HyprlandAPI::addLuaFunction(PHANDLE, "modern", "console_size", ::luaConsoleSize);
    HyprlandAPI::addLuaFunction(PHANDLE, "modern", "console_reset", ::luaConsoleReset);
    HyprlandAPI::addLuaFunction(PHANDLE, "modern", "bare", ::luaBare);
    HyprlandAPI::addLuaFunction(PHANDLE, "modern", "faced", ::luaFaced);
#if __has_include(<hyprland/src/desktop/view/LayerAttachment.hpp>)
    HyprlandAPI::addLuaFunction(PHANDLE, "modern", "attaches", ::luaAttaches);
#endif
    HyprlandAPI::addLuaFunction(PHANDLE, "modern", "chrome_keys", ::luaChromeKeys);
    HyprlandAPI::addLuaFunction(PHANDLE, "modern", "seat", ::luaSeat);
    HyprlandAPI::addLuaFunction(PHANDLE, "modern", "carry", ::luaCarry);
    HyprlandAPI::addLuaFunction(PHANDLE, "modern", "snapshot", ::luaSnapshot);
    HyprlandAPI::addLuaFunction(PHANDLE, "modern", "stack_step", ::luaStackStep);
    HyprlandAPI::addLuaFunction(PHANDLE, "modern", "ghost", ::luaGhost);
    HyprlandAPI::addLuaFunction(PHANDLE, "modern", "split_on", ::luaSplitOn);
    HyprlandAPI::addLuaFunction(PHANDLE, "modern", "tell", ::luaTell);
    Present::init();

    rehover = makeShared<CEventLoopTimer>(
        std::nullopt,
        [](SP<CEventLoopTimer>, void*) {
            if (press.dragging || !elsewhere.empty())
                return;
            const auto pos = g_pInputManager->getMouseCoordsInternal();
            hover(pos, nullptr);
            gutter(pos, !windowUnder(pos) || !outerBox(windowUnder(pos)).containsPoint(pos));
        },
        nullptr);
    g_pEventLoopManager->addTimer(rehover);

    auto& events = Event::bus()->m_events;
    listeners.push_back(events.input.mouse.move.listen([](Vector2D pos, Event::SCallbackInfo& info) {
        chromeEnd();
        onMove(pos, info);
    }));
    listeners.push_back(events.input.mouse.button.listen([](IPointer::SButtonEvent e, Event::SCallbackInfo& info) {
        chromeEnd();
        onButton(e, info);
    }));
    listeners.push_back(events.input.mouse.axis.listen([](IPointer::SAxisEvent e, Event::SCallbackInfo& info) { onAxis(e, info); }));
    listeners.push_back(events.input.keyboard.key.listen([](IKeyboard::SKeyEvent e, Event::SCallbackInfo& info) { onKey(e, info); }));
    listeners.push_back(events.window.close.listen([](PHLWINDOW w) {
        g_seats.erase(addressOf(w));
        g_state.consoles.erase(addressOf(w));
        g_state.bare.erase(addressOf(w));
        g_state.faced.erase(addressOf(w));
    }));
    listeners.push_back(events.window.open.listen([](PHLWINDOW w) {
        attach(w);
        refresh(w);
        lookAgain();
    }));
    listeners.push_back(events.window.close.listen([](PHLWINDOW w) {
        if (press.window.lock() == w)
            press = {};
        cursor("");
    }));
    listeners.push_back(events.window.floating.listen([](PHLWINDOW w) {
        refresh(w);
        lookAgain();
    }));
    listeners.push_back(events.window.fullscreen.listen([](PHLWINDOW w) {
        refresh(w);
        lookAgain();
    }));
    listeners.push_back(events.window.updateRules.listen([](PHLWINDOW w) { refresh(w); }));
    listeners.push_back(events.window.class_.listen([](PHLWINDOW w) { refresh(w); }));
    listeners.push_back(events.window.title.listen([](PHLWINDOW w) { refresh(w); }));
    listeners.push_back(events.window.active.listen([](PHLWINDOW, Desktop::eFocusReason) { refreshAll(); }));
    listeners.push_back(events.workspace.active.listen([](PHLWORKSPACE) {
        for (auto* c : g_controls) {
            if (c->m_hovered && !c->m_held)
                c->setHovered(false);
        }
        for (auto* p : g_stacks)
            p->leave();
    }));

    for (const auto& w : Desktop::windowState()->windows()) {
        if (validMapped(w))
            attach(w);
    }

    HyprlandAPI::reloadConfig();

    return {"modern", "Modern OS window frames", "modern-shell", "1.0"};
}

APICALL EXPORT void PLUGIN_EXIT() {
    listeners.clear();
    Later::clear();
    Present::clear();
    g_pEventLoopManager->removeTimer(rehover);
    rehover.reset();
    if (press.dragging && !press.tiled)
        g_layoutManager->endDragTarget();
    cursor("");
    g_pHyprRenderer->context().m_pass.removeAllOfType("CModernPass");
    Stack::clear();
    g_gutter = {};
    Draw::clearCache();
    for (auto& m : State::monitorState()->monitors())
        m->m_scheduledRecalc = true;
}
