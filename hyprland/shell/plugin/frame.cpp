// The two decorations: the title bar under the window, and the controls, focus
// halo, snap picker and tooltip over it. Sizes and timings are the prototype's.
#include "modern.hpp"
#include "paint.hpp"

#include <hyprland/src/Compositor.hpp>
#include <hyprland/src/desktop/state/FocusState.hpp>
#include <hyprland/src/layout/LayoutManager.hpp>
#include <hyprland/src/layout/target/Target.hpp>
#include <hyprland/src/ipc/s2/S2.hpp>
#include <hyprland/src/desktop/view/window/WindowMetadata.hpp>
#include <hyprland/src/desktop/view/window/WindowPresentation.hpp>
#include <hyprland/src/workspace/HLWorkspace.hpp>
#include <hyprland/src/managers/fullscreen/FullscreenController.hpp>
#include <hyprland/src/managers/eventLoop/EventLoopManager.hpp>
#include <hyprland/src/render/Renderer.hpp>
#include <hyprland/src/render/OpenGL.hpp>
#include <hyprland/src/render/decorations/DecorationPositioner.hpp>

#include <algorithm>
#include <cmath>
#include <functional>
#include <regex>

using namespace Render::GL;
using namespace std::chrono;
using namespace Paint;

namespace {
    const std::string ICON_GRID = R"(<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>)";
    const std::string ICON_MOVE    = R"(<path d="M12 2v20"/><path d="m15 19-3 3-3-3"/><path d="m19 9 3 3-3 3"/><path d="M2 12h20"/><path d="m5 9-3 3 3 3"/><path d="m9 5 3-3 3 3"/>)";
    const std::string ICON_DOWN    = R"(<path d="m6 9 6 6 6-6"/>)";
    const std::string ICON_MAX     = R"(<path d="M15 3h6v6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/><path d="M9 21H3v-6"/>)";
    const std::string ICON_RESTORE = R"(<path d="m14 10 7-7"/><path d="M20 10h-6V4"/><path d="m3 21 7-7"/><path d="M4 14h6v6"/>)";
    const std::string ICON_X       = R"(<path d="M18 6 6 18"/><path d="m6 6 12 12"/>)";
    const std::string ICON_RING    = R"(<path d="M21 9V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10c0 1.1.9 2 2 2h4"/><rect width="10" height="7" x="12" y="13" rx="2"/>)";
    const std::string ICON_TERMINAL = R"(<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>)";
    const std::string ICON_WINDOW  = R"(<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M10 4v4"/><path d="M2 8h20"/><path d="M6 4v4"/>)";

    // The corner of what sits inside the border. The window in use has a thicker
    // one over 1px, so a tighter corner within it.
    int cornerOf(const PHLWINDOW& window) {
        const auto& style = g_state.style;
        const bool  thick = style.borderWidth > 1 && Desktop::focusState()->window() == window && !isMaximized(window);
        return thick ? std::max(0, style.radius - style.borderWidth - 2) : style.inner();
    }

    Vector2D renderOffset(PHLWINDOW window) {
        Vector2D offset = window->presentation().floatingOffset();
        if (window->m_workspace && !(window->m_state & Desktop::View::WINDOW_STATE_PINNED))
            offset = offset + window->m_workspace->m_renderOffset->value();
        return offset;
    }

    bool isCovering(PHLWINDOW window) {
        return Fullscreen::controller()->isFullscreen(window, Fullscreen::FSMODE_FULLSCREEN);
    }

    // A tile with no room for a title bar and anything under it: a crowded desktop
    // on a small screen. Reserving room there would leave the window a negative
    // height, which no app can draw. Asked of the tile, not the window, so that
    // giving the room back cannot change the answer.
    bool tooShort(const PHLWINDOW& window) {
        const auto target = window->layoutTarget();
        return target && !target->floating() && !isMaximized(window) && target->position().h < 2 * TITLE_HEIGHT;
    }

    // The screen in miniature on a snap choice: taskbar along the top.
    CBox screenContent(const CBox& screen) {
        return {screen.x + 2, screen.y + 5, 37, 21};
    }

    void drawScreen(Render::CRenderContext& ctx, const CBox& screen, const CBox& region, bool hot, PHLMONITOR monitor, float a) {
        const auto& style = g_state.style;
        const int   s     = std::max(1.F, std::round(monitor->m_scale));
        Draw::outline(ctx, local(screen, monitor), hot ? Draw::alpha(style.accent, a) : Draw::alpha(style.text, 0.45F * a), s,
                      std::min(radiusSmall(), 3) * monitor->m_scale);
        Draw::rect(ctx, local({screen.x + 1, screen.y + 1, screen.w - 2, 3}, monitor), Draw::alpha(style.text, 0.2F * a));
        Draw::rect(ctx, local(region, monitor), hot ? Draw::alpha(style.accent, a) : Draw::alpha(style.text, 0.55F * a));
    }
}

bool drawsOwnHeader(PHLWINDOW window) {
    static std::string pattern;
    static std::regex  regex;
    if (pattern != g_state.merged) {
        pattern = g_state.merged;
        try {
            regex = std::regex(pattern.empty() ? "$^" : pattern);
        } catch (const std::regex_error&) { regex = std::regex("$^"); }
    }
    return std::regex_search(window->metadata().appID(), regex);
}

std::string addressOf(PHLWINDOW window) {
    return std::format("0x{:x}", reinterpret_cast<uintptr_t>(window.get()));
}

bool isMaximized(PHLWINDOW window) {
    return Fullscreen::controller()->isFullscreen(window, Fullscreen::FSMODE_MAXIMIZED);
}

bool hasTitleBar(PHLWINDOW window) {
    // A header for every app that draws none, as every window in the prototype has one. Real
    // fullscreen has no frame at all.
    return validMapped(window) && (!isCovering(window) || isMaximized(window)) && !drawsOwnHeader(window) && window->m_ruleApplicator->decorate().valueOrDefault() &&
        !tooShort(window);
}

bool resizable(PHLWINDOW window) {
    return validMapped(window) && isLoose(window) && !isMaximized(window) && !isCovering(window);
}

std::vector<std::pair<uint8_t, CBox>> resizeHandles(PHLWINDOW window) {
    using namespace Layout;
    // The console's strip is part of the window, as in the prototype.
    const CBox   f = outerBox(window);
    const double r = f.x + f.w, b = f.y + f.h;
    return {
        {CORNER_TOP, {f.x, f.y, f.w, 4}},
        {CORNER_TOPRIGHT, {r - 12, f.y, 12, 12}},
        {CORNER_RIGHT, {r - 4, f.y, 4, f.h}},
        {CORNER_BOTTOMRIGHT, {r - 12, b - 12, 12, 12}},
        {CORNER_BOTTOM, {f.x, b - 4, f.w, 4}},
        {CORNER_BOTTOMLEFT, {f.x, b - 12, 12, 12}},
        {CORNER_LEFT, {f.x, f.y, 4, f.h}},
        {CORNER_TOPLEFT, {f.x, f.y, 12, 12}},
    };
}

uint8_t handleAt(PHLWINDOW window, const Vector2D& pos) {
    if (!resizable(window))
        return 0;
    const auto handles = resizeHandles(window);
    for (auto it = handles.rbegin(); it != handles.rend(); ++it) {
        if (it->second.containsPoint(pos))
            return it->first;
    }
    return 0;
}

CBox outerBox(PHLWINDOW window) {
    CBox box = window->getWindowMainSurfaceBox();
    box.translate(renderOffset(window));
    if (hasTitleBar(window)) {
        box.y -= TITLE_HEIGHT;
        box.h += TITLE_HEIGHT;
    }
    const Vector2D console = consoleExtents(window);
    box.w += console.x;
    box.h += console.y;
    return box;
}

bool hasConsole(PHLWINDOW window) {
    // Dialogs are part of the window that asked.
    return validMapped(window) && (!isCovering(window) || isMaximized(window)) && !window->backend().traits().modal && !window->backend().parent() &&
        window->m_ruleApplicator->decorate().valueOrDefault() && !g_state.bare.contains(addressOf(window)) &&
        !g_state.faced.contains(addressOf(window)) && !tooShort(window);
}

Vector2D consoleExtents(PHLWINDOW window) {
    if (!hasConsole(window))
        return {};
    const auto found = g_state.consoles.find(addressOf(window));
    if (found == g_state.consoles.end())
        return {0.0, (double)STRIP_HEIGHT};
    if (found->second.inside())
        return {}; // the app keeps the room itself
    const double size = found->second.size;
    return found->second.side ? Vector2D{size, 0.0} : Vector2D{0.0, size};
}

CBox consoleBox(PHLWINDOW window) {
    const Vector2D taken = consoleExtents(window);
    const CBox     frame = outerBox(window);
    const double   top   = hasTitleBar(window) ? TITLE_HEIGHT : 0;
    if (const auto found = g_state.consoles.find(addressOf(window)); found != g_state.consoles.end() && found->second.inside()) {
        const double size = found->second.size, down = top + found->second.under;
        if (found->second.side)
            return {frame.x + frame.w - size, frame.y + down, size, frame.h - down};
        return {frame.x, frame.y + frame.h - size, frame.w, size};
    }
    if (taken.x > 0) {
        return {frame.x + frame.w - taken.x, frame.y + top, taken.x, frame.h - top};
    }
    return {frame.x, frame.y + frame.h - taken.y, frame.w, taken.y};
}

// ---------------------------------------------------------------- title bar

CBarDeco::CBarDeco(PHLWINDOW window) : IHyprWindowDecoration(window), m_window(window) {
    m_shownBar = hasTitleBar(window);
    g_bars.push_back(this);
}

CBarDeco::~CBarDeco() {
    std::erase(g_bars, this);
}

SDecorationPositioningInfo CBarDeco::getPositioningInfo() {
    SDecorationPositioningInfo info;
    info.policy         = m_shownBar ? DECORATION_POSITION_STICKY : DECORATION_POSITION_ABSOLUTE;
    info.edges          = DECORATION_EDGE_TOP;
    info.priority       = 10005; // inside the border
    info.reserved       = true;
    info.desiredExtents = {{0, m_shownBar ? TITLE_HEIGHT : 0}, {0, 0}};
    return info;
}

void CBarDeco::onPositioningReply(const SDecorationPositioningReply& reply) {}

void CBarDeco::reposition() {
    const auto window = m_window.lock();
    if (!validMapped(window))
        return;
    const bool wanted = hasTitleBar(window);
    if (wanted == m_shownBar)
        return;
    m_shownBar = wanted;
    g_pDecorationPositioner->repositionDeco(this);
    damageEntire();
}

void CBarDeco::draw(Render::CRenderContext& ctx, PHLMONITOR monitor, float const& a, const Render::SWindowRenderPresentation& presentation) {
    const auto window = m_window.lock();
    if (!validMapped(window))
        return;
    reposition();
    if (!m_shownBar || !hasTitleBar(window))
        return;

    CBox box = outerBox(window);
    box.expand(2).translate(-monitor->m_position);
    const float alpha = a;
    Render::IHyprRenderer::addPassElement(ctx, makeUnique<CPaint>([this, monitor, alpha](Render::CRenderContext& c) { render(c, monitor, alpha); }, box));
}

void CBarDeco::render(Render::CRenderContext& ctx, PHLMONITOR monitor, float a) {
    const auto window = m_window.lock();
    if (!validMapped(window))
        return;
    const auto&  style = g_state.style;
    const double s     = monitor->m_scale;
    const CBox   frame = outerBox(window);

    // Rounded, the fill carries on behind the surface's own rounded top corners.
    const int corner = cornerOf(window);
    Draw::rect(ctx, local({frame.x, frame.y, frame.w, TITLE_HEIGHT + 2.0 * corner}, monitor), Draw::alpha(style.surfaceAlt, a), corner * s);
    Draw::rect(ctx, local({frame.x, frame.y + TITLE_HEIGHT - 1, frame.w, 1}, monitor), Draw::alpha(style.border, a));

    // A floating window shows its app's icon; a tiled one only its name.
    const bool   floating = isLoose(window);
    const double start    = floating ? 40 : 12;
    if (floating) {
        const auto  found = g_state.looks.find(window->metadata().appID());
        const SLook look  = found != g_state.looks.end() ? found->second : SLook{ICON_WINDOW};
        Draw::rect(ctx, local({frame.x + 8, frame.y + 9, 24, 24}, monitor), Draw::alpha(look.color, a), radiusSmall() * s);
        Draw::icon(ctx, look.glyph.empty() ? ICON_WINDOW : look.glyph, localPoint({frame.x + 20, frame.y + 21}, monitor), 14, CHyprColor(1, 1, 1, 1), s, a);
    }

    // The title stops short of the controls in the middle.
    const double room = frame.w / 2 - 64 - start;
    if (room < 44)
        return;
    const auto& title = window->metadata().title();
    const auto  size  = Draw::textSize(title, 13, 600, s, room);
    const auto  at    = localPoint({frame.x + start, frame.y + 21.5}, monitor);
    Draw::text(ctx, title, {at.x, at.y - size.y / 2}, 13, 600, style.text, s, a, room);
}

eDecorationType CBarDeco::getDecorationType() {
    return DECORATION_CUSTOM;
}

void CBarDeco::updateWindow(PHLWINDOW window) {
    damageEntire();
}

void CBarDeco::damageEntire() {
    const auto window = m_window.lock();
    if (!validMapped(window))
        return;
    CBox box = outerBox(window);
    g_pHyprRenderer->damageBox(box.expand(4));
}

eDecorationLayer CBarDeco::getDecorationLayer() {
    return DECORATION_LAYER_UNDER;
}

uint64_t CBarDeco::getDecorationFlags() {
    return DECORATION_PART_OF_MAIN_WINDOW;
}

std::string CBarDeco::getDisplayName() {
    return "ModernBar";
}

// ------------------------------------------------------------------ console

CConsoleDeco::CConsoleDeco(PHLWINDOW window) : IHyprWindowDecoration(window), m_window(window) {
    m_reserved = consoleExtents(window);
    g_consoleDecos.push_back(this);
}

CConsoleDeco::~CConsoleDeco() {
    std::erase(g_consoleDecos, this);
}

SDecorationPositioningInfo CConsoleDeco::getPositioningInfo() {
    SDecorationPositioningInfo info;
    info.policy         = DECORATION_POSITION_STICKY;
    info.edges          = m_reserved.x > 0 ? DECORATION_EDGE_RIGHT : DECORATION_EDGE_BOTTOM;
    info.priority       = 10005; // inside the border
    info.reserved       = true;
    info.desiredExtents = {{0, 0}, {m_reserved.x, m_reserved.y}};
    return info;
}

void CConsoleDeco::onPositioningReply(const SDecorationPositioningReply& reply) {}

void CConsoleDeco::reposition() {
    const auto window = m_window.lock();
    if (!validMapped(window))
        return;
    const Vector2D wanted = consoleExtents(window);
    if (wanted == m_reserved)
        return;
    m_reserved = wanted;
    g_pDecorationPositioner->repositionDeco(this);
    damageEntire();
}

void CConsoleDeco::setState(bool hot, bool pressed) {
    if (hot == m_hot && pressed == m_pressed)
        return;
    m_hot     = hot;
    m_pressed = pressed;
    damageEntire();
}

void CConsoleDeco::keyed(bool on) {
    if (on == m_keyed)
        return;
    m_keyed = on;
    damageEntire();
}

void CConsoleDeco::draw(Render::CRenderContext& ctx, PHLMONITOR monitor, float const& a, const Render::SWindowRenderPresentation& presentation) {
    const auto window = m_window.lock();
    if (!validMapped(window))
        return;
    reposition();
    if (!hasConsole(window) || g_snapping)
        ;
    else if (g_state.consoles.contains(addressOf(window))) {
        // The shell draws the drawer: tell it where, as the window moves.
        const CBox box  = consoleBox(window);
        const auto told = std::format("console,{},{},{},{},{}", addressOf(window), (int)std::round(box.x), (int)std::round(box.y), (int)std::round(box.w), (int)std::round(box.h));
        if (told != m_told) {
            m_told = told;
            Later::run([told] { IPC::Socket2::sock()->postEvent(IPC::Socket2::SEvent{"modern", told}); });
        }
    } else
        m_told.clear();
    if (!hasConsole(window))
        return;

    CBox box = consoleBox(window);
    box.expand(2).translate(-monitor->m_position);
    const float alpha = a;
    Render::IHyprRenderer::addPassElement(ctx, makeUnique<CPaint>([this, monitor, alpha](Render::CRenderContext& c) { render(c, monitor, alpha); }, box));
}

void CConsoleDeco::render(Render::CRenderContext& ctx, PHLMONITOR monitor, float a) {
    const auto window = m_window.lock();
    if (!validMapped(window))
        return;
    const auto&  style  = g_state.style;
    const double s      = monitor->m_scale;
    const CBox   box    = consoleBox(window);
    const bool   opened = g_state.consoles.contains(addressOf(window));

    // Rounded, the fill carries on behind the surface's own corners.
    const int corner = cornerOf(window);
    Draw::rect(ctx, local({box.x, box.y - corner, box.w, box.h + corner}, monitor), Draw::alpha(style.surfaceAlt, a), corner * s);
    if (box.w < box.h && opened) {
        Draw::rect(ctx, local({box.x, box.y, 1, box.h}, monitor), Draw::alpha(style.border, a));
        return;
    }
    if (!opened && (m_hot || m_pressed))
        Draw::rect(ctx, local(box, monitor), Draw::alpha(style.textMuted, (m_pressed ? 0.14F : 0.08F) * a));
    Draw::rect(ctx, local({box.x, box.y, box.w, 1}, monitor), Draw::alpha(style.border, a));
    if (opened)
        return;

    const double middle = box.y + 13;
    Draw::icon(ctx, ICON_TERMINAL, localPoint({box.x + 17.5, middle}, monitor), 11, style.textMuted, s, a);

    // The shell's own windows share one app id: their titles name them.
    // Two of them are headed differently from their menu names, and the strip
    // goes by the header.
    const bool        ours  = window->metadata().appID() == "org.quickshell";
    const auto        found = g_state.names.find(window->metadata().appID());
    const std::string title = window->metadata().title();
    const std::string own   = title == "Email" ? "Mail" : title == "Podcast" ? "Podcasts" : title;
    const std::string name  = ours ? own : found != g_state.names.end() ? found->second : window->metadata().appID();
    double            x     = box.x + 29;
    const auto        write = [&](const std::string& text, int weight, const std::string& family) {
        const double room = box.x + box.w - 12 - x;
        if (room < 12)
            return;
        const auto size = Draw::textSize(text, 10, weight, s, room, family);
        const auto at   = localPoint({x, middle}, monitor);
        Draw::text(ctx, text, {at.x, at.y - size.y / 2}, 10, weight, style.textMuted, s, a, room, family);
        x += size.x / s;
    };
    // Pango trims the spaces at a run's ends: give the gaps their width.
    write("Press", 400, "");
    x += 3;
    write("Super+`", 600, style.mono);
    x += 3;
    write("to ask " + name + " something", 400, "");
    // The keyboard's ring, just inside, as round the prototype's other buttons.
    if (m_keyed)
        Draw::outline(ctx, local(box, monitor), Draw::alpha(style.accent, a), std::round(2 * s), corner * s);
}

eDecorationType CConsoleDeco::getDecorationType() {
    return DECORATION_CUSTOM;
}

void CConsoleDeco::updateWindow(PHLWINDOW window) {
    damageEntire();
}

void CConsoleDeco::damageEntire() {
    const auto window = m_window.lock();
    if (!validMapped(window))
        return;
    CBox box = outerBox(window);
    g_pHyprRenderer->damageBox(box.expand(4));
}

eDecorationLayer CConsoleDeco::getDecorationLayer() {
    return DECORATION_LAYER_UNDER;
}

uint64_t CConsoleDeco::getDecorationFlags() {
    return DECORATION_PART_OF_MAIN_WINDOW;
}

std::string CConsoleDeco::getDisplayName() {
    return "ModernConsole";
}

// ----------------------------------------------------------------- controls

CControlsDeco::CControlsDeco(PHLWINDOW window) : IHyprWindowDecoration(window), m_window(window) {
    m_tipTimer = makeShared<CEventLoopTimer>(
        std::nullopt,
        [this](SP<CEventLoopTimer>, void*) {
            if (m_hot == BTN_NONE || (m_hot == BTN_MAX && m_picker != PICKER_NONE))
                return;
            m_tip      = true;
            m_tipSince = steady_clock::now();
            damageEntire();
        },
        nullptr);
    m_waitTimer = makeShared<CEventLoopTimer>(
        std::nullopt,
        [this](SP<CEventLoopTimer>, void*) {
            if (m_picker != PICKER_WAIT)
                return;
            damageEntire();
            m_picker      = PICKER_GRID;
            m_pickerSince = steady_clock::now();
            m_tip         = false;
            damageEntire();
        },
        nullptr);
    m_closeTimer = makeShared<CEventLoopTimer>(std::nullopt, [this](SP<CEventLoopTimer>, void*) { closePicker(); }, nullptr);
    for (const auto& timer : {m_tipTimer, m_waitTimer, m_closeTimer})
        g_pEventLoopManager->addTimer(timer);
    g_controls.push_back(this);
}

CControlsDeco::~CControlsDeco() {
    for (const auto& timer : {m_tipTimer, m_waitTimer, m_closeTimer}) {
        timer->cancel();
        g_pEventLoopManager->removeTimer(timer);
    }
    std::erase(g_controls, this);
    g_pHyprRenderer->damageBox(m_damaged);
}

SDecorationPositioningInfo CControlsDeco::getPositioningInfo() {
    SDecorationPositioningInfo info;
    info.policy = DECORATION_POSITION_ABSOLUTE;
    return info;
}

void CControlsDeco::onPositioningReply(const SDecorationPositioningReply& reply) {}

eDecorationType CControlsDeco::getDecorationType() {
    return DECORATION_CUSTOM;
}

void CControlsDeco::updateWindow(PHLWINDOW window) {
    damageEntire();
}

eDecorationLayer CControlsDeco::getDecorationLayer() {
    return DECORATION_LAYER_OVER;
}

uint64_t CControlsDeco::getDecorationFlags() {
    return DECORATION_NON_SOLID;
}

std::string CControlsDeco::getDisplayName() {
    return "ModernControls";
}

bool CControlsDeco::usable() const {
    const auto window = m_window.lock();
    // The focus view's small windows ('r') are pictures to press: no controls, as the prototype's.
    return validMapped(window) && !window->isHidden() && !isCovering(window) && seatOf(window) != 'r' && window->m_ruleApplicator->decorate().valueOrDefault();
}

CBox CControlsDeco::groupBox() const {
    const auto window = m_window.lock();
    if (!window)
        return {};
    const CBox   frame = outerBox(window);
    // The grab handle and then each small button.
    const double width = 6 + 32 + (double)(buttons(0, 0).size() - 1) * 26;
    return {std::round(frame.x + (frame.w - width) / 2), frame.y + 6, width, 30};
}

std::vector<std::pair<eButton, CBox>> CControlsDeco::buttons() const {
    const CBox group = groupBox();
    return buttons(group.x + 3, group.y + 3);
}

std::vector<std::pair<eButton, CBox>> CControlsDeco::buttons(double x, double y) const {
    const auto window = m_window.lock();
    if (!window)
        return {};
    const char                            seat = seatOf(window);
    std::vector<std::pair<eButton, CBox>> out;
    out.emplace_back(BTN_GRAB, CBox{x, y, 32, 24});
    x += 34;
    // The focus view keeps every window in sight: nothing on it hides one.
    if (seat == 's') {
        out.emplace_back(BTN_RING, CBox{x, y, 24, 24});
        x += 26;
    } else if (!seat) {
        out.emplace_back(BTN_MIN, CBox{x, y, 24, 24});
        x += 26;
    }
    if (isLoose(window)) {
        out.emplace_back(BTN_MAX, CBox{x, y, 24, 24});
        x += 26;
    }
    out.emplace_back(BTN_CLOSE, CBox{x, y, 24, 24});
    return out;
}

int CControlsDeco::buttonAt(const Vector2D& pos) const {
    if (!m_shown || !usable())
        return BTN_NONE;
    for (const auto& [button, box] : buttons()) {
        if (box.containsPoint(pos))
            return button;
    }
    return BTN_NONE;
}

CBox CControlsDeco::pickerBox() const {
    const auto window = m_window.lock();
    if (!window || m_picker == PICKER_NONE)
        return {};
    const CBox   group   = groupBox();
    const double width   = m_picker == PICKER_WAIT ? 66 : 178;
    const double height  = m_picker == PICKER_WAIT ? 52 : 136;
    const auto   monitor = window->m_monitor.lock();
    // Both open on the side the picker itself fits.
    const bool above = monitor && group.y + group.h + 4 + 136 > monitor->m_position.y + monitor->m_size.y - 8;
    return {std::round(group.x + group.w / 2 - width / 2), above ? group.y - 4 - height : group.y + group.h + 4, width, height};
}

bool CControlsDeco::overPicker(const Vector2D& pos) const {
    return m_picker != PICKER_NONE && pickerBox().containsPoint(pos);
}

// Cells run left to right, top to bottom: a map of the screen.
static CBox cellBox(const CBox& panel, int i) {
    return {panel.x + 6 + (i % 3) * 56, panel.y + 6 + (i / 3) * 42, 54, 40};
}

int CControlsDeco::cellAt(const Vector2D& pos) const {
    if (m_picker != PICKER_GRID)
        return -1;
    const CBox panel = pickerBox();
    for (int i = 0; i < 9; i++) {
        if (cellBox(panel, i).containsPoint(pos))
            return i;
    }
    return -1;
}

std::string CControlsDeco::tipText() const {
    const auto window = m_window.lock();
    if (!window)
        return "";
    switch (m_hot) {
        case BTN_RING: return "Send to the ring";
        case BTN_GRAB: return isLoose(window) ? "Return to tiling, or drag to move it" : "Float this window, or drag to move it";
        case BTN_MIN: return "Minimize";
        case BTN_MAX: return isMaximized(window) ? "Restore / Snap" : "Maximize / Snap";
        case BTN_CLOSE: return "Close";
        default: return "";
    }
}

CBox CControlsDeco::tipBox() const {
    const auto window = m_window.lock();
    if (!m_tip || !window || !window->m_monitor)
        return {};
    const auto monitor = window->m_monitor.lock();
    CBox       anchor;
    for (const auto& [button, box] : buttons()) {
        if (button == m_hot)
            anchor = box;
    }
    const double width  = std::ceil(Draw::textSize(tipText(), 11, 400, monitor->m_scale).x / monitor->m_scale) + 18;
    const double height = 24;
    const double right  = monitor->m_position.x + monitor->m_size.x - 8;
    const double x      = std::max(monitor->m_position.x + 8.0, std::min(anchor.x + anchor.w / 2 - width / 2, right - width));
    const bool   above  = m_picker != PICKER_NONE || anchor.y + anchor.h + 6 + height > monitor->m_position.y + monitor->m_size.y - 8;
    return {std::round(x), above ? anchor.y - 6 - height : anchor.y + anchor.h + 6, width, height};
}

CBox CControlsDeco::extents() const {
    const auto window = m_window.lock();
    if (!validMapped(window))
        return {};
    CBox box = outerBox(window);
    box.expand(window->presentation().borderSize() + 6);
    if (g_gutter.first.lock() == window && g_gutter.line.w > 0) {
        CBox line = g_gutter.line;
        box       = unite(box, line.expand(2));
    }
    CBox group = groupBox();
    box        = unite(box, group.expand(4));
    if (m_picker != PICKER_NONE) {
        CBox picker = pickerBox();
        box         = unite(box, picker.expand(20));
    }
    if (m_tip) {
        CBox tip = tipBox();
        box      = unite(box, tip.expand(4));
    }
    return box;
}

void CControlsDeco::damageEntire() {
    const CBox box = extents();
    g_pHyprRenderer->damageBox(box);
    // What was there a moment ago, such as a tooltip now gone.
    g_pHyprRenderer->damageBox(m_damaged);
    m_damaged = box;
}

float CControlsDeco::reveal() const {
    const float target = m_shown ? 1 : 0;
    return m_from + (target - m_from) * ease(since(m_since) / (m_shown ? 240 : 160));
}

void CControlsDeco::show(bool shown) {
    if (shown == m_shown)
        return;
    m_from  = reveal();
    m_shown = shown;
    m_since = steady_clock::now();
    damageEntire();
}

bool CControlsDeco::animating() const {
    if (since(m_since) < (m_shown ? 240 : 160) + 20)
        return true;
    return (m_tip && since(m_tipSince) < 180) || m_picker == PICKER_WAIT || (m_picker == PICKER_GRID && since(m_pickerSince) < 400);
}

void CControlsDeco::nextFrame() {
    Later::run([this] {
        if (std::ranges::find(g_controls, this) != g_controls.end())
            damageEntire();
    });
}

void CControlsDeco::setEdge(uint8_t edge) {
    if (edge != m_edge) {
        m_edge = edge;
        damageEntire();
    }
}

void CControlsDeco::setHovered(bool hovered) {
    if (hovered != m_hovered) {
        m_hovered = hovered;
        damageEntire();
    }
    if (hovered || m_held) {
        show(true);
        return;
    }
    show(false);
    m_hot = BTN_NONE;
    m_tip = false;
    m_tipTimer->updateTimeout(std::nullopt);
    closePicker();
}

void CControlsDeco::hideTip() {
    m_tip = false;
    m_tipTimer->updateTimeout(std::nullopt);
    damageEntire();
}

void CControlsDeco::closePicker() {
    m_waitTimer->updateTimeout(std::nullopt);
    m_closeTimer->updateTimeout(std::nullopt);
    m_inPicker = false;
    if (m_picker == PICKER_NONE)
        return;
    damageEntire();
    m_picker = PICKER_NONE;
    m_cell   = -1;
    damageEntire();
}

void CControlsDeco::keyed(int button) {
    setHovered(button != BTN_NONE);
    m_hot = button;
    m_tip = false;
    m_tipTimer->updateTimeout(button == BTN_NONE ? std::nullopt : std::optional<Time::steady_dur>(milliseconds(0)));
    damageEntire();
}

void CControlsDeco::pointerAt(const Vector2D& pos) {
    const int hot = buttonAt(pos);
    if (hot != m_hot) {
        const int before = m_hot;
        m_hot            = hot;
        m_tip            = false;
        m_tipTimer->updateTimeout(hot == BTN_NONE ? std::nullopt : std::optional<Time::steady_dur>(milliseconds(350)));
        if (hot == BTN_MAX && m_picker == PICKER_NONE) {
            m_picker      = PICKER_WAIT;
            m_pickerSince = steady_clock::now();
            // A hover delay, not motion: it stays when motion is off.
            m_waitTimer->updateTimeout(milliseconds((int)(800 * (g_state.style.speed > 0 ? g_state.style.speed : 1))));
        } else if (before == BTN_MAX && m_picker == PICKER_WAIT)
            closePicker();
        damageEntire();
    }

    if (m_picker == PICKER_GRID) {
        if (overPicker(pos)) {
            m_inPicker = true;
            m_closeTimer->updateTimeout(std::nullopt);
        } else if (m_inPicker) {
            m_inPicker = false;
            m_closeTimer->updateTimeout(milliseconds(50));
        }
    }

    const int cell = cellAt(pos);
    if (cell != m_cell) {
        m_cell = cell;
        damageEntire();
    }
}

void CControlsDeco::draw(Render::CRenderContext& ctx, PHLMONITOR monitor, float const& a, const Render::SWindowRenderPresentation& presentation) {
    if (g_snapping || !usable())
        return;
    CBox box = extents();
    box.translate(-monitor->m_position);
    const float alpha = a;
    Render::IHyprRenderer::addPassElement(ctx, makeUnique<CPaint>([this, monitor, alpha](Render::CRenderContext& c) { render(c, monitor, alpha); }, box));
}

void CControlsDeco::render(Render::CRenderContext& ctx, PHLMONITOR monitor, float a) {
    const auto window = m_window.lock();
    if (!validMapped(window))
        return;
    const auto&  style  = g_state.style;
    const double s      = monitor->m_scale;
    const int    line   = std::max(1.0, std::round(s));
    const int    border = window->presentation().borderSize();
    const CBox   frame  = outerBox(window);

    // Focus halo, or the lighter border a window under the pointer gets.
    if (!isMaximized(window)) {
        CBox rim = frame;
        rim.expand(border);
        if (Desktop::focusState()->window() == window) {
            // A border over 1px is 2px thicker on the window in use, inwards.
            if (border > 1)
                Draw::outline(ctx, local(rim, monitor), Draw::alpha(style.accent, a), std::round((border + 2) * s), style.radius * s);
            Draw::outline(ctx, local(rim.expand(2), monitor), Draw::alpha(style.accent, 0.18F * a), std::round(2 * s),
                          style.radius ? (style.radius + 2) * s : 0);
        } else if (m_hovered && border > 0)
            Draw::outline(ctx, local(rim, monitor), Draw::alpha(style.textMuted, a), std::round(border * s), style.radius * s);
    }

    if (g_gutter.first.lock() == window && g_gutter.line.w > 0) {
        const double t = since(g_gutter.since);
        const float  o = g_gutter.shown ? std::min(1.0, t / 150) : std::max(0.0, 1 - t / 150);
        if (o > 0.01F)
            Draw::rect(ctx, local(g_gutter.line, monitor), Draw::alpha(style.accent, o * a));
        if (t < 170)
            nextFrame();
    }

    if (m_edge && resizable(window)) {
        for (const auto& [edge, box] : resizeHandles(window)) {
            if (edge == m_edge)
                Draw::rect(ctx, local(box, monitor), Draw::alpha(style.accent, 0.18F * a));
        }
    }

    const float shown = reveal();
    if (shown > 0.01F) {
        const float  o  = shown * a;
        const double dy = -3 * (1 - shown);
        CBox         group = groupBox();
        group.y += dy;
        Draw::rect(ctx, local(group, monitor), Draw::alpha(style.elevated, o), style.radius * s);
        Draw::outline(ctx, local(group, monitor), Draw::alpha(style.chrome, o), line, style.radius * s);

        for (auto [button, box] : buttons()) {
            box.y += dy;
            const bool hot     = m_hot == button;
            const bool pressed = hot && m_pressed == button;
            const bool danger  = button == BTN_CLOSE;
            if (hot) {
                const CHyprColor wash = danger ? Draw::alpha(style.danger, pressed ? 0.28F : 0.18F) : Draw::alpha(style.text, pressed ? 0.21F : 0.13F);
                Draw::rect(ctx, local(box, monitor), Draw::alpha(wash, o), radiusSmall() * s);
            }
            const CHyprColor  color  = !hot ? style.textMuted : danger ? style.danger : style.text;
            const std::string glyph  = button == BTN_GRAB ? (isLoose(window) ? ICON_GRID : ICON_MOVE) :
                 button == BTN_RING                       ? ICON_RING :
                 button == BTN_MIN                        ? ICON_DOWN :
                 button == BTN_MAX                        ? (isMaximized(window) ? ICON_RESTORE : ICON_MAX) :
                                                            ICON_X;
            const double      size   = button == BTN_MIN || button == BTN_CLOSE ? 15 : 13;
            Draw::icon(ctx, glyph, localPoint({box.x + box.w / 2, box.y + box.h / 2}, monitor), size, color, s, o);
            // The keyboard's ring, just inside the button.
            if (hot && g_chrome.on && !g_chrome.stack)
                Draw::outline(ctx, local(box, monitor), Draw::alpha(style.accent, o), line, radiusSmall() * s);
        }
    }

    if (m_picker != PICKER_NONE)
        drawPicker(ctx, monitor, a);

    if (m_tip && m_hot != BTN_NONE) {
        const CBox tip = tipBox();
        const auto text = tipText();
        const float o = a * std::clamp(since(m_tipSince) / 160, 0.0, 1.0);
        Draw::rect(ctx, local(tip, monitor), Draw::alpha(style.elevated, o), radiusSmall() * s);
        Draw::outline(ctx, local(tip, monitor), Draw::alpha(Draw::mix(style.chrome, style.text, 0.12F), o), line, radiusSmall() * s);
        const auto size = Draw::textSize(text, 11, 400, s);
        const auto at   = localPoint({tip.x + 9, tip.y + tip.h / 2}, monitor);
        Draw::text(ctx, text, {at.x, at.y - size.y / 2}, 11, 400, style.text, s, o);
    }

    if (animating())
        nextFrame();
}

void CControlsDeco::drawPicker(Render::CRenderContext& ctx, PHLMONITOR monitor, float a) {
    const auto&  style = g_state.style;
    const double s     = monitor->m_scale;
    const int    line  = std::max(1.0, std::round(s));

    // It fades and rises into place.
    const double t    = since(m_pickerSince);
    const float  o    = a * std::clamp((t - 83) / 83, 0.0, 1.0);
    const double rise = 12 * (1 - ease(t / 367));
    CBox         panel = pickerBox();
    panel.y += rise;

    shadow(ctx, panel, monitor, o);
    Draw::rect(ctx, local(panel, monitor), Draw::alpha(style.elevated, o), radiusSmall() * s);
    Draw::outline(ctx, local(panel, monitor), Draw::alpha(style.chrome, o), line, radiusSmall() * s);

    if (m_picker == PICKER_WAIT) {
        const CBox screen  = {panel.x + 13, panel.y + 12, 41, 28};
        const CBox content = screenContent(screen);
        // A quarter does one lap of the screen.
        static const Vector2D STOPS[] = {{0, 0}, {19, 0}, {19, 11}, {0, 11}, {0, 0}};
        const double          lap     = std::fmod(t, 800) / 200;
        const int             leg     = std::min((int)lap, 3);
        const Vector2D        at      = STOPS[leg] + (STOPS[leg + 1] - STOPS[leg]) * ease(lap - leg);
        drawScreen(ctx, screen, {content.x + at.x, content.y + at.y, 18, 10}, false, monitor, o);
        Draw::rect(ctx, local({content.x + at.x, content.y + at.y, 18, 10}, monitor), Draw::alpha(style.accent, o));
        return;
    }

    for (int i = 0; i < 9; i++) {
        const CBox cell = cellBox(panel, i);
        const bool hot  = m_cell == i;
        if (hot) {
            Draw::rect(ctx, local(cell, monitor), Draw::alpha(style.accent, (m_pressed == BTN_NONE ? 0.18F : 0.18F) * o), radiusSmall() * s);
            Draw::outline(ctx, local(cell, monitor), Draw::alpha(style.accent, o), line, radiusSmall() * s);
        }
        const CBox   screen  = {cell.x + 6, cell.y + 6, 41, 28};
        const CBox   content = screenContent(screen);
        const int    column = i % 3, row = i / 3;
        const CBox   region = {content.x + (column == 2 ? 19 : 0), content.y + (row == 2 ? 11 : 0), column == 1 ? 37.0 : 18.0, row == 1 ? 21.0 : 10.0};
        drawScreen(ctx, screen, region, hot, monitor, o);
    }
}
