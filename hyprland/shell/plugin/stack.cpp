// The pill on a stacked window, and the transitions of a stack: another window
// coming up, one stacked onto another, the pill arriving and leaving. Sizes and
// timings are the prototype's StackStrip and stackMotion.
#include "modern.hpp"
#include "paint.hpp"

#include <hyprland/src/desktop/view/Group.hpp>
#include <hyprland/src/desktop/view/window/WindowGroupMembership.hpp>
#include <hyprland/src/desktop/view/window/WindowMetadata.hpp>
#include <hyprland/src/managers/eventLoop/EventLoopManager.hpp>
#include <hyprland/src/managers/fullscreen/FullscreenController.hpp>
#include <hyprland/src/render/Framebuffer.hpp>
#include <hyprland/src/render/OpenGL.hpp>

#include <algorithm>
#include <cmath>
#include <map>

using namespace Render::GL;
using namespace std::chrono;
using namespace Paint;

namespace {
    const std::string ICON_NEXT  = R"(<path d="m6 9 6 6 6-6"/>)";
    const std::string ICON_SPLIT = R"(<path d="M8 19H5c-1 0-2-1-2-2V7c0-1 1-2 2-2h3"/><path d="M16 5h3c1 0 2 1 2 2v10c0 1-1 2-2 2h-3"/><line x1="12" x2="12" y1="4" y2="20"/>)";

    constexpr double WIDTH = 20, BUTTON = 20, PIP = 12, PAD = 2, INSET = 12;

    // What each stack was showing when last drawn.
    struct SRecord {
        uintptr_t                current = 0;
        size_t                   size    = 0;
        int                      index   = 0;
        CBox                     pill;
        steady_clock::time_point born;
    };
    std::map<uintptr_t, SRecord> records;

    // A picture of a window: the whole monitor, and where the window's content is.
    struct SShot {
        SP<Render::IFramebuffer> fb;
        CBox                     body;
        uintptr_t                window = 0;
        steady_clock::time_point at;
    };
    SShot before; // taken just before a stack changes

    struct SEffect {
        bool                     stack = false;
        int                      dir = 1, from = 0, to = 0;
        steady_clock::time_point since;
        SShot                    old, fresh;
    };
    std::map<uintptr_t, SEffect> effects;

    // The pill of a stack that is gone, fading where it was.
    struct SGhost {
        CBox                     box;
        size_t                   size  = 0;
        int                      index = 0;
        steady_clock::time_point since;
    } ghost;

    int  hint = 0;

    CBox bodyBox(PHLWINDOW window) {
        CBox box = outerBox(window);
        if (hasTitleBar(window)) {
            box.y += TITLE_HEIGHT;
            box.h -= TITLE_HEIGHT;
        }
        return box;
    }

    SShot picture(PHLWINDOW window) {
        SShot shot;
        if (!validMapped(window))
            return shot;
        g_snapping = true;
        shot.fb    = g_pHyprRenderer->makeSnapshotFB(window);
        g_snapping = false;
        shot.body  = bodyBox(window);
        shot.window = (uintptr_t)window.get();
        shot.at     = steady_clock::now();
        return shot;
    }

    // Draws a picture's content, moved and scaled about its middle, kept inside `clip`.
    void show(Render::CRenderContext& ctx, PHLMONITOR monitor, const SShot& shot, const CBox& clip, double dy, double scale, float a) {
        if (!shot.fb || !shot.fb->isAllocated() || a <= 0.004F)
            return;
        const double   s      = monitor->m_scale;
        const Vector2D centre = localPoint({shot.body.x + shot.body.w / 2, shot.body.y + shot.body.h / 2}, monitor);
        const CBox     full   = {centre.x * (1 - scale), centre.y * (1 - scale) + dy * s, shot.fb->m_size.x * scale, shot.fb->m_size.y * scale};
        CHyprOpenGLImpl::STextureRenderData data;
        data.a          = a;
        data.clipRegion = CRegion{local(clip, monitor)};
        g_pHyprOpenGL->renderTexture(ctx, shot.fb->getTexture(), full, data);
    }

    double dotsHeight(size_t size, double frameHeight) {
        const double fits = std::max(PIP, frameHeight - 16 - 2 * PAD - 2 * BUTTON);
        return std::min({std::max(PIP, size * PIP), 96.0, fits});
    }

    // How far the dots are scrolled, to keep the one showing in view.
    double dotsScroll(size_t size, int index, double height) {
        return std::clamp(index * PIP - (height - PIP) / 2, 0.0, std::max(0.0, size * PIP - height));
    }

    CBox pillBox(const CBox& frame, size_t size) {
        const double height = 2 * PAD + 2 * BUTTON + dotsHeight(size, frame.h);
        return {std::round(frame.x + frame.w - INSET - WIDTH), std::round(frame.y + (frame.h - height) / 2), WIDTH, height};
    }

    void round(Render::CRenderContext& ctx, PHLMONITOR monitor, const CBox& box, const CHyprColor& color) {
        Draw::rect(ctx, local(box, monitor), color, std::floor(std::min(box.w, box.h) / 2 * monitor->m_scale));
    }

    // The pill itself. `grown` is how far it has opened from around the dots to around everything.
    void pill(Render::CRenderContext& ctx, PHLMONITOR monitor, const CBox& box, float grown, float a) {
        const auto&  style = g_state.style;
        const double s     = monitor->m_scale;
        const int    line  = std::max(1.0, std::round(s));
        const double ix = 4 * (1 - grown), iy = 18 * (1 - grown);
        const CBox   back    = {box.x + ix, box.y + iy, box.w - 2 * ix, box.h - 2 * iy};
        const float  opacity = a * (0.8F + 0.2F * grown);
        const int    radius  = std::floor(std::min(back.w, back.h) / 2 * s);
        CBox         shade   = back;
        shade.translate({0, 1}).expand(1);
        round(ctx, monitor, shade, CHyprColor(0, 0, 0, 0.12F * opacity));
        Draw::rect(ctx, local(back, monitor), Draw::alpha(style.elevated, 0.88F * opacity), radius);
        Draw::outline(ctx, local(back, monitor), Draw::alpha(Draw::mix(style.chrome, style.text, 0.12F), opacity), line, radius);
    }
}

namespace Stack {
    void snapshot(PHLWINDOW window) {
        before = picture(window);
    }

    void step(int by) {
        hint = by > 0 ? 1 : by < 0 ? -1 : 0;
    }

    void clear() {
        records.clear();
        effects.clear();
        before = {};
        ghost = {};
    }
}

CStackDeco::CStackDeco(PHLWINDOW window) : IHyprWindowDecoration(window), m_window(window) {
    m_tipTimer = makeShared<CEventLoopTimer>(
        std::nullopt,
        [this](SP<CEventLoopTimer>, void*) {
            if (m_hot == HIT_NONE || m_hot == HIT_IN)
                return;
            m_tip      = true;
            m_tipSince = steady_clock::now();
            damageEntire();
        },
        nullptr);
    g_pEventLoopManager->addTimer(m_tipTimer);
    g_stacks.push_back(this);
}

CStackDeco::~CStackDeco() {
    m_tipTimer->cancel();
    g_pEventLoopManager->removeTimer(m_tipTimer);
    std::erase(g_stacks, this);
    g_pHyprRenderer->damageBox(m_damaged);
}

SDecorationPositioningInfo CStackDeco::getPositioningInfo() {
    SDecorationPositioningInfo info;
    info.policy = DECORATION_POSITION_ABSOLUTE;
    return info;
}

void            CStackDeco::onPositioningReply(const SDecorationPositioningReply& reply) {}

eDecorationType CStackDeco::getDecorationType() {
    return DECORATION_CUSTOM;
}

void CStackDeco::updateWindow(PHLWINDOW window) {
    damageEntire();
}

eDecorationLayer CStackDeco::getDecorationLayer() {
    return DECORATION_LAYER_OVER;
}

uint64_t CStackDeco::getDecorationFlags() {
    return DECORATION_NON_SOLID;
}

std::string CStackDeco::getDisplayName() {
    return "ModernStack";
}

// Only a tiled window that is not maximized shows its stack.
bool CStackDeco::stacked() const {
    const auto window = m_window.lock();
    // A small window of the focus view has no rail: its name strip counts the stack.
    if (!validMapped(window) || window->isHidden() || seatOf(window) == 'r' || isLoose(window) || isMaximized(window) ||
        Fullscreen::controller()->isFullscreen(window, Fullscreen::FSMODE_FULLSCREEN))
        return false;
    const auto group = window->grouping().group();
    return group && group->size() > 1 && group->current() == window;
}

CBox CStackDeco::box() const {
    const auto window = m_window.lock();
    if (!stacked())
        return {};
    return pillBox(outerBox(window), window->grouping().group()->size());
}

// Where the dots are scrolled to: the one showing, then whatever the wheel added.
double CStackDeco::scrolled(size_t size, int index, double height) const {
    const double wheel = index == m_wheelAt ? m_wheel : 0;
    return std::clamp(dotsScroll(size, index, height) + wheel, 0.0, std::max(0.0, size * PIP - height));
}

bool CStackDeco::wheel(double delta) {
    const CBox pill = box();
    if (pill.w <= 0)
        return false;
    const auto   group = m_window.lock()->grouping().group();
    const double dots  = pill.h - 2 * PAD - 2 * BUTTON;
    if (group->size() * PIP <= dots)
        return false;
    const int    index = group->getCurrentIdx();
    const double base  = dotsScroll(group->size(), index, dots);
    m_wheel            = std::clamp(scrolled(group->size(), index, dots) + delta, 0.0, group->size() * PIP - dots) - base;
    m_wheelAt          = index;
    damageEntire();
    return true;
}

void CStackDeco::keyed(int hot) {
    if (hot == HIT_NONE) {
        leave();
        return;
    }
    // A dot out of view is scrolled to.
    const CBox pill = box();
    if (hot >= 0 && pill.w > 0) {
        const auto   group = m_window.lock()->grouping().group();
        const double dots  = pill.h - 2 * PAD - 2 * BUTTON;
        const double top   = scrolled(group->size(), group->getCurrentIdx(), dots);
        if (hot * PIP < top)
            wheel(hot * PIP - top);
        else if ((hot + 1) * PIP > top + dots)
            wheel((hot + 1) * PIP - top - dots);
    }
    m_hot    = hot;
    m_fading = false;
    m_tip    = false;
    m_tipTimer->updateTimeout(std::optional<Time::steady_dur>(milliseconds(0)));
    damageEntire();
}

int CStackDeco::hitAt(const Vector2D& pos) const {
    const CBox pill = box();
    if (pill.w <= 0 || !pill.containsPoint(pos))
        return HIT_NONE;
    const auto   group = m_window.lock()->grouping().group();
    const double dots  = pill.h - 2 * PAD - 2 * BUTTON;
    const double y     = pos.y - pill.y - PAD;
    if (y >= 0 && y < BUTTON)
        return HIT_NEXT;
    if (y >= BUTTON && y < BUTTON + dots) {
        const int index = std::floor((y - BUTTON + scrolled(group->size(), group->getCurrentIdx(), dots)) / PIP);
        return index >= 0 && index < (int)group->size() ? index : HIT_IN;
    }
    if (y >= BUTTON + dots && y < 2 * BUTTON + dots)
        return HIT_UNSTACK;
    return HIT_IN;
}

void CStackDeco::pointerAt(const Vector2D& pos) {
    const int hot = hitAt(pos);
    if (hot == m_hot)
        return;
    if (hot == HIT_NONE) {
        m_left   = steady_clock::now();
        m_fading = true;
    }
    m_hot = hot;
    m_tip = false;
    m_tipTimer->updateTimeout(hot == HIT_NONE || hot == HIT_IN ? std::nullopt : std::optional<Time::steady_dur>(milliseconds(350)));
    damageEntire();
}

void CStackDeco::leave() {
    pointerAt({-1e9, -1e9});
}

void CStackDeco::hideTip() {
    m_tip = false;
    m_tipTimer->updateTimeout(std::nullopt);
    damageEntire();
}

std::string CStackDeco::tipText() const {
    const auto window = m_window.lock();
    if (!window || !window->grouping().group())
        return "";
    if (m_hot == HIT_NEXT)
        return "Next in stack";
    if (m_hot == HIT_UNSTACK)
        return "Unstack this window";
    const auto group = window->grouping().group();
    if (m_hot >= 0 && m_hot < (int)group->size()) {
        if (const auto member = group->fromIndex(m_hot))
            return member->metadata().title();
    }
    return "";
}

CBox CStackDeco::tipBox() const {
    const auto window = m_window.lock();
    const CBox pill   = box();
    if (!m_tip || pill.w <= 0 || !window->m_monitor)
        return {};
    const auto   monitor = window->m_monitor.lock();
    const auto   group   = window->grouping().group();
    const double dots    = pill.h - 2 * PAD - 2 * BUTTON;
    const double middle  = m_hot == HIT_NEXT ? PAD + BUTTON / 2 :
        m_hot == HIT_UNSTACK                 ? PAD + BUTTON + dots + BUTTON / 2 :
                                               PAD + BUTTON + m_hot * PIP + PIP / 2 - scrolled(group->size(), group->getCurrentIdx(), dots);
    const double width = std::ceil(Draw::textSize(tipText(), 11, 400, monitor->m_scale).x / monitor->m_scale) + 18;
    return {std::round(std::max(monitor->m_position.x + 8.0, pill.x - 6 - width)), std::round(pill.y + middle - 12), width, 24};
}

void CStackDeco::damageEntire() {
    const auto window = m_window.lock();
    CBox       box    = validMapped(window) ? outerBox(window) : CBox{};
    box.expand(20);
    if (m_tip) {
        CBox tip = tipBox();
        box      = unite(box, tip.expand(16));
    }
    g_pHyprRenderer->damageBox(box);
    g_pHyprRenderer->damageBox(m_damaged);
    m_damaged = box;
}

// Notices what changed since this window was last drawn.
void CStackDeco::track() {
    const auto      window  = m_window.lock();
    const auto      group   = window->grouping().group();
    const bool      grouped = group && group->size() > 1;
    const uintptr_t id      = grouped ? (uintptr_t)group.get() : 0;
    const uintptr_t me      = (uintptr_t)window.get();

    // A stack that is gone, by unstacking or closing, leaves its pill to fade.
    for (auto it = records.begin(); it != records.end();) {
        const bool alive = std::ranges::any_of(Desktop::View::groups(), [&](const auto& g) { return g && (uintptr_t)g.get() == it->first && g->size() > 1; });
        if (alive) {
            ++it;
            continue;
        }
        ghost = {it->second.pill, it->second.size, it->second.index, steady_clock::now()};
        it    = records.erase(it);
    }
    m_group = id;

    if (!stacked())
        return;

    auto&     record = records[id];
    const int index  = group->getCurrentIdx();
    if (record.current != me) {
        const bool fresh   = record.current == 0;
        const bool joined  = !fresh && group->size() > record.size;
        const bool taken   = before.fb && before.window != me && duration<double, std::milli>(steady_clock::now() - before.at).count() < 1000;
        const bool stacked = taken && (fresh || joined);
        if (fresh)
            record.born = steady_clock::now();
        if (stacked || (!fresh && !joined)) {
            SEffect effect;
            effect.stack = stacked;
            effect.from  = stacked ? (index == 0 ? 1 : 0) : record.index;
            effect.to    = index;
            effect.dir   = hint ? hint : index >= record.index ? 1 : -1;
            effect.since = steady_clock::now();
            if (taken && (stacked || before.window == record.current))
                effect.old = before;
            effects[me] = effect;
            // What was dropped on settles down into the slot from just above it.
            if (stacked && g_state.style.scales) {
                PHLWINDOWREF ref = window;
                Later::run([ref] {
                    if (ref)
                        Present::settle(ref.lock(), 1.03, 367 * g_state.style.speed);
                });
            }
            if (!stacked) {
                // Its own picture is what rises into place, taken once this frame is done.
                PHLWINDOWREF ref = window;
                Later::run([ref, me] {
                    if (const auto found = effects.find(me); found != effects.end() && ref)
                        found->second.fresh = picture(ref.lock());
                });
            }
        }
        before = {};
        hint = 0;
    }
    record.current = me;
    record.size    = group->size();
    record.index   = index;
    record.pill    = pillBox(outerBox(window), group->size());
}

void CStackDeco::draw(Render::CRenderContext& ctx, PHLMONITOR monitor, float const& a, const Render::SWindowRenderPresentation& presentation) {
    const auto window = m_window.lock();
    if (g_snapping || !validMapped(window))
        return;
    track();

    CBox frame = outerBox(window);
    if (ghost.size && since(ghost.since) > 170)
        ghost = {};
    const bool haunted = ghost.size && frame.containsPoint(ghost.box.middle());
    if (!stacked() && !haunted)
        return;

    frame.expand(20);
    if (m_tip) {
        CBox tip = tipBox();
        frame    = unite(frame, tip.expand(16));
    }
    frame.translate(-monitor->m_position).scale(monitor->m_scale);
    const float alpha = a;
    Render::IHyprRenderer::addPassElement(ctx, makeUnique<CPaint>([this, monitor, alpha](Render::CRenderContext& c) { render(c, monitor, alpha); }, frame));
}

void CStackDeco::render(Render::CRenderContext& ctx, PHLMONITOR monitor, float a) {
    const auto window = m_window.lock();
    if (!validMapped(window))
        return;
    const auto&     style = g_state.style;
    const double    s     = monitor->m_scale;
    const uintptr_t me    = (uintptr_t)window.get();
    bool            again = false;

    // The content of the window coming up, and of the one it replaces.
    const auto     found  = effects.find(me);
    const SEffect* effect = found == effects.end() ? nullptr : &found->second;
    double         swap   = 1;
    if (effect) {
        const double t = since(effect->since);
        if (t > (effect->stack ? 370 : 670))
            effects.erase(found), effect = nullptr;
        else {
            again           = true;
            swap            = ease(t / 367);
            const CBox body = bodyBox(window);
            if (effect->stack) {
                // Stacked on: the one covered falls back and dims as the new one shows through.
                const float left = 1 - std::clamp(t / 170, 0.0, 1.0);
                // Its picture is drawn inside the settling window, whose own scale it
                // must not take on.
                const double fall = g_state.style.scales ? 1 - 0.06 * ease(t / 367) : 1;
                show(ctx, monitor, effect->old, body, 0, fall / Present::scaleOf(window), left * a);
                Draw::rect(ctx, local(body, monitor), CHyprColor(0, 0, 0, 0.35F * left * (1 - left) * a));
            } else {
                // The old content leaves, then the new fades up from just below (or above).
                const double in = t - 117;
                Draw::rect(ctx, local(body, monitor), Draw::alpha(style.surfaceAlt, a));
                show(ctx, monitor, effect->fresh, body, effect->dir * 28 * (1 - ease(in / 550)), 1, ease(in / 170) * a);
                if (in < 0) {
                    const double p = t / 117;
                    show(ctx, monitor, effect->old, body, -effect->dir * 12 * p, 1, (1 - p) * a);
                }
            }
        }
    }

    if (ghost.size && outerBox(window).containsPoint(ghost.box.middle())) {
        const double t    = ease(since(ghost.since) / 167);
        CBox         gone = ghost.box;
        gone.x += 12 * t;
        pill(ctx, monitor, gone, 0, (1 - t) * a);
        const double dots  = gone.h - 2 * PAD - 2 * BUTTON;
        const double slide = dotsScroll(ghost.size, ghost.index, dots);
        for (int i = 0; i < (int)ghost.size; i++) {
            const double y = i * PIP + PIP / 2 - slide;
            if (y < 0 || y > dots)
                continue;
            const bool   current = i == ghost.index;
            const double h       = current ? 10 : 6;
            round(ctx, monitor, {gone.x + (WIDTH - 6) / 2, gone.y + PAD + BUTTON + y - h / 2, 6, h},
                  Draw::alpha(current ? style.accent : style.textMuted, (1 - t) * a));
        }
        again = true;
    }

    if (stacked()) {
        const auto   group = window->grouping().group();
        const int    index = group->getCurrentIdx();
        const size_t size  = group->size();
        CBox         place = pillBox(outerBox(window), size);

        float grown = 1;
        if (m_hot == HIT_NONE) {
            grown = m_fading ? 1 - ease(since(m_left) / 150) : 0;
            if (m_fading && since(m_left) > 160)
                m_fading = false;
            again = again || m_fading;
        }

        // A new pill travels in from the edge and fades up a moment later.
        float opacity = a;
        if (const auto record = records.find(m_group); record != records.end()) {
            const double t = since(record->second.born);
            if (t < 380) {
                place.x += 12 * (1 - ease(t / 367));
                opacity *= std::clamp((t - 83) / 83, 0.0, 1.0);
                again = true;
            }
        }

        pill(ctx, monitor, place, grown, opacity);

        const double dots  = place.h - 2 * PAD - 2 * BUTTON;
        const double slide = scrolled(size, index, dots);
        const float  o     = opacity * grown;
        if (o > 0.01F) {
            for (const int button : {HIT_NEXT, HIT_UNSTACK}) {
                const CBox at  = {place.x, place.y + PAD + (button == HIT_NEXT ? 0 : BUTTON + dots), BUTTON, BUTTON};
                const bool hot = m_hot == button;
                if (hot)
                    round(ctx, monitor, at, Draw::alpha(style.text, (m_pressed == button ? 0.21F : 0.13F) * o));
                // Lucide's usual line, 2 in its 24: it thins with the icon.
                const double size = button == HIT_NEXT ? 13 : 12;
                Draw::icon(ctx, button == HIT_NEXT ? ICON_NEXT : ICON_SPLIT, localPoint({at.x + 10, at.y + 10}, monitor), size, hot ? style.text : style.textMuted, s, o,
                           2 * size / 24);
                if (hot && g_chrome.on && g_chrome.stack)
                    Draw::outline(ctx, local(at, monitor), Draw::alpha(style.accent, o), std::max(1.0, std::round(s)), std::floor(BUTTON / 2 * s));
            }
        }

        const double top = place.y + PAD + BUTTON;
        // The lit dot is drawn last, so it passes over the one it trades places with.
        const auto dot = [&](int i) {
            const bool current = i == index;
            double     y       = top + i * PIP + PIP / 2 - slide;
            if (effect && effect->from != effect->to && (i == effect->from || i == effect->to))
                y += ((i == effect->to ? effect->from : effect->to) - i) * PIP * (1 - swap);
            if (y < top || y > top + dots)
                return;
            const double grow = m_hot == i ? 1.25 : 1;
            const double w = 6 * grow, h = (current ? 10 : 6) * grow;
            round(ctx, monitor, {place.x + (WIDTH - w) / 2, y - h / 2, w, h}, Draw::alpha(current ? style.accent : style.textMuted, opacity));
            if (m_hot == i && g_chrome.on && g_chrome.stack)
                Draw::outline(ctx, local({place.x, y - PIP / 2, WIDTH, PIP}, monitor), Draw::alpha(style.accent, opacity), std::max(1.0, std::round(s)), 0);
        };
        for (int i = 0; i < (int)size; i++) {
            if (i != index)
                dot(i);
        }
        dot(index);

        if (m_tip && m_hot != HIT_NONE && m_hot != HIT_IN) {
            const CBox tip  = tipBox();
            const auto text = tipText();
            const int   line = std::max(1.0, std::round(s));
            const float o    = a * std::clamp(since(m_tipSince) / 160, 0.0, 1.0);
            Draw::rect(ctx, local(tip, monitor), Draw::alpha(style.elevated, o), radiusSmall() * s);
            Draw::outline(ctx, local(tip, monitor), Draw::alpha(Draw::mix(style.chrome, style.text, 0.12F), o), line, radiusSmall() * s);
            const auto measure = Draw::textSize(text, 11, 400, s);
            const auto at      = localPoint({tip.x + 9, tip.y + tip.h / 2}, monitor);
            Draw::text(ctx, text, {at.x, at.y - measure.y / 2}, 11, 400, style.text, s, o);
            again = again || since(m_tipSince) < 180;
        }
    }

    if (again) {
        Later::run([this] {
            if (std::ranges::find(g_stacks, this) != g_stacks.end())
                damageEntire();
        });
    }
}
