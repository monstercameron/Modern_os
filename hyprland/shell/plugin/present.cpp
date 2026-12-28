// Windows the focus view shows in its ring. The patched Hyprland draws such a
// window scaled into a box given for it; this carries it there and back, over
// the view's tween. On a stock Hyprland there is nothing here and the shell
// draws pictures of the windows instead.
#include "modern.hpp"

#ifdef HYPRLAND_WINDOW_PRESENTATION

#include <hyprland/src/desktop/state/WindowState.hpp>
#include <hyprland/src/managers/eventLoop/EventLoopManager.hpp>
#include <hyprland/src/render/Renderer.hpp>

extern "C" {
#include <lua.h>
#include <lauxlib.h>
}

using namespace std::chrono;

namespace {
    struct SMove {
        PHLWINDOWREF             window;
        CBox                     from, to;
        Vector2D                 laidFrom, laidTo; // the size it is laid out at, at either end
        steady_clock::time_point since;
        double                   ms    = 0;
        bool                     leave = false; // back to being drawn where it is
    };

    std::vector<SMove>  moves;
    SP<CEventLoopTimer> ticker;

    // cubic-bezier(0.1, 0.9, 0.2, 1)
    double eased(double at) {
        const auto curve = [](double a, double b, double t) { return 3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t; };
        double     low = 0, high = 1;
        for (int i = 0; i < 24; ++i) {
            const double mid = (low + high) / 2;
            (curve(0.1, 0.2, mid) < at ? low : high) = mid;
        }
        return curve(0.9, 1.0, low);
    }

    void damage(const CBox& box) {
        g_pHyprRenderer->damageBox(box.copy().expand(2));
    }

    CBox frameOf(const PHLWINDOW& window, Desktop::View::IGeometric::eGeometricValueType when) {
        CBox box = window->geometricBox(when);
        box.addExtents(window->getWindowExtentsUnified(Desktop::View::RESERVED_EXTENTS));
        return box;
    }

    void tick() {
        const auto now = steady_clock::now();
        std::erase_if(moves, [&](const SMove& move) {
            const auto window = move.window.lock();
            if (!window || !window->m_presented)
                return true;
            const double at = move.ms > 0 ? std::min(1.0, duration<double, std::milli>(now - move.since).count() / move.ms) : 1.0;
            damage(window->m_presented->box);
            if (at >= 1 && move.leave) {
                window->m_presented.reset();
                g_pHyprRenderer->damageWindow(window);
                return true;
            }
            // As in the prototype: the middle of the box moves evenly and, apart from
            // that, so do the size the window is laid out at and the scale it is shown
            // at. So on its way it swells past the straight line between the two.
            const double k       = eased(at);
            const auto   between = [k](double a, double b) { return a + (b - a) * k; };
            const double w       = between(move.laidFrom.x, move.laidTo.x) * between(move.from.w / move.laidFrom.x, move.to.w / move.laidTo.x);
            const double h       = between(move.laidFrom.y, move.laidTo.y) * between(move.from.h / move.laidFrom.y, move.to.h / move.laidTo.y);
            const double x       = between(move.from.x + move.from.w / 2, move.to.x + move.to.w / 2);
            const double y       = between(move.from.y + move.from.h / 2, move.to.y + move.to.h / 2);
            window->m_presented->box = CBox{x - w / 2, y - h / 2, w, h};
            damage(window->m_presented->box);
            return at >= 1;
        });
        ticker->updateTimeout(moves.empty() ? std::nullopt : std::optional<Time::steady_dur>(milliseconds(8)));
    }

    // `laid`: the size the window is laid out at when it arrives.
    void carry(const PHLWINDOW& window, const CBox& to, Vector2D laid, double ms, bool leave) {
        std::erase_if(moves, [&](const SMove& move) { return move.window.lock() == window; });
        const CBox real = frameOf(window, Desktop::View::IGeometric::GEOMETRIC_CURRENT);
        const CBox from = window->m_presented ? window->m_presented->box : real;
        g_pHyprRenderer->damageWindow(window);
        // On its way out it comes over whatever floats.
        window->m_presented = Desktop::View::CWindow::SPresentation{.box = from, .front = leave};
        damage(from);
        const auto size = [](double w, double h) { return Vector2D{std::max(w, 1.0), std::max(h, 1.0)}; };
        moves.push_back({window, from, to, size(real.w, real.h), size(laid.x, laid.y), steady_clock::now(), ms, leave});
        tick();
    }

    PHLWINDOW find(const std::string& address) {
        for (const auto& window : Desktop::windowState()->windows()) {
            if (addressOf(window) == address && validMapped(window))
                return window;
        }
        return nullptr;
    }

    // present(address, x, y, w, h, ms, lw, lh): its frame, lw by lh, fills this box,
    // in layout pixels.
    int luaPresent(lua_State* L) {
        const auto window = find(luaL_checkstring(L, 1));
        if (!window)
            return 0;
        const CBox to{luaL_checknumber(L, 2), luaL_checknumber(L, 3), luaL_checknumber(L, 4), luaL_checknumber(L, 5)};
        const auto now = frameOf(window, Desktop::View::IGeometric::GEOMETRIC_CURRENT);
        carry(window, to, {luaL_optnumber(L, 7, now.w), luaL_optnumber(L, 8, now.h)}, luaL_optnumber(L, 6, 0), false);
        return 0;
    }

    // unpresent(address, ms): back to where the window is going.
    int luaUnpresent(lua_State* L) {
        const auto window = find(luaL_checkstring(L, 1));
        if (window && window->m_presented) {
            const auto goal = frameOf(window, Desktop::View::IGeometric::GEOMETRIC_GOAL);
            carry(window, goal, {goal.w, goal.h}, luaL_optnumber(L, 2, 0), true);
        }
        return 0;
    }
}

void Present::init() {
    ticker = makeShared<CEventLoopTimer>(std::nullopt, [](SP<CEventLoopTimer>, void*) { tick(); }, nullptr);
    g_pEventLoopManager->addTimer(ticker);
    HyprlandAPI::addLuaFunction(PHANDLE, "modern", "present", ::luaPresent);
    HyprlandAPI::addLuaFunction(PHANDLE, "modern", "unpresent", ::luaUnpresent);
}

void Present::settle(PHLWINDOW window, double scale, double ms) {
    if (!ticker || !validMapped(window) || window->m_presented)
        return;
    const CBox goal = frameOf(window, Desktop::View::IGeometric::GEOMETRIC_GOAL);
    const CBox from = CBox{goal.middle() - goal.size() * scale / 2, goal.size() * scale};
    g_pHyprRenderer->damageWindow(window);
    window->m_presented = Desktop::View::CWindow::SPresentation{.box = from, .front = false};
    damage(from);
    moves.push_back({window, from, goal, goal.size(), goal.size(), steady_clock::now(), ms, true});
    tick();
}

double Present::scaleOf(PHLWINDOW window) {
    if (!window->m_presented)
        return 1;
    const CBox real = frameOf(window, Desktop::View::IGeometric::GEOMETRIC_CURRENT);
    return real.w > 0 ? window->m_presented->box.w / real.w : 1;
}

void Present::clear() {
    moves.clear();
    for (const auto& window : Desktop::windowState()->windows()) {
        if (window->m_presented) {
            damage(window->m_presented->box);
            window->m_presented.reset();
        }
    }
    if (ticker)
        g_pEventLoopManager->removeTimer(ticker);
    ticker.reset();
}

#else

void   Present::init() {}
void   Present::clear() {}
void   Present::settle(PHLWINDOW, double, double) {}
double Present::scaleOf(PHLWINDOW) {
    return 1;
}

#endif
