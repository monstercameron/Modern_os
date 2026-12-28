-- Modern OS shell, Hyprland side: tiling, keys and window looks.
-- The bar, start screen and overlays are Quickshell (shell.qml, next to this file).
-- Colours, sizes and motion come from theme.json.

local here = debug.getinfo(1, "S").source:match("^@(.*)/") or "."

local function read_theme()
    local file = assert(io.open(here .. "/theme.json"))
    local json = file:read("*a")
    file:close()
    -- JSON to a Lua table literal. theme.json keeps brackets and colons out of its strings.
    json = json:gsub("%[", "{"):gsub("%]", "}"):gsub('"([%w_]+)"%s*:', '["%1"]=')
    return assert(load("return " .. json))()
end

local theme = read_theme()
local colors = theme.colors

local function rgb(hex) return "rgb(" .. hex:sub(2) .. ")" end
local function rgba(hex, alpha) return "rgba(" .. hex:sub(2) .. alpha .. ")" end

---------------------------------------------------------------------------
-- Screen, input, looks
---------------------------------------------------------------------------

hl.monitor({ output = "", mode = "preferred", position = "auto", scale = "auto" })
-- The test VM's screen follows its window; scaling it would only make it smaller.
hl.monitor({ output = "Virtual-1", mode = "preferred", position = "auto", scale = 1 })

hl.env("XCURSOR_SIZE", "24")

hl.config({
    general = {
        layout = "dwindle",
        gaps_in = math.floor(theme.gap.window / 2),
        gaps_out = theme.gap.window,
        border_size = theme.border,
        col = { active_border = rgb(colors.accent), inactive_border = rgb(colors.border) },
        resize_on_border = true,
    },
    decoration = {
        -- The theme's radius is the frame's outer corner; this is the content's.
        rounding = math.max(0, theme.radius.window - theme.border),
        shadow = {
            enabled = true,
            range = 18,
            render_power = 3,
            color = rgba(colors.shadow, "66"),
            color_inactive = rgba(colors.shadow, "33"),
        },
        blur = { enabled = false },
    },
    dwindle = {
        preserve_split = true,
        -- New windows go to the right of, or below, the one in use.
        force_split = 2,
    },
    group = {
        auto_group = false,
        col = { border_active = rgb(colors.accent), border_inactive = rgb(colors.border) },
        -- The frame plugin draws a stack as a pill; no tab bar.
        groupbar = { enabled = false },
    },
    misc = {
        disable_hyprland_logo = true,
        disable_splash_rendering = true,
        force_default_wallpaper = 0,
        background_color = rgb(colors.background),
        focus_on_activate = true,
    },
    ecosystem = { no_update_news = true, no_donation_nag = true },
    input = {
        -- Focus follows the pointer, as in the prototype.
        follow_mouse = 1,
        -- Only on entering a window: focus given by a button (Task Manager's
        -- Focus) stays while the pointer goes on moving over the old one.
        mouse_refocus = false,
        touchpad = { natural_scroll = true },
    },
    cursor = { no_warps = true },
})

---------------------------------------------------------------------------
-- Motion: the Windows 8 feel. Fast start, long soft landing.
---------------------------------------------------------------------------

local motion = theme.motion

local function curve(name, p)
    hl.curve(name, { type = "bezier", points = { { p[1], p[2] }, { p[3], p[4] } } })
end

curve("enter", motion.enterCurve)
curve("leave", motion.exitCurve)
curve("easeOut", { 0, 0, 0.58, 1 })
-- The prototype's spring for a window moving or changing size.
hl.curve("geometry", { type = "spring", mass = 0.8, stiffness = 400, dampening = 30 })

-- How windows travel. "spring", at any speed setting, as in the prototype; "view",
-- its glide in the focus view; "drag", a short ease while a tile is carried, as a
-- spring would lag behind the pointer.
local pace = { speed = motion.speed, windows = true, travel = "spring" }

local function travel(kind)
    pace.travel = kind or pace.travel
    local on = pace.speed > 0
    if pace.travel ~= "spring" then on = on and pace.windows end
    local how = { leaf = "windowsMove", enabled = on, speed = 1, bezier = "enter" }
    if on and pace.travel == "spring" then
        how.spring, how.bezier = "geometry", nil
    elseif on then
        how.speed = (pace.travel == "view" and 367 or motion.fast) * pace.speed / 100
        how.bezier = pace.travel == "view" and "enter" or "easeOut"
    end
    hl.animation(how)
end

-- speed: the user's pace (0 is no motion at all). windows: they move. scales:
-- they may shrink as they go ("reduced" keeps movement and fades only).
local function animations(speed, windows, scales)
    -- Hyprland counts animation speed in tenths of a second.
    local function animate(leaf, ms, bezier, style, on)
        on = speed > 0 and on ~= false
        hl.animation({ leaf = leaf, enabled = on, speed = on and ms * speed / 100 or 1, bezier = bezier, style = style })
    end
    animate("global", motion.normal, "enter")
    -- The shell flips a launched window out of its tile, so none of Hyprland's
    -- own pop from the centre.
    animate("windowsIn", motion.fast, "enter", "popin 100%", windows)
    animate("windowsOut", 130, "leave", scales and "popin 90%" or "popin 100%", windows)
    pace.speed, pace.windows = speed, windows
    travel()
    animate("fadeIn", motion.fast, "enter")
    animate("fadeOut", 120, "leave")
    animate("border", motion.normal, "enter")
    animate("workspaces", motion.slow, "enter", "slide")
    animate("specialWorkspace", motion.normal, "enter", "fade")
end

animations(motion.speed, true, true)

-- A maximized window fills everything below the taskbar, with no gaps.
hl.workspace_rule({ workspace = "f[1]", gaps_in = 0, gaps_out = 0 })

---------------------------------------------------------------------------
-- Window frames: the title bar, hover buttons and snap picker are a plugin,
-- built from plugin/ with make.
---------------------------------------------------------------------------

local cache = os.getenv("XDG_CACHE_HOME") or (os.getenv("HOME") .. "/.cache")
-- A patched Hyprland is given the plugin built for it (vm-session, vm/twin.sh).
local plugin = os.getenv("MODERN_PLUGIN") or (cache .. "/modern-shell/modern.so")
local built = io.open(plugin)
if built then
    built:close()
    pcall(hl.plugin.load, plugin)
end

-- The plugin's function of that name. A session still holding an older build
-- goes without the newer ones until it is next started.
local function plug(name)
    return hl.plugin.modern and hl.plugin.modern[name]
end

-- Without the plugin a stack has no pill: Hyprland's own tabs show it.
if not plug("style") then hl.config({ group = { groupbar = { enabled = true } } }) end

-- Whether windows can be drawn scaled wherever the shell asks (the patched
-- Hyprland), for the shell to know: it draws pictures of them otherwise.
-- Likewise whether a console drawer is drawn as part of its window: without it
-- the shell hides one while anything covers it or a window is being carried.
for name, fn in pairs({ presents = "present", attaches = "attaches" }) do
    local flag = io.open((os.getenv("XDG_RUNTIME_DIR") or "/tmp") .. "/modern-" .. name .. "-"
        .. (os.getenv("HYPRLAND_INSTANCE_SIGNATURE") or ""), "w")
    if flag then
        flag:write(plug(fn) and "1" or "0")
        flag:close()
    end
end

-- The focus view's 367ms glide at the chosen speed; none with window motion off.
local function view_ms()
    return pace.windows and math.floor(367 * pace.speed + 0.5) or 0
end

-- A window drawn scaled into a box (layout pixels), or drawn where it is again.
local function present(address, x, y, w, h, lw, lh)
    if plug("present") then hl.plugin.modern.present(address, x, y, w, h, view_ms(), lw, lh) end
end

local function unpresent(address)
    if plug("unpresent") then hl.plugin.modern.unpresent(address, view_ms()) end
end

-- Colours as the plugin takes them.
local function argb(hex) return tonumber("ff" .. hex:sub(2), 16) end

local function frame_style(look)
    if not plug("style") then return end
    -- Apps with their own header get no title bar; the shell's windows too.
    if plug("merged") then hl.plugin.modern.merged("^(org\\.gnome\\.|org\\.mozilla\\.|org\\.quickshell|firefox|chromium|google-chrome|brave)") end
    hl.plugin.modern.style({
        surfaceAlt = argb(look.surfaceAlt),
        elevated = argb(look.elevated),
        chrome = argb(look.chromeBorder),
        border = argb(look.border),
        text = argb(look.text),
        textMuted = argb(look.textMuted),
        accent = argb(look.accent),
        danger = argb(look.danger),
        background = argb(look.background),
        radius = look.radius,
        borderWidth = look.borderWidth,
        speed = look.speed or theme.motion.speed,
        scales = look.scales ~= false,
        font = theme.fonts.ui,
        mono = theme.fonts.mono,
    })
end

-- The dark preset until the shell says which theme is chosen.
frame_style({
    surfaceAlt = colors.surfaceAlt, elevated = colors.surfaceElevated, chromeBorder = colors.border,
    border = colors.border, text = colors.text, textMuted = colors.textMuted, accent = colors.accent,
    danger = colors.danger, background = colors.background, radius = theme.radius.window, borderWidth = theme.border,
})

-- The stand-in that keeps a place for something on its way from the start screen.
hl.window_rule({
    name = "modern-placing",
    match = { class = "^org\\.quickshell$", title = "^modern-placing$" },
    workspace = "special:placing silent",
    no_initial_focus = true,
    no_anim = true,
})

-- The shell animates its own surfaces.
hl.layer_rule({ name = "modern-no-anim", match = { namespace = "^modern-.*" }, no_anim = true })

---------------------------------------------------------------------------
-- Window actions. Global, so the bar can call them: hyprctl eval "modern.hide()"
---------------------------------------------------------------------------

modern = {}

local shadows = { soft = { 8, "33" }, medium = { 18, "66" }, strong = { 32, "80" } }

local follows = true

-- Settings' "Focus follows mouse".
function modern.follow(on)
    follows = on
    -- The second one would still move focus between a tile and a floating window.
    hl.config({ input = { follow_mouse = on and 1 or 0, float_switch_override_focus = on and 1 or 0 } })
end

-- The shell's theme, worked out in services/Theme.qml.
function modern.theme(look)
    local shade = shadows[look.shadow]
    theme.gap.window, theme.border = look.windowGap, look.borderWidth
    hl.config({
        general = {
            gaps_in = math.floor(look.windowGap / 2),
            gaps_out = look.windowGap,
            border_size = look.borderWidth,
            col = { active_border = rgb(look.accent), inactive_border = rgb(look.border) },
        },
        decoration = {
            rounding = math.max(0, look.radius - look.borderWidth),
            shadow = {
                enabled = shade ~= nil,
                range = shade and shade[1] or 0,
                color = rgba(colors.shadow, shade and shade[2] or "00"),
                color_inactive = rgba(colors.shadow, "33"),
            },
        },
        group = {
            col = { border_active = rgb(look.accent), border_inactive = rgb(look.border) },
        },
        misc = { background_color = rgb(look.background) },
    })
    animations(look.speed or motion.speed, look.windows ~= false, look.scales ~= false)
    frame_style(look)
end

local HIDDEN = "special:hidden-"
local d = hl.dsp

local function run(dispatcher) return hl.dispatch(dispatcher) end

-- The window asked for by address, or the one in use.
local function target(address)
    if address then return hl.get_window("address:" .. address) end
    return hl.get_active_window()
end

local function on_desktop(window)
    return window and window.workspace and not window.workspace.special
end

local function current_workspace()
    local workspace = hl.get_active_workspace()
    return workspace and workspace.id
end

-- Windows of a workspace, in the order they were opened.
local function windows_on(name)
    local found = {}
    for _, window in ipairs(hl.get_windows()) do
        if window.mapped and window.workspace and window.workspace.name == name then
            found[#found + 1] = window
        end
    end
    table.sort(found, function(a, b) return tostring(a.stable_id) < tostring(b.stable_id) end)
    return found
end

local function focus(window)
    run(d.focus({ window = window }))
end

local function usable_area(monitor)
    local r = monitor.reserved
    return {
        x = monitor.x + r.left,
        y = monitor.y + r.top,
        w = math.floor(monitor.width / monitor.scale - r.left - r.right),
        h = math.floor(monitor.height / monitor.scale - r.top - r.bottom),
    }
end

local function place(window, x, y, w, h)
    run(d.window.resize({ x = math.floor(w), y = math.floor(h), relative = false, window = window }))
    run(d.window.move({ x = math.floor(x), y = math.floor(y), relative = false, window = window }))
end

local function bar_height(window)
    return plug("bar_height") and hl.plugin.modern.bar_height(window.address) or 0
end

-- What the console takes of a window's frame: right, bottom.
local function console_size(window)
    if not plug("console_size") then return 0, 0 end
    return hl.plugin.modern.console_size(window.address)
end

-- The prototype's rectangles take in the whole frame, border and title bar;
-- Hyprland sizes the app's surface inside them.
local function place_frame(window, x, y, w, h)
    local edge, bar = theme.border, bar_height(window)
    local right, bottom = console_size(window)
    place(window, x + edge, y + edge + bar, w - 2 * edge - right, h - 2 * edge - bar - bottom)
end

local function frame_of(window)
    local edge = theme.border
    local bar = bar_height(window)
    local right, bottom = console_size(window)
    return {
        x = window.at.x - edge,
        y = window.at.y - edge - bar,
        w = window.size.x + 2 * edge + right,
        h = window.size.y + 2 * edge + bar + bottom,
    }
end

local function maximized(window)
    return window.fullscreen and window.fullscreen ~= 0
end

-- Tab on past the controls, in the focus view: the keyboard goes to a small tile.
function modern.focus_keys(step)
    if plug("tell") then hl.plugin.modern.tell("focuskeys," .. step) end
end

-- Super+F6 onto the desktop: arrows and Tab walk the focused window's controls.
function modern.chrome_keys(on, back, from_app)
    if plug("chrome_keys") then hl.plugin.modern.chrome_keys(on, back or false, from_app or false) end
end

-- A window with nothing to ask (a snapshot tile) has no console strip.
function modern.bare(address)
    if plug("bare") then hl.plugin.modern.bare(address) end
end

-- The focus view's windows that show an app's summary face over all of them.
function modern.faced(addresses)
    if plug("faced") then hl.plugin.modern.faced(addresses) end
end

-- The shell's console drawer on a window: `size` of its height below, or width
-- beside; 0 puts it away. A tile gives up the room, and a floating window's
-- app does too, so its frame stays where it was.
function modern.console(address, side, size, under)
    if not plug("console") then return end
    local window = target(address)
    local right, bottom = console_size(window)
    local loose = window and window.floating and not maximized(window)
    hl.plugin.modern.console(address, side, size, under or -1)
    if loose then
        local now_right, now_bottom = console_size(window)
        place(window, window.at.x, window.at.y, window.size.x - (now_right - right), window.size.y - (now_bottom - bottom))
    end
end

local function unmaximize(window)
    if maximized(window) then
        run(d.window.fullscreen({ mode = "maximized", action = "unset", window = window }))
    end
end

-- A window that floats, hides, leaves or is carried off leaves its stack first:
-- the rest of the stack stays where it is. Says who it was stacked with.
local function detach(window)
    local group = window and window.group
    if not group or group.size < 2 then return end
    local other
    for _, member in ipairs(group.members) do
        if member.address ~= window.address then other = member.address end
    end
    local pair = group.size == 2
    run(d.window.move({ out_of_group = true, window = window }))
    -- A stack of two dissolves; a group of one would be left behind otherwise.
    local left = pair and other and target(other)
    if left and left.group then run(d.group.toggle({ window = left })) end
    return other
end

-- The focus view (further down): the windows it has placed and the desktops
-- showing it.
local RING = "special:focus-"
local seats, saved = {}, {} -- address -> { desktop, kind }, desktop -> tiling
local release, view_float

local function tell(text)
    if plug("tell") then hl.plugin.modern.tell(text) end
end

-- A tile of the focus view: floating only as far as Hyprland knows.
local function viewed(window)
    local s = window and seats[window.address]
    return s ~= nil and s.kind ~= "f" and s or nil
end

function modern.close(address)
    local window = target(address)
    if window then run(d.window.close({ window = window })) end
end

-- It keeps its tile's size, within reason, and comes to the middle.
local function float_centred(window)
    local before = frame_of(window)
    local area = usable_area(window.monitor)
    if not window.floating then run(d.window.float({ action = "enable", window = window })) end
    local w = math.floor(math.min(math.max(before.w, 420), area.w * 0.7) + 0.5)
    local h = math.floor(math.min(math.max(before.h, 300), area.h * 0.8) + 0.5)
    place_frame(window, area.x + math.floor((area.w - w) / 2 + 0.5), area.y + math.floor((area.h - h) / 2 + 0.5), w, h)
end

function modern.float(address)
    local window = target(address)
    if not on_desktop(window) then return end
    if seats[window.address] then
        view_float(window)
        return
    end
    if window.floating then
        run(d.window.float({ action = "disable", window = window }))
        return
    end
    unmaximize(window)
    detach(window)
    float_centred(window)
end

-- Where the snap picker's cell lies on a screen.
local function share(area, cell)
    local half_w, half_h = math.floor(area.w / 2), math.floor(area.h / 2)
    local x, y, w, h = area.x, area.y, area.w, area.h
    if cell == "left" or cell == "tl" or cell == "bl" then w = half_w end
    if cell == "right" or cell == "tr" or cell == "br" then x, w = area.x + half_w, area.w - half_w end
    if cell == "top" or cell == "tl" or cell == "tr" then h = half_h end
    if cell == "bottom" or cell == "bl" or cell == "br" then y, h = area.y + half_h, area.h - half_h end
    return x, y, w, h
end

-- The snap picker's nine shares of the screen.
function modern.snap(address, cell)
    local window = target(address)
    if not on_desktop(window) then return end
    if cell == "full" then
        if not maximized(window) then modern.maximize(window.address) end
        return
    end
    unmaximize(window)
    detach(window)
    release(window)
    if not window.floating then run(d.window.float({ action = "enable", window = window })) end
    place_frame(window, share(usable_area(window.monitor), cell))
    run(d.window.alter_zorder({ mode = "top", window = window }))
end

-- A screen that changes size (the VM's window resized) takes its floating
-- windows with it, as the prototype's viewport does: a snapped one keeps its
-- share, one wholly on screen stays so, one hung off an edge stays in reach.
local screens = {}

local function fitted(frame, from, to)
    for _, cell in ipairs({ "left", "right", "top", "bottom", "tl", "tr", "bl", "br" }) do
        local x, y, w, h = share(from, cell)
        if math.abs(frame.x - x) <= 2 and math.abs(frame.y - y) <= 2 and math.abs(frame.w - w) <= 2 and math.abs(frame.h - h) <= 2 then
            return share(to, cell)
        end
    end
    local x, y, w, h = frame.x - from.x + to.x, frame.y - from.y + to.y, frame.w, frame.h
    if frame.x >= from.x and frame.y >= from.y and frame.x + frame.w <= from.x + from.w and frame.y + frame.h <= from.y + from.h then
        w, h = math.min(w, to.w), math.min(h, to.h)
        return math.max(to.x, math.min(x, to.x + to.w - w)), math.max(to.y, math.min(y, to.y + to.h - h)), w, h
    end
    return math.max(to.x + 32 - w, math.min(x, to.x + to.w - 32)), math.max(to.y, math.min(y, to.y + to.h - 32)), w, h
end

local function refit_screens()
    for _, monitor in ipairs(hl.get_monitors()) do
        local from, to = screens[monitor.name], usable_area(monitor)
        screens[monitor.name] = to
        if from and (from.w ~= to.w or from.h ~= to.h) then
            -- Hyprland says nothing of a mode change, and the shell has to read
            -- the new size before it lays the focus view out again.
            tell("screens")
            for _, window in ipairs(hl.get_windows()) do
                if window.monitor and window.monitor.name == monitor.name and window.floating and not maximized(window) and not seats[window.address] then
                    place_frame(window, fitted(frame_of(window), from, to))
                end
            end
        end
    end
end

refit_screens()
hl.on("monitor.layout_changed", refit_screens)
hl.on("monitor.added", refit_screens)

-- Where a window was before a drag, for Esc to put it back.
local remembered = {}

function modern.remember(address)
    local window = target(address)
    if not window or not window.workspace then return end
    remembered[address] = {
        stacked = detach(window),
        floating = window.floating,
        workspace = window.workspace.id,
        x = window.at.x, y = window.at.y, w = window.size.x, h = window.size.y,
    }
end

-- A window let go on a desktop it was carried to stays where it was in hand.
function modern.put(address, x, y)
    local window, desktop = target(address), current_workspace()
    if not window or not desktop then return end
    if window.workspace.id ~= desktop then
        run(d.window.move({ workspace = desktop, follow = false, window = window }))
    end
    run(d.window.move({ x = math.floor(x), y = math.floor(y), relative = false, window = window }))
    run(d.focus({ window = window }))
end

function modern.restore(address)
    local window, was = target(address), remembered[address]
    if not window or not was then return end
    if window.workspace.id ~= was.workspace then
        run(d.window.move({ workspace = was.workspace, follow = true, window = window }))
    end
    if not was.floating then
        run(d.window.float({ action = "disable", window = window }))
        local other = was.stacked and target(was.stacked)
        if other then
            if not other.group then run(d.group.toggle({ window = other })) end
            other.group:add(window)
        end
    else
        run(d.window.float({ action = "enable", window = window }))
        place(window, was.x, was.y, was.w, was.h)
    end
    focus(window)
end

function modern.maximize(address)
    local window = target(address)
    if on_desktop(window) then
        run(d.window.fullscreen({ mode = "maximized", action = "toggle", window = window }))
    end
end

-- Hidden windows wait on a special workspace named after the desktop they left.
function modern.hide(address)
    local window = target(address)
    if not on_desktop(window) then return end
    detach(window)
    local tile = release(window)
    run(d.window.move({ workspace = HIDDEN .. window.workspace.id, follow = false, window = window }))
    if tile then run(d.window.float({ action = "disable", window = window })) end
end

-- Back to its own desktop, taking the user there, as the prototype's restore does.
function modern.unhide(address)
    local window = target(address)
    if not window or not window.workspace or on_desktop(window) then return end
    local desktop = tonumber(window.workspace.name:match("%-(%d+)$")) or current_workspace()
    if not desktop then return end
    -- Moved first: a desktop shown while still empty would bring up Start.
    run(d.window.move({ workspace = desktop, follow = false, window = window }))
    if desktop ~= current_workspace() then run(d.focus({ workspace = desktop })) end
    focus(window)
end

function modern.unhide_last()
    local desktop = current_workspace()
    if not desktop then return end
    local last
    -- A hidden window cannot take focus, so the latest one hidden was focused most recently.
    for _, window in ipairs(windows_on(HIDDEN .. desktop)) do
        if not last or window.focus_history_id < last.focus_history_id then last = window end
    end
    if last then modern.unhide(last.address) end
end

-- What a press on a bar button does: unhide, hide, or switch to.
---------------------------------------------------------------------------
-- The prototype's layers, back to front: floating windows that have dropped
-- behind the tiles, the tiles, then the floating ones on top. The patched
-- Hyprland (patches/) draws a floating window tagged "below" under the tiles;
-- the stock one ignores the tag.
---------------------------------------------------------------------------

local function behind(window)
    for _, tag in ipairs(window.tags or {}) do
        if tag == "below" then return true end
    end
    return false
end

local function layer(window, below)
    if window and behind(window) ~= below then
        run(d.window.tag({ tag = (below and "+" or "-") .. "below", window = window }))
        tell("layers") -- a tag alone sends no event, and the taskbar marks it
    end
end

-- Floating to the prototype: the focus view's windows float only as far as
-- Hyprland knows, and are its tiles.
local function loose(window)
    return window.floating and not viewed(window)
end

-- Gone to on purpose (a click, the taskbar, the keyboard), which hovering is not:
-- a tile drops its desktop's floating windows behind the tiles, a floating window
-- comes out on its own.
function modern.go_to(address)
    local window = target(address)
    if not window or not window.workspace then return end
    if loose(window) then
        layer(window, false)
        return
    end
    for _, other in ipairs(windows_on(window.workspace.name)) do
        if loose(other) and not other.hidden and not maximized(other) then layer(other, true) end
    end
end

-- The pointer left a floating window for this tile (the plugin watches for it).
function modern.left_float(address)
    local window = target(address)
    if not follows or not window then return end
    local active = hl.get_active_window()
    if not active or active.address ~= window.address then run(d.focus({ window = window })) end
    modern.go_to(address)
end

function modern.raise_floating()
    local workspace = hl.get_active_workspace()
    if not workspace then return end
    for _, window in ipairs(windows_on(workspace.name)) do
        if loose(window) and not window.hidden then
            layer(window, false)
            run(d.window.alter_zorder({ mode = "top", window = window }))
        end
    end
end

-- Only a floating window on a desktop with tiles can be behind them.
local function unbury(gone)
    for _, window in ipairs(hl.get_windows()) do
        if window.mapped and window.workspace and behind(window) then
            local tiles = false
            for _, other in ipairs(windows_on(window.workspace.name)) do
                if other.address ~= gone and not loose(other) and not other.hidden then tiles = true end
            end
            if not tiles or not loose(window) or maximized(window) then layer(window, false) end
        end
    end
end

hl.on("window.close", function(window) unbury(window and window.address) end)
hl.on("window.move_to_workspace", function() unbury() end)
hl.on("window.open", function() unbury() end)
-- 2 is focus given by a key binding (Super+arrows and the like).
hl.on("window.active", function(window, reason)
    if window and reason == 2 then modern.go_to(window.address) end
end)

function modern.activate(address)
    local window = target(address)
    if not window then return end
    local seat = viewed(window)
    if seat and seat.kind == "r" then
        tell("focuspick," .. window.address)
        return
    end
    if not on_desktop(window) then
        modern.unhide(address)
        return
    end
    local active = hl.get_active_window()
    if active and active.address == window.address and not behind(window) then
        modern.hide(address)
    else
        focus(window)
        run(d.window.alter_zorder({ mode = "top", window = window }))
        modern.go_to(address)
    end
end

function modern.raise(address)
    local window = target(address)
    local seat = viewed(window)
    if seat and seat.kind == "r" then
        tell("focuspick," .. window.address)
        return
    end
    if not on_desktop(window) then return end
    focus(window)
    run(d.window.alter_zorder({ mode = "top", window = window }))
    modern.go_to(address)
end

-- A floating window, back to the middle of the screen.
function modern.center(address)
    local window = target(address)
    if not on_desktop(window) or not window.floating or maximized(window) then return end
    local area = usable_area(window.monitor)
    local frame = frame_of(window)
    local w, h = math.min(frame.w, area.w), math.min(frame.h, area.h)
    place_frame(window, area.x + math.floor((area.w - w) / 2 + 0.5), area.y + math.floor((area.h - h) / 2 + 0.5), w, h)
    modern.raise(window.address)
end

-- Let go on a desktop button: the window goes there. A floating one keeps the
-- place it was picked up from.
function modern.drop(address, desktop)
    local window, was = target(address), remembered[address]
    if not window then return end
    if window.workspace.id ~= desktop then
        detach(window)
        local tile = release(window)
        run(d.window.move({ workspace = desktop, follow = false, window = window }))
        if tile then run(d.window.float({ action = "disable", window = window })) end
    end
    if was and was.floating then place(window, was.x, was.y, was.w, was.h) end
end

-- The taskbar's "Tile Windows Horizontally" and "Cascade Windows": both lift
-- the desktop's windows out of the tiling and place them by hand.
function modern.arrange(mode)
    local desktop = current_workspace()
    if not desktop then return end
    if saved[desktop] ~= nil then
        modern.focus_leave(desktop)
        tell("focusoff," .. desktop)
    end
    local list = windows_on(tostring(desktop))
    -- Bottom of the pile first.
    table.sort(list, function(a, b) return a.focus_history_id > b.focus_history_id end)
    for i, window in ipairs(list) do
        unmaximize(window)
        detach(window)
        if not window.floating then run(d.window.float({ action = "enable", window = window })) end
        local area = usable_area(window.monitor)
        if mode == "columns" then
            local width = math.floor(area.w / #list)
            place_frame(window, area.x + (i - 1) * width, area.y, width, area.h)
        else
            local w, h = math.floor(area.w * 0.55 + 0.5), math.floor(area.h * 0.65 + 0.5)
            local x = 24 + ((i - 1) * 32) % math.max(32, area.w - w - 24)
            local y = 16 + ((i - 1) * 32) % math.max(32, area.h - h - 16)
            place_frame(window, area.x + x, area.y + y, w, h)
        end
        run(d.window.alter_zorder({ mode = "top", window = window }))
    end
    if #list > 0 then focus(list[#list]) end
end

function modern.send(workspace, address)
    local window = target(address)
    if not window then return end
    detach(window)
    local tile = release(window)
    run(d.window.move({ workspace = workspace, follow = false, window = window }))
    if tile then run(d.window.float({ action = "disable", window = window })) end
end

function modern.cycle(step)
    local desktop = current_workspace()
    local active = hl.get_active_window()
    if not desktop then return end
    local list = windows_on(tostring(desktop))
    if saved[desktop] ~= nil then
        for _, window in ipairs(windows_on(RING .. desktop)) do
            if not window.hidden then list[#list + 1] = window end
        end
        table.sort(list, function(a, b) return tostring(a.stable_id) < tostring(b.stable_id) end)
    end
    if #list == 0 then return end
    local index = 1
    for i, window in ipairs(list) do
        if active and window.address == active.address then index = i end
    end
    local next = list[(index - 1 + step) % #list + 1]
    local seat = viewed(next)
    if seat and seat.kind == "r" then
        tell("focuspick," .. next.address)
        return
    end
    focus(next)
    run(d.window.alter_zorder({ mode = "top", window = next }))
end

-- Arrows with Alt: a tiled window trades places, a floating one snaps to that half.
function modern.move(direction)
    local window = hl.get_active_window()
    if not on_desktop(window) then return end
    if viewed(window) then
        tell("focusmove," .. window.address .. "," .. direction)
        return
    end
    if not window.floating then
        run(d.window.swap({ direction = direction }))
        return
    end
    local area = usable_area(window.monitor)
    local x, y, w, h = area.x, area.y, area.w, area.h
    if direction == "left" or direction == "right" then
        w = area.w / 2
        if direction == "right" then x = area.x + w end
    else
        h = area.h / 2
        if direction == "down" then y = area.y + h end
    end
    place(window, x, y, w, h)
end

local STEP = 48

-- Right and down make the window bigger, left and up smaller, on either side of a split.
function modern.resize(direction)
    local window = hl.get_active_window()
    if not window then return end
    local dx = direction == "right" and STEP or direction == "left" and -STEP or 0
    local dy = direction == "down" and STEP or direction == "up" and -STEP or 0
    if viewed(window) then
        tell("focusresize," .. window.address .. "," .. direction)
        return
    end
    if not window.floating then
        -- Hyprland moves the divider the way of the sign, which shrinks the far side.
        local area = usable_area(window.monitor)
        local slack = theme.gap.window + theme.border + 2
        local at, size = window.at, window.size
        if at.x + size.x >= area.x + area.w - slack and at.x > area.x + slack then dx = -dx end
        if at.y + size.y >= area.y + area.h - slack and at.y > area.y + slack then dy = -dy end
    end
    run(d.window.resize({ x = dx, y = dy, relative = true, window = window }))
end

-- Where the next window goes: wherever it falls, beside the one in use, or
-- below it. It holds until a window opens.
local NEXT = { [""] = "v", v = "h", h = "" }
local split = ""

local function set_split(way)
    split = way
    if plug("tell") then hl.plugin.modern.tell("split," .. way) end
end

function modern.split_preference()
    if not on_desktop(hl.get_active_window()) and split == "" then return end
    local way = NEXT[split]
    run(d.layout("preselect " .. ({ v = "r", h = "d", [""] = "none" })[way]))
    set_split(way)
end

hl.on("window.open", function()
    if split ~= "" then set_split("") end
end)

function modern.resize_mode()
    local window = hl.get_active_window()
    local seat = viewed(window)
    -- The focus view sizes a lone middle tile and the ring by itself.
    if seat and seat.kind ~= "s" then return end
    if on_desktop(window) then run(d.submap("resize")) end
end

-- Stacks. The frame plugin pictures what is showing just before it changes, for
-- the transition, and draws the pill that steps through them.
local function picture(window)
    if window and plug("snapshot") then hl.plugin.modern.snapshot(window.address) end
end

-- Show the stack's window at `index`, counted from 1.
function modern.stack_show(address, index)
    local window = target(address)
    local group = window and window.group
    if not group or index == group.current_index then return end
    picture(group.current)
    run(d.group.active({ index = index, window = window }))
    -- The group's window changed under us: ask again for the one now showing.
    local shown = target(address)
    if shown and shown.group and shown.group.current then focus(shown.group.current) end
end

function modern.stack_next(address, step)
    local window = target(address)
    local group = window and window.group
    if not group then return end
    step = step or 1
    -- Forward even where the order wraps back to the first.
    if plug("stack_step") then hl.plugin.modern.stack_step(step) end
    modern.stack_show(address, (group.current_index - 1 + step) % group.size + 1)
end

-- Take a window out of its stack, into a place of its own beside it.
function modern.unstack(address)
    local window = target(address)
    if not window or not window.group or window.group.size < 2 then return end
    detach(window)
    focus(window)
end

-- Put `window` on top of `onto`, in the slot `onto` has.
local function join(window, onto)
    picture(onto)
    -- Closing a stacked window can leave a group of one; clear it before joining.
    if window.group then run(d.group.toggle({ window = window })) end
    if not onto.group then run(d.group.toggle({ window = onto })) end
    onto.group:add(window)
    focus(window)
end

-- Stack the window in use with its nearest tiled neighbour, or take it out of its stack.
function modern.stack()
    local window = hl.get_active_window()
    if not on_desktop(window) or window.floating then return end
    if window.group and window.group.size > 1 then
        modern.unstack(window.address)
        return
    end
    if saved[window.workspace.id] ~= nil then return end
    local function centre(w) return w.at.x + w.size.x / 2, w.at.y + w.size.y / 2 end
    local mx, my = centre(window)
    local nearest, best
    for _, other in ipairs(windows_on(window.workspace.name)) do
        if other.address ~= window.address and not other.floating and not other.hidden then
            local x, y = centre(other)
            local away = (x - mx) ^ 2 + (y - my) ^ 2
            if not best or away < best then nearest, best = other, away end
        end
    end
    if nearest then join(window, nearest) end
end

function modern.cycle_stack(step)
    local window = hl.get_active_window()
    if window and window.group and window.group.size > 1 then modern.stack_next(window.address, step) end
end

---------------------------------------------------------------------------
-- Equalize and rotate. Dwindle can only adjust the split above the window in
-- use, so read the tree back from the window boxes and build it again.
---------------------------------------------------------------------------

-- `measure(box, axis)`: how much of a side's box a split shares out.
local function split_tree(boxes, measure)
    if #boxes == 1 then return { window = boxes[1].window, box = boxes[1] } end
    for _, axis in ipairs({ "x", "y" }) do
        local size = axis == "x" and "w" or "h"
        table.sort(boxes, function(a, b) return a[axis] < b[axis] end)
        local far = 0
        for i = 1, #boxes - 1 do
            far = math.max(far, boxes[i][axis] + boxes[i][size])
            if far <= boxes[i + 1][axis] then
                local first, second = {}, {}
                for j, box in ipairs(boxes) do
                    table.insert(j <= i and first or second, box)
                end
                local a, b = split_tree(first, measure), split_tree(second, measure)
                if not a or not b then return nil end
                local x = math.min(a.box.x, b.box.x)
                local y = math.min(a.box.y, b.box.y)
                local box = {
                    x = x,
                    y = y,
                    w = math.max(a.box.x + a.box.w, b.box.x + b.box.w) - x,
                    h = math.max(a.box.y + a.box.h, b.box.y + b.box.h) - y,
                }
                local one, other = measure(a.box, axis), measure(b.box, axis)
                return { axis = axis, a = a, b = b, box = box, share = one / (one + other) }
            end
        end
    end
    return nil
end

-- The tree of a tiling, from its windows' frames. Dwindle's own boxes meet: a
-- frame stops half a gap short of each side that has a neighbour.
local function tree_of(boxes)
    local left, top, right, bottom = math.huge, math.huge, -math.huge, -math.huge
    for _, box in ipairs(boxes) do
        left, top = math.min(left, box.x), math.min(top, box.y)
        right, bottom = math.max(right, box.x + box.w), math.max(bottom, box.y + box.h)
    end
    local half, nodes = theme.gap.window / 2, {}
    for i, box in ipairs(boxes) do
        local l = box.x > left + 1 and half or 0
        local t = box.y > top + 1 and half or 0
        local r = box.x + box.w < right - 1 and half or 0
        local b = box.y + box.h < bottom - 1 and half or 0
        nodes[i] = { window = box.window, x = box.x - l, y = box.y - t, w = box.w + l + r, h = box.h + t + b }
    end
    -- Stock dwindle splits a box, gaps and all; the patched one (the same build
    -- that presents windows) splits what shows, so the halves come out even.
    local shown = plug("present") ~= nil
    return split_tree(nodes, function(box, axis)
        local size = axis == "x" and "w" or "h"
        local room = box[size]
        if shown then
            if box[axis] > (axis == "x" and left or top) + 1 then room = room - half end
            if box[axis] + box[size] < (axis == "x" and right or bottom) - 1 then room = room - half end
        end
        return room
    end)
end

local function span(node, axis)
    if node.window then return 1 end
    local a, b = span(node.a, axis), span(node.b, axis)
    if node.axis == axis then return a + b end
    return math.max(a, b)
end

local function leaf(node)
    return node.window or leaf(node.a)
end

-- `first` already fills the node's box; put the other side of each split back beside it.
local function build(node)
    if node.window then return end
    local first, second = leaf(node.a), leaf(node.b)
    focus(first)
    -- A window goes back to the tile its middle is over, so put it over `first`.
    local over, held = frame_of(target(first.address)), target(second.address)
    run(d.window.move({
        x = math.floor(over.x + (over.w - held.size.x) / 2),
        y = math.floor(over.y + (over.h - held.size.y) / 2),
        relative = false,
        window = held,
    }))
    run(d.window.float({ action = "disable", window = second }))
    focus(second)
    -- Frames, not surfaces: only some windows have a title bar above theirs.
    local a, b = frame_of(target(first.address)), frame_of(target(second.address))
    local side_by_side = math.abs(a.y - b.y) < 2
    if side_by_side ~= (node.axis == "x") then run(d.layout("togglesplit")) end
    a, b = frame_of(target(first.address)), frame_of(target(second.address))
    local key = node.axis
    if b[key] < a[key] then run(d.layout("swapsplit")) end
    run(d.layout(string.format("splitratio %.3f exact", math.max(0.2, math.min(1.8, 2 * node.share)))))
    build(node.a)
    build(node.b)
end

local function rearrange(change)
    local desktop = current_workspace()
    local active = hl.get_active_window()
    if not desktop or saved[desktop] ~= nil then return end
    local boxes = {}
    for _, window in ipairs(windows_on(tostring(desktop))) do
        if window.fullscreen and window.fullscreen ~= 0 then return end
        if not window.floating and not window.hidden then
            local box = frame_of(window)
            box.window = window
            boxes[#boxes + 1] = box
        end
    end
    if #boxes < 2 then return end
    local tree = tree_of(boxes)
    if not tree then return end
    change(tree)
    local root = leaf(tree)
    for _, box in ipairs(boxes) do
        if box.window.address ~= root.address then
            run(d.window.float({ action = "enable", window = box.window }))
        end
    end
    build(tree)
    if active then focus(target(active.address)) end
end

-- Three columns become thirds, not a half and two quarters.
local function equalize(node)
    if node.window then return end
    local a, b = span(node.a, node.axis), span(node.b, node.axis)
    node.share = a / (a + b)
    equalize(node.a)
    equalize(node.b)
end

local function rotate(node)
    if node.window then return end
    node.axis = node.axis == "x" and "y" or "x"
    rotate(node.a)
    rotate(node.b)
end

function modern.equalize() rearrange(equalize) end
function modern.rotate() rearrange(rotate) end

---------------------------------------------------------------------------
-- The focus view. The shell works it out with the prototype's own rules
-- (focus/kernel.mjs) and says where every window goes; this moves them. The
-- ring's windows wait, at their laid-out size, on a special workspace where the
-- shell can still show them; the middle ones float where they are told. Kept in
-- a file so that a reload does not strand a window.
---------------------------------------------------------------------------

local STORE = (os.getenv("XDG_RUNTIME_DIR") or "/tmp") .. "/modern-focus-"
    .. (os.getenv("HYPRLAND_INSTANCE_SIGNATURE") or "") .. ".lua"

local function seat_plugin(address, kind)
    if hl.plugin.modern and hl.plugin.modern.seat then hl.plugin.modern.seat(address, kind) end
end

local function dump(value)
    if type(value) == "string" then return string.format("%q", value) end
    if type(value) ~= "table" then return tostring(value) end
    local out = {}
    for k, v in pairs(value) do out[#out + 1] = "[" .. dump(k) .. "]=" .. dump(v) end
    return "{" .. table.concat(out, ",") .. "}"
end

-- Where the view is on, the gaps are the shell's: no resizing by the borders.
local function borders()
    local desktop = current_workspace()
    hl.config({ general = { resize_on_border = saved[desktop] == nil } })
end

hl.on("workspace.active", borders)

-- The spring, unless the desktop on screen is in the focus view.
local function settle()
    travel(saved[current_workspace()] ~= nil and "view" or "spring")
end

hl.on("workspace.active", settle)

local function persist()
    borders()
    local file = io.open(STORE, "w")
    if not file then return end
    file:write("return " .. dump({ seats = seats, saved = saved }))
    file:close()
end

do
    local chunk = loadfile(STORE)
    local ok, kept = false, nil
    if chunk then ok, kept = pcall(chunk) end
    if ok and kept then
        seats, saved = kept.seats, kept.saved
        for address, s in pairs(seats) do seat_plugin(address, s.kind) end
    end
end

-- The desktop's tiling as it stands, by address, to build again on leaving.
-- A tree of boxes as addresses and sizes, as retile takes it.
local function plain_tree(node)
    if node.window then return { window = node.window.address, w = node.box.w, h = node.box.h } end
    return { axis = node.axis, share = node.share, a = plain_tree(node.a), b = plain_tree(node.b) }
end

local function tiling(desktop)
    for _, window in ipairs(windows_on(tostring(desktop))) do
        if not window.floating then unmaximize(window) end
    end
    local boxes = {}
    for _, window in ipairs(windows_on(tostring(desktop))) do
        if not window.floating and not window.hidden then
            local box = frame_of(window)
            box.window = window
            boxes[#boxes + 1] = box
        end
    end
    local tree = #boxes > 0 and tree_of(boxes)
    return tree and plain_tree(tree) or false
end

function release(window)
    local s = seats[window.address]
    if not s then return false end
    seats[window.address] = nil
    seat_plugin(window.address, "")
    if plug("unpresent") then hl.plugin.modern.unpresent(window.address, 0) end
    tell("focusgone," .. window.address)
    persist()
    return s.kind ~= "f"
end

-- Super+V on a window of the view: out of it to float by hand, or back in.
function view_float(window)
    local s = seats[window.address]
    if s.kind == "f" then
        seats[window.address] = nil
        seat_plugin(window.address, "")
        tell("focusfloat," .. window.address .. ",0")
    else
        s.kind = "f"
        seat_plugin(window.address, "f")
        unmaximize(window)
        detach(window)
        float_centred(window)
        run(d.window.alter_zorder({ mode = "top", window = window }))
        tell("focusfloat," .. window.address .. ",1")
    end
    persist()
end

-- `entries`: { address, kind, x, y, w, h [, sx, sy, sw, sh] }, frames in layout
-- pixels. The kind is "c" or "s" (shared) for the middle and "r" for the ring,
-- whose windows also say the slot they show in.
function modern.focus_apply(desktop, entries, focused)
    local fresh = saved[desktop] == nil
    if fresh then saved[desktop] = tiling(desktop) end
    settle()
    local middle = {}
    -- The ring goes first, to be out of the way of the middle.
    for _, e in ipairs(entries) do
        local address, kind = e[1], e[2]
        local window = target(address)
        if window and kind == "r" then
            unmaximize(window)
            -- Drawn into its slot where the compositor can; it goes there from where it is now.
            local shown = plug("present") ~= nil
            if shown then present(address, e[7], e[8], e[9], e[10], e[5], e[6]) end
            if not window.floating then run(d.window.float({ action = "enable", window = window })) end
            if shown then
                -- It stays on the desktop, as large as it is laid out, in the middle of the screen.
                if window.workspace.name == RING .. desktop then
                    run(d.window.move({ workspace = desktop, follow = false, window = window }))
                end
                local screen = window.monitor
                place_frame(window, screen.x + math.floor((screen.width / screen.scale - e[5]) / 2),
                    screen.y + math.floor((screen.height / screen.scale - e[6]) / 2), e[5], e[6])
            else
                if window.workspace.name ~= RING .. desktop then
                    run(d.window.move({ workspace = RING .. desktop, follow = false, window = window }))
                end
                place_frame(window, e[3], e[4], e[5], e[6])
            end
            seats[address] = { desktop = desktop, kind = kind, sx = e[7], sy = e[8], sw = e[9], sh = e[10] }
            seat_plugin(address, kind)
        elseif window then
            middle[#middle + 1] = e
        end
    end
    for _, e in ipairs(middle) do
        local address, kind = e[1], e[2]
        local window, was = target(address), seats[address]
        if window.workspace.name == RING .. desktop then
            -- It grows out of the slot it was shown in.
            if was and was.sw then place(window, was.sx, was.sy, was.sw, was.sh) end
            run(d.window.move({ workspace = desktop, follow = false, window = window }))
        elseif not window.floating then
            run(d.window.float({ action = "enable", window = window }))
        end
        seats[address] = { desktop = desktop, kind = kind }
        seat_plugin(address, kind)
        window = target(address)
        if not maximized(window) then place_frame(window, e[3], e[4], e[5], e[6]) end
        unpresent(address)
        -- Coming in, the middle goes over anything floating by hand.
        if fresh then run(d.window.alter_zorder({ mode = "top", window = window })) end
    end
    for _, e in ipairs(entries) do
        local window = target(e[1])
        if window then tell("focusbar," .. e[1] .. "," .. bar_height(window)) end
    end
    if focused and current_workspace() == desktop then
        local window, active = target(focused), hl.get_active_window()
        if window and (not active or active.address ~= focused) then focus(window) end
    end
    persist()
end

-- The tiling as it was, less what has gone, plus what has come since.
local function retile(desktop, tree, tiles)
    local active = hl.get_active_window()
    for _, window in ipairs(windows_on(tostring(desktop))) do
        if not window.floating and not window.hidden then tiles[window.address] = true end
    end
    local seen = {}
    local function prune(node)
        if not node then return nil end
        if node.window then
            if not tiles[node.window] or seen[node.window] then return nil end
            seen[node.window] = true
            return node
        end
        local a, b = prune(node.a), prune(node.b)
        if a and b then
            node.a, node.b = a, b
            return node
        end
        return a or b
    end
    tree = prune(tree or nil)
    local fresh = {}
    for _, window in ipairs(windows_on(tostring(desktop))) do
        if tiles[window.address] and not seen[window.address] then fresh[#fresh + 1] = window end
    end
    for _, window in ipairs(fresh) do
        local new = { window = window.address, w = window.size.x, h = window.size.y }
        if not tree then
            tree = new
        else
            local parent, last = nil, tree
            while not last.window do parent, last = last, last.b end
            local wide = (last.w or 2) >= (last.h or 1)
            local split = { axis = wide and "x" or "y", share = 0.5, a = last, b = new }
            if parent then parent.b = split else tree = split end
        end
    end
    if not tree then return end
    local function resolve(node)
        if node.window then return { window = target(node.window) } end
        return { axis = node.axis, share = node.share or 0.5, a = resolve(node.a), b = resolve(node.b) }
    end
    local live = resolve(tree)
    local root = live
    while not root.window do root = root.a end
    for address in pairs(tiles) do
        local window = target(address)
        if window and address ~= root.window.address and not window.floating then
            run(d.window.float({ action = "enable", window = window }))
        end
    end
    local first = target(root.window.address)
    if first.floating then run(d.window.float({ action = "disable", window = first })) end
    build(live)
    if active then
        local window = target(active.address)
        if window and on_desktop(window) then focus(window) end
    end
end

function modern.focus_leave(desktop)
    local tree, tiles = saved[desktop], {}
    if tree == nil then return end
    for address, s in pairs(seats) do
        if s.desktop == desktop then
            local window = target(address)
            seats[address] = nil
            seat_plugin(address, "")
            if window and s.kind ~= "f" then
                if window.workspace.name == RING .. desktop then
                    run(d.window.move({ workspace = desktop, follow = false, window = window }))
                end
                window = target(address)
                if window.workspace.id == desktop then tiles[address] = true end
            end
        end
    end
    -- Anything left waiting that no seat knows about.
    for _, window in ipairs(windows_on(RING .. desktop)) do
        if not window.hidden then
            run(d.window.move({ workspace = desktop, follow = false, window = window }))
            tiles[window.address] = true
        end
    end
    saved[desktop] = nil
    retile(desktop, tree, tiles)
    -- The ring glides out of its slots to where the tiling has put it.
    for address in pairs(tiles) do unpresent(address) end
    persist()
    -- Once they have glided back.
    hl.timer(settle, { timeout = 420, type = "oneshot" })
end

-- The ring as a drag over it has it: { address, x, y, w, h }. No size: put away.
function modern.focus_small(entries)
    for _, e in ipairs(entries) do
        local seat = seats[e[1]]
        if seat and seat.kind == "r" then present(e[1], e[2], e[3], e[4], e[5]) end
    end
end

-- A middle tile in hand is unseen, and the others show how a drop would leave them.
-- A saved layout put onto a desktop. Each entry is { address, kind, x, y, w, h,
-- front }: "t" tiled, "f" floating or "h" hidden, and the window it is stacked
-- behind.
function modern.layout_apply(desktop, entries)
    if saved[desktop] ~= nil then
        modern.focus_leave(desktop)
        tell("focusoff," .. desktop)
    end
    -- Everything comes off the tiling first, so it goes back as onto an empty desktop.
    for _, e in ipairs(entries) do
        local window = target(e[1])
        if window then
            unmaximize(window)
            detach(window)
            release(window)
            window = target(e[1])
            if window.workspace.id ~= desktop then
                run(d.window.move({ workspace = desktop, follow = false, window = window }))
            end
            window = target(e[1])
            if not window.floating then run(d.window.float({ action = "enable", window = window })) end
        end
    end
    local boxes, tiles = {}, {}
    for _, e in ipairs(entries) do
        if e[2] == "t" and e[7] == "" and target(e[1]) then
            boxes[#boxes + 1] = { window = { address = e[1] }, x = e[3], y = e[4], w = e[5], h = e[6] }
            tiles[e[1]] = true
        end
    end
    local tree = #boxes > 0 and tree_of(boxes)
    retile(desktop, tree and plain_tree(tree) or nil, tiles)
    for _, e in ipairs(entries) do
        local window = target(e[1])
        if window and (e[2] == "f" or e[2] == "b") then
            -- A saved frame has no console strip in it: the app keeps its size.
            local edge, bar = theme.border, bar_height(window)
            place(window, e[3] + edge, e[4] + edge + bar, e[5] - 2 * edge, e[6] - 2 * edge - bar)
            run(d.window.alter_zorder({ mode = "top", window = window }))
            if e[2] == "b" then layer(target(e[1]), true) end
        elseif window and e[7] ~= "" then
            local front = target(e[7])
            run(d.window.float({ action = "disable", window = window }))
            if front then
                join(target(e[1]), front)
                focus(front)
                modern.stack_show(e[7], 1)
            end
        end
    end
    for _, e in ipairs(entries) do
        if e[2] == "h" and target(e[1]) then modern.hide(e[1]) end
    end
end

function modern.focus_lift(address, on)
    if hl.plugin.modern and hl.plugin.modern.ghost and target(address) then hl.plugin.modern.ghost(address, on) end
end

function modern.focus_preview(entries)
    for _, e in ipairs(entries) do
        local window = target(e[1])
        if window then place_frame(window, e[2], e[3], e[4], e[5]) end
    end
end

-- "Send to the ring" on a middle tile's controls.
function modern.focus_ring(address)
    tell("focusring," .. address)
end

hl.on("window.close", function(window)
    if window and seats[window.address] then
        seats[window.address] = nil
        persist()
    end
end)

---------------------------------------------------------------------------
-- A tiled window picked up by its grab handle. It waits off the tiling while
-- the others close up, and is slipped back in, unseen, wherever the pointer
-- asks, so what is previewed is the real layout. The shell draws the slot, the
-- chip and "Stack here".
---------------------------------------------------------------------------

local EDGE, ARM, HOLD = 0.3, 32, 12
local SIDES = { left = "l", right = "r", top = "u", bottom = "d" }
local carried, held

-- The snapshot tiles: window -> { room, name, refuses = { [window] = true } }.
local holds = {}
function modern.holds(list) holds = list end

local function tiles(desktop, but)
    local out = {}
    for _, window in ipairs(windows_on(tostring(desktop))) do
        if not window.floating and not window.hidden and window.address ~= but then
            out[window.address] = frame_of(window)
        end
    end
    return out
end

local function inside(box, x, y)
    return box and x >= box.x and x <= box.x + box.w and y >= box.y and y <= box.y + box.h
end

local function zone_at(box, x, y)
    local rx, ry = (x - box.x) / math.max(1, box.w), (y - box.y) / math.max(1, box.h)
    local nearest, side = math.min(rx, 1 - rx, ry, 1 - ry), "center"
    if nearest < EDGE then
        side = nearest == rx and "left" or nearest == 1 - rx and "right" or nearest == ry and "top" or "bottom"
    end
    return side
end

-- The tile under the point, or within a gap of it, and which part of it.
local function drop_at(panes, x, y)
    local best, nearest = nil, theme.gap.window
    for address, box in pairs(panes) do
        local away = math.max(box.x - x, 0, x - box.x - box.w, box.y - y, y - box.y - box.h)
        if away <= nearest then best, nearest = address, away end
    end
    return best and { target = best, zone = zone_at(panes[best], x, y) }
end

local function ghost(on)
    if plug("ghost") then hl.plugin.modern.ghost(carried.address, on) end
end

local function ghost_window(address)
    if plug("ghost") and target(address) then hl.plugin.modern.ghost(address, true) end
end

local function say(slot, onto, label)
    if not plug("tell") then return end
    local function text(b)
        return b and string.format("%d,%d,%d,%d", b.x, b.y, b.w, b.h) or "0,0,0,0"
    end
    hl.plugin.modern.tell("preview," .. carried.address .. "," .. text(slot) .. "," .. text(onto) .. "," .. (label or ""))
end

local function lift()
    local window = target(carried.address)
    if window and on_desktop(window) then
        run(d.window.move({ workspace = "special:held-" .. window.workspace.id, follow = false, window = window }))
    end
end

-- Back into the tiling on `desktop`: on the `side` of `onto`, or wherever it falls.
local function insert(desktop, onto, side)
    lift()
    local pane = onto and target(onto)
    if pane then
        -- The start screen holds the keyboard while something is placed from it,
        -- and Hyprland then focuses no window: the plugin does.
        if carried.placing and plug("split_on") then hl.plugin.modern.split_on(pane.address) else focus(pane) end
        run(d.layout("preselect " .. SIDES[side]))
    end
    local window = target(carried.address)
    if window then run(d.window.move({ workspace = desktop, follow = false, window = window })) end
end

-- The middle of a snapshot tile takes the window inside it, where it may go.
local function into_snapshot(drop)
    local tile = drop and drop.zone == "center" and holds[drop.target]
    if not tile then return end
    local refused
    if carried.placing then refused = carried.refuses[drop.target] else refused = tile.refuses[carried.address] end
    if not refused then drop.zone, drop.room, drop.label = "into", tile.room, "Move into " .. tile.name end
end

local function middle(zone) return zone == "center" or zone == "into" end

-- Show what a release here would do.
local function show(drop, bare, x, y, panes)
    local desktop = carried.desktop
    local choice = { drop = drop, x = x, y = y, from = drop and panes[drop.target], bare = bare }
    carried.choice = choice
    if drop and not middle(drop.zone) then
        insert(desktop, drop.target, drop.zone)
        ghost(true)
        choice.slot = frame_of(target(carried.address))
        say(choice.slot)
    elseif drop then
        lift()
        say(nil, tiles(desktop, carried.address)[drop.target], drop.label)
    elseif bare then
        -- A desktop with no tiles: show the place it gets.
        insert(desktop)
        ghost(true)
        choice.slot = frame_of(target(carried.address))
        say(choice.slot)
    else
        lift()
        say()
    end
    if carried.placing then
        tell("placing," .. (drop and drop.zone or bare and "only" or "") .. "," .. (drop and drop.target or ""))
    end
end

local function aim(x, y)
    local window = target(carried.address)
    local desktop = current_workspace()
    if not window or not desktop then return end
    carried.armed = carried.armed or (x - carried.from.x) ^ 2 + (y - carried.from.y) ^ 2 >= ARM * ARM
    -- Carried to another desktop, it is that one's tiles that are aimed at.
    if desktop ~= carried.desktop then
        lift()
        carried.desktop, carried.choice = desktop, nil
        carried.lifted = tiles(desktop, carried.address)
    end

    local monitor = hl.get_active_monitor()
    local nowhere = not carried.armed or (monitor and y < usable_area(monitor).y)
    for _, other in ipairs(windows_on(tostring(desktop))) do
        if other.floating and not other.hidden and other.address ~= carried.address and inside(frame_of(other), x, y) then
            nowhere = true
        end
    end

    -- A choice stands while the pointer stays where it was made, though the tiles have moved.
    local last = carried.choice
    if last and not nowhere then
        local drop = last.drop
        if (x - last.x) ^ 2 + (y - last.y) ^ 2 <= (drop and HOLD * HOLD or 0) then return end
        if drop and inside(last.slot, x, y) then return end
        if drop and middle(drop.zone) and inside(last.from, x, y) and zone_at(last.from, x, y) == "center" then return end
    end

    local panes = tiles(desktop, carried.address)
    local bare = not next(carried.lifted)
    local drop
    if not nowhere and (bare or drop_at(carried.lifted, x, y)) then drop = drop_at(panes, x, y) end
    into_snapshot(drop)
    local same = last and (last.drop and last.drop.target) == (drop and drop.target)
        and (last.drop and last.drop.zone) == (drop and drop.zone) and last.bare == (bare and not nowhere)
    if same then return end

    show(drop, bare and not nowhere, x, y, panes)
end

local function parent_of(node, address)
    if node.window then return nil end
    for index, child in ipairs({ node.a, node.b }) do
        if child.window and child.window.address == address then return node, index end
    end
    local found, index = parent_of(node.a, address)
    if found then return found, index end
    return parent_of(node.b, address)
end

-- Put everything back as it was before the lift.
local function put_back()
    local desktop, tree = carried.home, carried.tree
    lift()
    if current_workspace() ~= desktop then run(d.focus({ workspace = desktop })) end
    local parent, index
    if tree then parent, index = parent_of(tree, carried.address) end
    local sibling = parent and (index == 1 and parent.b or parent.a)
    if sibling and sibling.window then
        local side = parent.axis == "x" and (index == 1 and "left" or "right") or (index == 1 and "top" or "bottom")
        insert(desktop, sibling.window.address, side)
        run(d.layout(string.format("splitratio %.3f exact", math.max(0.2, math.min(1.8, 2 * parent.share)))))
    else
        insert(desktop)
        -- Deeper in the tree: build it again, as equalize does.
        if tree and not tree.window then
            local root = leaf(tree)
            for _, box in ipairs(carried.boxes) do
                if box.window.address ~= root.address then
                    run(d.window.float({ action = "enable", window = target(box.window.address) }))
                end
            end
            build(tree)
        end
    end
    local window = target(carried.address)
    if not window then return end
    local other = carried.stacked and target(carried.stacked)
    if other then join(window, other) else focus(window) end
end

local function finish()
    ghost(false)
    say()
    carried = nil
end


function modern.tile_begin(address, x, y)
    local window = target(address)
    -- In the focus view the shell runs the drag.
    if viewed(window) then
        carried = { view = true, address = address }
        tell(string.format("focusdrag,begin,%s,%d,%d", address, x, y))
        return
    end
    if not on_desktop(window) or window.floating then return end
    if maximized(window) then return end
    carried = { address = window.address, from = { x = x, y = y }, desktop = window.workspace.id, home = window.workspace.id }
    travel("drag")
    carried.stacked = detach(window)
    local boxes = {}
    for _, other in ipairs(windows_on(window.workspace.name)) do
        if not other.floating and not other.hidden then
            local box = frame_of(target(other.address))
            box.window = target(other.address)
            boxes[#boxes + 1] = box
        end
    end
    carried.boxes = boxes
    if #boxes > 1 then carried.tree = tree_of({ table.unpack(boxes) }) end
    ghost(true)
    lift()
    carried.lifted = tiles(carried.desktop, carried.address)
    say()
end

-- A drag of a small tile, begun on the shell's surface: the plugin carries it.
function modern.tile_take(address, x, y)
    if not viewed(target(address)) or not (hl.plugin.modern and hl.plugin.modern.carry) then return end
    if not hl.plugin.modern.carry(address) then return end
    carried = { view = true, address = address }
    tell(string.format("focusdrag,begin,%s,%d,%d", address, x, y))
end

local function view_drag(phase, x, y)
    tell(string.format("focusdrag,%s,%s,%d,%d", phase, carried.address, x, y))
    if phase ~= "move" then carried = nil end
end

function modern.tile_move(x, y)
    if carried and carried.view then view_drag("move", x, y) elseif carried then aim(x, y) end
end

function modern.tile_end(x, y)
    if not carried then return end
    if carried.view then return view_drag("end", x, y) end
    aim(x, y)
    travel("spring")
    local window = target(carried.address)
    if not window then carried = nil return end
    local choice = carried.choice
    if choice and choice.drop and choice.drop.zone == "into" then
        insert(carried.desktop)
        ghost(false)
        window = target(carried.address)
        if window then run(d.window.move({ workspace = choice.drop.room, follow = false, window = window })) end
        local tile = target(choice.drop.target)
        if tile then focus(tile) end
    elseif choice and choice.drop and choice.drop.zone == "center" then
        local onto = target(choice.drop.target)
        insert(carried.desktop)
        ghost(false)
        window = target(carried.address)
        if onto and window then join(window, onto) end
    elseif choice and (choice.drop or choice.bare) then
        focus(window)
    else
        put_back()
    end
    finish()
end

function modern.tile_cancel()
    if not carried then return end
    if carried.view then return view_drag("cancel", 0, 0) end
    travel("spring")
    put_back()
    finish()
end

-- The focus view leaves the stand-in floating; it is dragged as a tile.
local function tiled(address)
    local window = target(address)
    if window and window.floating then run(d.window.float({ action = "disable", window = window })) end
    return target(address)
end

-- Something on its way from the start screen is dragged as a window is, the
-- shell's unseen stand-in (`address`) going where it would.
function modern.place_begin(address, refuses)
    local window, desktop = tiled(address), current_workspace()
    if not window or not desktop then return end
    carried = { address = window.address, from = { x = 0, y = 0 }, desktop = desktop, home = desktop,
        placing = true, armed = true, refuses = refuses or {} }
    carried.lifted = tiles(desktop, window.address)
    ghost(true)
    travel("drag")
end

-- The stand-in goes back out of sight.
function modern.place_park(address)
    local window = tiled(address)
    if window and window.workspace.name ~= "special:placing" then
        run(d.window.move({ workspace = "special:placing", follow = false, window = window }))
    end
end

function modern.place_move(x, y)
    if carried and carried.placing then aim(x, y) end
end

-- The keyboard's way of choosing: a part of a tile, or the empty desktop.
function modern.place_choose(onto, zone)
    if not carried or not carried.placing then return end
    lift()
    local panes = tiles(carried.desktop, carried.address)
    local drop = zone ~= "only" and panes[onto] and { target = onto, zone = zone } or nil
    into_snapshot(drop)
    show(drop, zone == "only", -1e9, -1e9, panes)
end

-- Let go: the stand-in holds the place until the real window is there.
function modern.place_end()
    if not carried or not carried.placing then return end
    travel("spring")
    local choice = carried.choice
    local drop = choice and choice.drop
    if drop or (choice and choice.bare) then
        held = { mark = carried.address, desktop = carried.desktop, zone = drop and drop.zone or "only",
            target = drop and drop.target, room = drop and drop.room }
        -- Only a tile of its own keeps the stand-in on the desktop.
        if held.zone == "center" or held.zone == "into" then modern.place_park(held.mark) end
    else
        modern.place_park(carried.address)
    end
    say()
    carried = nil
end

function modern.place_cancel()
    if not carried or not carried.placing then return end
    travel("spring")
    modern.place_park(carried.address)
    say()
    carried = nil
end

-- The focus view takes the stand-in as a window arriving on the desktop.
function modern.place_seat(address)
    local window, desktop = tiled(address), current_workspace()
    if not window or not desktop then return end
    ghost_window(address)
    run(d.window.move({ workspace = desktop, follow = false, window = window }))
end

-- The real window is open: it takes the place kept for it.
function modern.place_fill(address)
    local window, spot = target(address), held
    held = nil
    if not window or not spot then return end
    if window.floating then run(d.window.float({ action = "disable", window = window })) end
    local pane = spot.target and target(spot.target)
    if pane and pane.address == window.address then
        modern.place_park(spot.mark)
        return
    end
    if spot.zone == "into" then
        run(d.window.move({ workspace = spot.room, follow = false, window = target(address) }))
        if pane then focus(pane) end
        return
    end
    if spot.zone == "center" then
        if window.workspace.id ~= spot.desktop then
            run(d.window.move({ workspace = spot.desktop, follow = false, window = window }))
        end
        if pane then join(target(address), pane) end
        return
    end
    run(d.window.move({ workspace = "special:held-" .. spot.desktop, follow = false, window = window }))
    local mark = target(spot.mark)
    if on_desktop(mark) then
        -- Split the stand-in's own tile; closing it leaves that space to the window.
        focus(mark)
        run(d.layout("preselect r"))
    elseif pane then
        focus(pane)
        run(d.layout("preselect " .. SIDES[spot.zone]))
    end
    run(d.window.move({ workspace = spot.desktop, follow = false, window = target(address) }))
    modern.place_park(spot.mark)
    focus(target(address))
end

---------------------------------------------------------------------------
-- Keys. Each description reads "Section|What it does"; Super+/ lists them.
---------------------------------------------------------------------------

local function bind(keys, action, description, options)
    options = options or {}
    options.description = description
    hl.bind(keys, action, options)
end

local function call(name, ...)
    local args = { ... }
    return function() modern[name](table.unpack(args)) end
end

bind("SUPER + Space", d.global("modern:start"), "Desktop|Toggle the start screen")
bind("SUPER + slash", d.global("modern:keys"), "Desktop|Show keyboard shortcuts")
bind("SUPER + G", d.global("modern:agent"), "Desktop|Open the desktop agent")
bind("SUPER + F6", d.global("modern:region"), "Desktop|Go to the taskbar, then the desktop")
bind("SUPER + SHIFT + F6", d.global("modern:regionback"), "Desktop|The same, backwards")
hl.bind("SUPER + ALT + R", d.global("modern:reset"), { description = "Desktop|Reset every setting" })
bind("SUPER + grave", d.global("modern:console"), "Desktop|Open the focused app's agent")
bind("SUPER + Return", d.exec_cmd("foot"), "Desktop|Open a terminal")
bind("SUPER + SHIFT + BackSpace", d.exit(), "Desktop|Leave the desktop")
bind("SUPER + BackSpace", d.global("modern:up"), "Layout|Up a layer, out of a snapshot")

bind("SUPER + X", call("close"), "Windows|Close focused window")
bind("SUPER + V", call("float"), "Windows|Toggle tiling / floating")
bind("SUPER + F", call("maximize"), "Windows|Toggle maximize")
bind("SUPER + H", call("hide"), "Windows|Hide focused window")
bind("SUPER + U", call("unhide_last"), "Windows|Unhide the last hidden window")
bind("SUPER + ALT + U", d.global("modern:hidden"), "Windows|Pick a hidden window to unhide")
bind("SUPER + ALT + C", call("center"), "Windows|Center the floating window on screen")
bind("SUPER + ALT + V", call("raise_floating"), "Windows|Bring the floating windows to the front")
bind("SUPER + L", d.exec_cmd("command -v gnome-system-monitor >/dev/null && exec gnome-system-monitor || exec foot -e btop"),
    "Desktop|Open Task Manager")
bind("SUPER + SHIFT + Escape", d.global("modern:taskmgr"), "Desktop|Open Task Manager")

-- While the start screen is up the plain arrows are its own: all apps, back to
-- the tiles, and panning. The shell says when.
modern.start_open = false
for _, direction in ipairs({ "left", "right", "up", "down" }) do
    bind("SUPER + " .. direction, function()
        if modern.start_open then
            run(d.global("modern:start_" .. direction))
        elseif saved[current_workspace()] ~= nil then
            -- The shell knows where the small tiles are.
            tell("focusdir," .. direction)
        else
            run(d.focus({ direction = direction }))
        end
    end, "Focus|Focus the window " .. direction)
    bind("SUPER + ALT + " .. direction, call("move", direction), "Layout|Move the window " .. direction)
end
bind("SUPER + period", call("cycle", 1), "Focus|Focus next window")
bind("SUPER + comma", call("cycle", -1), "Focus|Focus previous window")

bind("SUPER + ALT + L", d.global("modern:save"), "Layout|Save this workspace as a layout")
bind("SUPER + ALT + F", d.global("modern:focus"), "Layout|Focus view: one window large, the rest around it")
bind("SUPER + ALT + Return", d.global("modern:focus_add"), "Layout|Focus view: add the small tile to the center, or send one back")
bind("SUPER + Y", d.layout("togglesplit"), "Layout|Toggle split direction of the focused window")
bind("SUPER + backslash", call("split_preference"), "Layout|Next window split: auto, beside or below")
bind("SUPER + ALT + Y", call("rotate"), "Layout|Rotate the tiling layout")
bind("SUPER + Z", call("equalize"), "Layout|Equalize tiling split sizes")
bind("SUPER + S", call("resize_mode"), "Layout|Resize mode: arrows size, Esc leaves")
bind("SUPER + ALT + S", call("stack"), "Layout|Stack with the nearest window, or unstack")
bind("SUPER + ALT + period", call("cycle_stack", 1), "Layout|Next window in the stack")
bind("SUPER + ALT + comma", call("cycle_stack", -1), "Layout|Previous window in the stack")

bind("SUPER + mouse:272", d.window.drag(), "Drag to move", { mouse = true })
bind("SUPER + mouse:273", d.window.resize(), "Drag to resize", { mouse = true })

for i = 1, 9 do
    bind("SUPER + " .. i, d.focus({ workspace = i }), "Desktops|Switch to workspace " .. i)
    bind("SUPER + ALT + " .. i, call("send", i), "Desktops|Move window to workspace " .. i)
end

hl.define_submap("resize", function()
    for _, direction in ipairs({ "left", "right", "up", "down" }) do
        bind(direction, call("resize", direction), "Resize|Size " .. direction, { repeating = true })
        bind("SUPER + " .. direction, call("resize", direction), "Resize|Size " .. direction, { repeating = true })
        bind("ALT + " .. direction, call("move", direction), "Resize|Move " .. direction, { repeating = true })
    end
    for _, key in ipairs({ "Escape", "Return", "SUPER + S" }) do
        bind(key, d.submap("reset"), "Resize|Leave resize mode")
    end
end)

local volume = "wpctl set-volume -l 1 @DEFAULT_AUDIO_SINK@ "
local held = { locked = true, repeating = true }
hl.bind("XF86AudioRaiseVolume", d.exec_cmd(volume .. "5%+"), held)
hl.bind("XF86AudioLowerVolume", d.exec_cmd(volume .. "5%-"), held)
hl.bind("XF86AudioMute", d.exec_cmd("wpctl set-mute @DEFAULT_AUDIO_SINK@ toggle"), { locked = true })
hl.bind("XF86MonBrightnessUp", d.exec_cmd("brightnessctl -e4 -n2 set 5%+"), held)
hl.bind("XF86MonBrightnessDown", d.exec_cmd("brightnessctl -e4 -n2 set 5%-"), held)

---------------------------------------------------------------------------
-- The shell itself
---------------------------------------------------------------------------

-- What this session is running without, said on screen by Hyprland itself, so
-- it shows with the shell down too.
local function report_missing()
    local missing = {}
    if not plug("style") then
        missing[#missing + 1] = "Window frames are off: the plugin did not build or load, so there are no title bars, "
            .. "stack pills or snap picker. Log: journalctl -b -t modern-plugin"
    end
    local patched = io.open("/opt/modern-hyprland/bin/Hyprland")
    if patched then patched:close() end
    if not patched then
        missing[#missing + 1] = "The patched Hyprland (/opt/modern-hyprland) is missing: this is the stock one. "
            .. "The focus view shows previews, and floating windows cannot drop behind tiles."
    end
    for _, text in ipairs(missing) do
        hl.notification.create({ text = "Modern OS: " .. text, timeout = 30000, icon = 0, color = "rgb(ffb454)" })
    end
end

-- Quickshell's crash reporter opens a window among yours; the report it writes
-- stays in ~/.cache/quickshell/crashes.
hl.on("window.open", function(window)
    if window and window.class == "org.quickshell" and window.title == "quickshell" then
        hl.dispatch(d.window.close({ window = "address:" .. window.address }))
    end
end)

hl.on("hyprland.start", function()
    hl.exec_cmd("sh '" .. here .. "/keep-running.sh' '" .. here .. "'")
    -- The plugin is loaded after the config is first read.
    hl.timer(report_missing, { timeout = 3000, type = "oneshot" })
end)

-- Lock, power, levels, media keys and screenshots.
assert(loadfile(here .. "/session/session.lua"))(here)
