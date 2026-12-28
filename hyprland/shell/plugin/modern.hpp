// The Modern_os window frame: title bar, hover controls, snap picker, focus halo.
#pragma once

#include <hyprland/src/SharedDefs.hpp>
#include <hyprland/src/desktop/view/window/Window.hpp>
#include <hyprland/src/plugins/PluginAPI.hpp>
#include <hyprland/src/render/decorations/IHyprWindowDecoration.hpp>
#include <hyprland/src/render/pass/PassElement.hpp>
#include <hyprland/src/managers/eventLoop/EventLoopTimer.hpp>

#include <chrono>
#include <functional>
#include <map>
#include <set>
#include <optional>
#include <set>
#include <string>
#include <vector>

namespace Render {
    class CRenderContext;
    class ITexture;
}

inline HANDLE PHANDLE = nullptr;

// What the theme says, set from hyprland.lua and the shell through Lua.
struct SStyle {
    CHyprColor  surfaceAlt{0xff232326}, elevated{0xff38383b}, chrome{0xff3e3e42}, border{0xff3e3e42};
    CHyprColor  text{0xffe0e0e0}, textMuted{0xff9a9aa2}, accent{0xff60a5fa}, danger{0xfff43f5e}, background{0xff1a1a1a};
    int         radius      = 0;
    int         borderWidth = 1;
    double      speed       = 1.0;
    bool        scales      = true; // false: motion is reduced
    std::string font        = "Liberation Sans";
    std::string mono        = "JetBrainsMono Nerd Font";

    // `radius` is the frame's outer corner, as the prototype's; what sits inside
    // the border is rounded this much.
    int inner() const { return radius > borderWidth ? radius - borderWidth : 0; }
};

// How an app is drawn in its title bar: a line icon on its colour.
struct SLook {
    std::string glyph;
    CHyprColor  color{0xff45556c};
};

// A window's console drawer, while the shell holds it open.
struct SConsole {
    bool side = false; // beside the app, else below it
    int  size = 0;     // its width beside, or height below
    int  under = -1;   // inside the surface instead, under the app's own header of this height
    bool inside() const {
        return under >= 0;
    }
};

struct SState {
    SStyle                       style;
    std::map<std::string, SLook> looks;
    std::map<std::string, std::string> names;    // by app id, for the console's strip
    std::map<std::string, SConsole>    consoles; // by window address
    std::set<std::string>              bare;     // addresses with no console: snapshot tiles
    std::set<std::string>              faced;    // showing a summary face, which covers the strip too
    std::string                  merged = "^(org\\.gnome\\.|org\\.mozilla\\.|firefox|chromium|google-chrome|brave)";
};

inline SState g_state;

// The line in the gap between tiles, while the pointer is on it or drags it.
struct SGutter {
    PHLWINDOWREF                          first, second; // on either side of it
    bool                                  vertical = true;
    bool                                  shown    = false;
    CBox                                  line;
    std::chrono::steady_clock::time_point since;
};

inline SGutter g_gutter;

// One window's controls, in global logical pixels.
enum eButton { BTN_NONE = -1, BTN_GRAB, BTN_MIN, BTN_MAX, BTN_CLOSE, BTN_RING };
enum ePicker { PICKER_NONE, PICKER_WAIT, PICKER_GRID };

constexpr int TITLE_HEIGHT = 40;
constexpr int STRIP_HEIGHT = 25; // the console's resting strip, rule included

// Work put off until this turn of the event loop is over. What is still waiting
// when the plugin is unloaded is cancelled: its code is about to go.
namespace Later {
    void run(std::function<void()> fn);
    void clear();
}

namespace Draw {
    void rect(Render::CRenderContext& ctx, const CBox& box, const CHyprColor& color, int round = 0);
    void outline(Render::CRenderContext& ctx, const CBox& box, const CHyprColor& color, int width = 1, int round = 0);
    void icon(Render::CRenderContext& ctx, const std::string& paths, const Vector2D& centre, double size, const CHyprColor& color, double scale, float alpha, double stroke = 0);
    Vector2D textSize(const std::string& text, int px, int weight, double scale, double maxWidth = 0, const std::string& family = "");
    void text(Render::CRenderContext& ctx, const std::string& text, const Vector2D& topLeft, int px, int weight, const CHyprColor& color, double scale, float alpha,
              double maxWidth = 0, const std::string& family = "");
    void clearCache();
    CHyprColor alpha(const CHyprColor& c, float a);
    CHyprColor mix(const CHyprColor& a, const CHyprColor& b, float t);
}

class CBarDeco : public IHyprWindowDecoration {
  public:
    CBarDeco(PHLWINDOW window);
    ~CBarDeco() override;

    SDecorationPositioningInfo getPositioningInfo() override;
    void                       onPositioningReply(const SDecorationPositioningReply& reply) override;
    void                       draw(Render::CRenderContext& ctx, PHLMONITOR monitor, float const& a, const Render::SWindowRenderPresentation& presentation) override;
    eDecorationType            getDecorationType() override;
    void                       updateWindow(PHLWINDOW window) override;
    void                       damageEntire() override;
    eDecorationLayer           getDecorationLayer() override;
    uint64_t                   getDecorationFlags() override;
    std::string                getDisplayName() override;

    void                       render(Render::CRenderContext& ctx, PHLMONITOR monitor, float a);
    void                       reposition();

    PHLWINDOWREF               m_window;
    bool                       m_shownBar = false;
};

class CControlsDeco : public IHyprWindowDecoration {
  public:
    CControlsDeco(PHLWINDOW window);
    ~CControlsDeco() override;

    SDecorationPositioningInfo getPositioningInfo() override;
    void                       onPositioningReply(const SDecorationPositioningReply& reply) override;
    void                       draw(Render::CRenderContext& ctx, PHLMONITOR monitor, float const& a, const Render::SWindowRenderPresentation& presentation) override;
    eDecorationType            getDecorationType() override;
    void                       updateWindow(PHLWINDOW window) override;
    void                       damageEntire() override;
    eDecorationLayer           getDecorationLayer() override;
    uint64_t                   getDecorationFlags() override;
    std::string                getDisplayName() override;

    void                       render(Render::CRenderContext& ctx, PHLMONITOR monitor, float a);

    // Input, from main.cpp.
    void                       setHovered(bool hovered);
    void                       pointerAt(const Vector2D& pos);
    int                        buttonAt(const Vector2D& pos) const;
    int                        cellAt(const Vector2D& pos) const;
    bool                       overPicker(const Vector2D& pos) const;
    void                       closePicker();
    void                       hideTip();
    bool                       usable() const;
    void                       keyed(int button); // the keyboard is on this button, or none

    std::vector<std::pair<eButton, CBox>> buttons() const;
    std::vector<std::pair<eButton, CBox>> buttons(double x, double y) const;
    CBox                                  groupBox() const;
    CBox                                  pickerBox() const;
    CBox                                  tipBox() const;
    CBox                                  extents() const;
    float                                 reveal() const;

    PHLWINDOWREF                          m_window;
    bool                                  m_hovered = false;
    bool                                  m_held    = false; // a drag holds the controls up
    int                                   m_hot     = BTN_NONE;
    int                                   m_pressed = BTN_NONE;
    uint8_t                               m_edge    = 0; // the resize handle under the pointer
    void                                  setEdge(uint8_t edge);
    int                                   m_cell    = -1;
    ePicker                               m_picker  = PICKER_NONE;
    bool                                  m_tip     = false;

  private:
    void                                  show(bool shown);
    bool                                  animating() const;
    void                                  nextFrame();
    std::string                           tipText() const;
    void                                  drawPicker(Render::CRenderContext& ctx, PHLMONITOR monitor, float a);

    bool                                  m_shown    = false;
    bool                                  m_inPicker = false;
    float                                 m_from     = 0;
    std::chrono::steady_clock::time_point m_since;
    std::chrono::steady_clock::time_point m_pickerSince, m_tipSince;
    SP<CEventLoopTimer>                   m_tipTimer, m_waitTimer, m_closeTimer;
    CBox                                  m_damaged;
};

// The room a window's console takes of its frame: the resting strip, or the
// drawer the shell draws over it.
class CConsoleDeco : public IHyprWindowDecoration {
  public:
    CConsoleDeco(PHLWINDOW window);
    ~CConsoleDeco() override;

    SDecorationPositioningInfo getPositioningInfo() override;
    void                       onPositioningReply(const SDecorationPositioningReply& reply) override;
    void                       draw(Render::CRenderContext& ctx, PHLMONITOR monitor, float const& a, const Render::SWindowRenderPresentation& presentation) override;
    eDecorationType            getDecorationType() override;
    void                       updateWindow(PHLWINDOW window) override;
    void                       damageEntire() override;
    eDecorationLayer           getDecorationLayer() override;
    uint64_t                   getDecorationFlags() override;
    std::string                getDisplayName() override;

    void                       render(Render::CRenderContext& ctx, PHLMONITOR monitor, float a);
    void                       reposition();
    void                       setState(bool hot, bool pressed);
    void                       keyed(bool on);

    PHLWINDOWREF               m_window;
    bool                       m_hot = false, m_pressed = false, m_keyed = false;

  private:
    Vector2D    m_reserved; // right and bottom, as last asked for
    std::string m_told;     // the drawer's place, as last told
};

// The pill on the window a stack is showing, and the stack's transitions.
enum eStackHit { HIT_NONE = -4, HIT_IN = -3, HIT_NEXT = -2, HIT_UNSTACK = -1 }; // 0 and up: that window's dot

class CStackDeco : public IHyprWindowDecoration {
  public:
    CStackDeco(PHLWINDOW window);
    ~CStackDeco() override;

    SDecorationPositioningInfo getPositioningInfo() override;
    void                       onPositioningReply(const SDecorationPositioningReply& reply) override;
    void                       draw(Render::CRenderContext& ctx, PHLMONITOR monitor, float const& a, const Render::SWindowRenderPresentation& presentation) override;
    eDecorationType            getDecorationType() override;
    void                       updateWindow(PHLWINDOW window) override;
    void                       damageEntire() override;
    eDecorationLayer           getDecorationLayer() override;
    uint64_t                   getDecorationFlags() override;
    std::string                getDisplayName() override;

    void                       render(Render::CRenderContext& ctx, PHLMONITOR monitor, float a);

    // Input, from main.cpp.
    int                        hitAt(const Vector2D& pos) const;
    void                       pointerAt(const Vector2D& pos);
    void                       leave();
    void                       hideTip();
    void                       keyed(int hot); // the keyboard is on this part, or none
    bool                       wheel(double delta); // more dots than fit

    bool                       stacked() const;
    CBox                       box() const;

    PHLWINDOWREF               m_window;
    int                        m_hot     = HIT_NONE;
    int                        m_pressed = HIT_NONE;

  private:
    void                                  track();
    std::string                           tipText() const;
    double                                scrolled(size_t size, int index, double height) const;
    double                                m_wheel   = 0;
    int                                   m_wheelAt = -1;
    CBox                                  tipBox() const;

    bool                                  m_tip    = false;
    bool                                  m_fading = false;
    uintptr_t                             m_group  = 0;
    std::chrono::steady_clock::time_point m_left, m_tipSince;
    SP<CEventLoopTimer>                   m_tipTimer;
    CBox                                  m_damaged;
};

// The keyboard on the focused window's own controls (Super+F6 onto the desktop).
struct SChrome {
    bool on    = false;
    bool stack = false; // on the pill, else on a control button
    int  what  = 0;
    bool strip = false; // on the console's resting strip
};
inline SChrome g_chrome;

// Windows drawn scaled somewhere else, for the focus view (present.cpp).
namespace Present {
    void init();
    void clear();
    // Draws the live window `scale` times its size and lets it settle into place
    // over `ms`. Nothing on a stock Hyprland.
    void settle(PHLWINDOW window, double scale, double ms);
    double scaleOf(PHLWINDOW window); // how large it is drawn now
}

namespace Stack {
    void snapshot(PHLWINDOW window); // picture what shows now, before it changes
    void step(int by);               // which way the coming change steps
    void clear();
}

// The window's whole frame: the app's surface and, when it has one, the title bar.
CBox outerBox(PHLWINDOW window);
bool hasTitleBar(PHLWINDOW window);
bool drawsOwnHeader(PHLWINDOW window);
bool hasConsole(PHLWINDOW window);
Vector2D consoleExtents(PHLWINDOW window); // of its frame: right, bottom
CBox consoleBox(PHLWINDOW window);
bool isMaximized(PHLWINDOW window);
std::string addressOf(PHLWINDOW window);

// Windows the focus view has placed: 'c' alone in the middle, 's' sharing it,
// 'f' floated by hand on a desktop showing the view. Set by hyprland.lua.
inline std::map<std::string, char> g_seats;

inline char seatOf(const PHLWINDOW& window) {
    if (!window || g_seats.empty())
        return 0;
    const auto found = g_seats.find(addressOf(window));
    return found == g_seats.end() ? 0 : found->second;
}

// Floating in the shell's sense: a tile of the focus view floats only as far as Hyprland knows.
inline bool isLoose(const PHLWINDOW& window) {
    const char seat = seatOf(window);
    return window->isFloating() && seat != 'c' && seat != 's' && seat != 'r';
}

// The prototype's resize handles on a floating window: strips inside its edges
// and squares at its corners, each named by the edges it moves
// (Layout::eRectCorner), later ones lying over earlier.
std::vector<std::pair<uint8_t, CBox>> resizeHandles(PHLWINDOW window);
bool                                  resizable(PHLWINDOW window);
uint8_t                               handleAt(PHLWINDOW window, const Vector2D& pos); // 0 for none

inline std::vector<CControlsDeco*> g_controls;
inline std::vector<CBarDeco*>      g_bars;
inline std::vector<CStackDeco*>    g_stacks;
inline std::vector<CConsoleDeco*>  g_consoleDecos;
inline bool                        g_snapping = false; // drawing into a picture: no overlays
