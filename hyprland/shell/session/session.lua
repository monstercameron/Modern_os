-- What a daily desktop needs besides the windows: locking, power, on-screen
-- levels, media keys and screenshots. Loaded by ../hyprland.lua.
local here = ...
local d = hl.dsp

hl.config({
    misc = {
        -- A lock screen that died or was restarted takes the lock back. Until
        -- it does the screens stay covered.
        allow_session_lock_restore = true,
        -- Any key or movement wakes screens that idling turned off.
        key_press_enables_dpms = true,
        mouse_move_enables_dpms = true,
    },
})

local function script(name, args)
    return d.exec_cmd("'" .. here .. "/session/" .. name .. "'" .. (args and " " .. args or ""))
end

local function bind(keys, action, description, options)
    options = options or {}
    options.description = description
    hl.bind(keys, action, options)
end

-- Run directly, so locking works with the shell down.
bind("SUPER + CTRL + L", script("lock.sh"), "Desktop|Lock the screen")
bind("SUPER + Escape", d.global("modern:power"), "Desktop|Power menu")
bind("XF86PowerOff", d.global("modern:power"), "Desktop|Power menu")

bind("Print", script("shot.sh", "area"), "Desktop|Screenshot of an area or window")
bind("SUPER + SHIFT + S", script("shot.sh", "area"), "Desktop|The same, without a Print key")
bind("SHIFT + Print", script("shot.sh", "screen"), "Desktop|Screenshot of the screen")
bind("ALT + Print", script("shot.sh", "window"), "Desktop|Screenshot of the focused window")

-- The volume and brightness keys are bound in hyprland.lua; these show the
-- level beside what they do.
local seen = { locked = true, repeating = true }
for key, kind in pairs({
    XF86AudioRaiseVolume = "volume", XF86AudioLowerVolume = "volume", XF86AudioMute = "volume",
    XF86MonBrightnessUp = "brightness", XF86MonBrightnessDown = "brightness",
}) do
    hl.bind(key, d.global("modern:osd_" .. kind), seen)
end
hl.bind("XF86AudioMicMute", d.exec_cmd("wpctl set-mute @DEFAULT_AUDIO_SOURCE@ toggle"), { locked = true })
hl.bind("XF86AudioMicMute", d.global("modern:osd_mic"), { locked = true })

for key, name in pairs({
    XF86AudioPlay = "play", XF86AudioPause = "play", XF86AudioNext = "next", XF86AudioPrev = "previous",
}) do
    hl.bind(key, d.global("modern:media_" .. name), { locked = true })
end

bind("switch:on:Lid Switch", script("lid.sh"), "Desktop|Lock when the lid closes", { locked = true })

-- This computer's own screen, keyboard and touchpad settings, if any:
-- ~/.config/modern-shell/local.lua (see LOGIN.md).
local own = (os.getenv("XDG_CONFIG_HOME") or (os.getenv("HOME") .. "/.config")) .. "/modern-shell/local.lua"
local file = io.open(own)
if file then
    file:close()
    dofile(own)
end
