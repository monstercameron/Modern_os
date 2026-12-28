// Shared by the decorations: a render-pass piece, the theme's motion curve, and
// the step from global logical pixels to a monitor's own.
#pragma once

#include "modern.hpp"

#include <hyprland/src/output/Monitor.hpp>
#include <hyprland/src/render/Renderer.hpp>

#include <algorithm>
#include <cmath>
#include <functional>

namespace Paint {
    // A piece of drawing in the render pass.
    class CPaint : public IPassElement {
      public:
        CPaint(std::function<void(Render::CRenderContext&)> paint, const CBox& box) : m_paint(std::move(paint)), m_box(box) {}

        std::vector<UP<IPassElement>> draw(Render::CRenderContext& ctx) override {
            m_paint(ctx);
            return {};
        }
        bool needsLiveBlur(Render::CRenderContext&) override {
            return false;
        }
        bool needsPrecomputeBlur(Render::CRenderContext&) override {
            return false;
        }
        std::optional<CBox> boundingBox(Render::CRenderContext&) override {
            return m_box;
        }
        const char* passName() override {
            return "CModernPass";
        }
        ePassElementType type() override {
            return EK_CUSTOM;
        }

      private:
        std::function<void(Render::CRenderContext&)> m_paint;
        CBox                                         m_box;
    };

    // cubic-bezier(0.1, 0.9, 0.2, 1)
    inline float ease(float p) {
        if (p <= 0)
            return 0;
        if (p >= 1)
            return 1;
        float lo = 0, hi = 1, t = p;
        for (int i = 0; i < 24; i++) {
            t             = (lo + hi) / 2;
            const float u = 1 - t;
            (3 * u * u * t * 0.1F + 3 * u * t * t * 0.2F + t * t * t < p ? lo : hi) = t;
        }
        const float u = 1 - t;
        return 3 * u * u * t * 0.9F + 3 * u * t * t + t * t * t;
    }

    // Milliseconds of the theme's motion since `from`.
    inline double since(std::chrono::steady_clock::time_point from) {
        return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - from).count() / std::max(g_state.style.speed, 0.001);
    }

    inline CBox local(const CBox& box, PHLMONITOR monitor) {
        CBox out = box;
        out.translate(-monitor->m_position).scale(monitor->m_scale);
        out.round();
        return out;
    }

    inline Vector2D localPoint(const Vector2D& p, PHLMONITOR monitor) {
        return (p - monitor->m_position) * monitor->m_scale;
    }

    inline CBox unite(const CBox& a, const CBox& b) {
        const double x = std::min(a.x, b.x), y = std::min(a.y, b.y);
        return {x, y, std::max(a.x + a.w, b.x + b.w) - x, std::max(a.y + a.h, b.y + b.h) - y};
    }

    inline int radiusSmall() {
        return std::round(g_state.style.radius / 2.0);
    }

    // The drop shadow under a popup, as a few soft layers.
    inline void shadow(Render::CRenderContext& ctx, const CBox& box, PHLMONITOR monitor, float a) {
        for (int i = 8; i >= 1; --i) {
            CBox layer = box;
            layer.expand(i).translate({0, 5});
            Draw::rect(ctx, local(layer, monitor), CHyprColor(0, 0, 0, 0.038F * a), (g_state.style.radius + i) * monitor->m_scale);
        }
    }
}
