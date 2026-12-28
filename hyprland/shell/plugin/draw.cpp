// Rectangles, line icons and text, in monitor pixels.
#include "modern.hpp"

#include <hyprland/src/render/OpenGL.hpp>
#include <hyprland/src/render/Renderer.hpp>
#include <hyprland/src/render/Texture.hpp>
#include <hyprland/src/config/shared/complex/ComplexDataTypes.hpp>

#include <cairo/cairo.h>
#include <librsvg/rsvg.h>

#include <algorithm>
#include <format>
#include <unordered_map>

using namespace Render::GL;

namespace {
    std::unordered_map<std::string, SP<Render::ITexture>> cache;

    std::string hex(const CHyprColor& c) {
        return std::format("#{:02x}{:02x}{:02x}", (int)std::round(c.r * 255), (int)std::round(c.g * 255), (int)std::round(c.b * 255));
    }

    SP<Render::ITexture> iconTexture(const std::string& paths, const CHyprColor& color, int px, double stroke) {
        const auto key = std::format("i{}|{}|{}|{}", paths, hex(color), px, stroke);
        if (auto found = cache.find(key); found != cache.end())
            return found->second;

        const auto svg = std::format("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{0}\" height=\"{0}\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"{1}\" "
                                     "stroke-width=\"{2}\" stroke-linecap=\"round\" stroke-linejoin=\"round\">{3}</svg>",
                                     px, hex(color), stroke, paths);
        SP<Render::ITexture> texture;
        GError*              error  = nullptr;
        RsvgHandle*          handle = rsvg_handle_new_from_data(reinterpret_cast<const guint8*>(svg.data()), svg.size(), &error);
        if (handle) {
            cairo_surface_t*   surface = cairo_image_surface_create(CAIRO_FORMAT_ARGB32, px, px);
            cairo_t*           cr      = cairo_create(surface);
            const RsvgRectangle view{0, 0, (double)px, (double)px};
            if (rsvg_handle_render_document(handle, cr, &view, &error)) {
                cairo_surface_flush(surface);
                texture = g_pHyprRenderer->createTexture(surface);
            }
            cairo_destroy(cr);
            cairo_surface_destroy(surface);
            g_object_unref(handle);
        }
        if (error)
            g_error_free(error);
        cache[key] = texture;
        return texture;
    }

    SP<Render::ITexture> textTexture(const std::string& text, int px, int weight, const CHyprColor& color, int maxWidth, const std::string& family) {
        const auto& font = family.empty() ? g_state.style.font : family;
        const auto  key  = std::format("t{}|{}|{}|{}|{}|{}", text, px, weight, hex(color), maxWidth, font);
        if (auto found = cache.find(key); found != cache.end())
            return found->second;
        // Titles change all the time; do not keep every one of them.
        if (cache.size() > 600)
            cache.clear();
        CHyprColor solid = color;
        solid.a          = 1;
        auto texture     = g_pHyprRenderer->renderText(text, solid, px, false, font, maxWidth, weight);
        cache[key]       = texture;
        return texture;
    }
}

namespace Draw {
    CHyprColor alpha(const CHyprColor& c, float a) {
        CHyprColor out = c;
        out.a          = c.a * a;
        return out;
    }

    CHyprColor mix(const CHyprColor& a, const CHyprColor& b, float t) {
        return CHyprColor(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t, a.a + (b.a - a.a) * t);
    }

    void rect(Render::CRenderContext& ctx, const CBox& box, const CHyprColor& color, int round) {
        CBox b = box;
        b.round();
        if (b.w < 1 || b.h < 1 || color.a <= 0)
            return;
        CHyprOpenGLImpl::SRectRenderData data;
        data.round = round;
        g_pHyprOpenGL->renderRect(ctx, b, color, data);
    }

    // Square corners are four bars; rounded ones use the border shader.
    void outline(Render::CRenderContext& ctx, const CBox& box, const CHyprColor& color, int width, int round) {
        if (color.a <= 0)
            return;
        CBox b = box;
        b.round();
        if (round <= 0) {
            rect(ctx, {b.x, b.y, b.w, (double)width}, color);
            rect(ctx, {b.x, b.y + b.h - width, b.w, (double)width}, color);
            rect(ctx, {b.x, b.y + width, (double)width, b.h - 2 * width}, color);
            rect(ctx, {b.x + b.w - width, b.y + width, (double)width, b.h - 2 * width}, color);
            return;
        }
        CHyprOpenGLImpl::SBorderRenderData data;
        data.round      = round;
        data.borderSize = width;
        data.a          = 1;
        g_pHyprOpenGL->renderBorder(ctx, b.copy().expand(-width), Config::CGradientValueData(color), data);
    }

    void icon(Render::CRenderContext& ctx, const std::string& paths, const Vector2D& centre, double size, const CHyprColor& color, double scale, float a, double stroke) {
        const int px = std::round(size * scale);
        if (paths.empty() || px < 1)
            return;
        // Lucide's absoluteStrokeWidth: the line keeps its width at any size.
        // Unless told, lucide's usual line, 2 in its 24: it thins with the icon.
        const auto texture = iconTexture(paths, color, px, stroke > 0 ? stroke * 24.0 / size : 2.0);
        if (!texture)
            return;
        CBox box = {std::round(centre.x - px / 2.0), std::round(centre.y - px / 2.0), (double)px, (double)px};
        CHyprOpenGLImpl::STextureRenderData data;
        data.a = a * color.a;
        g_pHyprOpenGL->renderTexture(ctx, texture, box, data);
    }

    Vector2D textSize(const std::string& text, int px, int weight, double scale, double maxWidth, const std::string& family) {
        if (text.empty())
            return {};
        const auto texture = textTexture(text, std::round(px * scale), weight, g_state.style.text, std::round(maxWidth * scale), family);
        return texture ? texture->m_size : Vector2D{};
    }

    void text(Render::CRenderContext& ctx, const std::string& text, const Vector2D& topLeft, int px, int weight, const CHyprColor& color, double scale, float a, double maxWidth,
              const std::string& family) {
        if (text.empty())
            return;
        const auto texture = textTexture(text, std::round(px * scale), weight, color, std::round(maxWidth * scale), family);
        if (!texture)
            return;
        CBox box = {std::round(topLeft.x), std::round(topLeft.y), texture->m_size.x, texture->m_size.y};
        CHyprOpenGLImpl::STextureRenderData data;
        data.a = a * color.a;
        g_pHyprOpenGL->renderTexture(ctx, texture, box, data);
    }

    void clearCache() {
        cache.clear();
    }
}
