"""seed.py OUT  Write the demo's starting state: the settings, the saved layouts
and the session the shell restores (its own file formats, services/Layouts.qml).
"""
import json
import pathlib
import sys

out = pathlib.Path(sys.argv[1])
screen = {"w": 1800, "h": 1085}


def window(key, app, x, y, w, h, floating=False, stack="", snapshot=None):
    if not floating:
        # As a capture of real windows has them: 8 px round the screen and between.
        x0, x1 = x * screen["w"] + (4 if x else 8), (x + w) * screen["w"] - (4 if x + w < 0.999 else 8)
        y0, y1 = y * screen["h"] + (4 if y else 8), (y + h) * screen["h"] - (4 if y + h < 0.999 else 8)
        x, y, w, h = x0 / screen["w"], y0 / screen["h"], (x1 - x0) / screen["w"], (y1 - y0) / screen["h"]
    name = "snapshot" if snapshot else "modern:" + app
    entry = {"key": key, "app": name, "cls": name, "x": x, "y": y, "w": w, "h": h,
             "floating": floating, "below": False, "hidden": False, "stack": stack}
    if snapshot:
        entry["snapshot"] = snapshot
    return entry


def desktop(*windows):
    return {"screen": screen, "windows": list(windows), "view": None}


# The prototype's sample (features/snapshots/sample.js): Mail on the left, Chat
# over Calendar on the right.
workload = desktop(
    window("w-mail", "email", 0, 0, 0.5, 1),
    window("w-chat", "chat", 0.5, 0, 0.5, 0.5),
    window("w-calendar", "calendar", 0.5, 0.5, 0.5, 0.5),
)
writing = desktop(
    window("d-text", "text", 0, 0, 0.62, 1),
    window("d-notes", "notes", 0.62, 0, 0.38, 0.55),
    window("d-tasks", "tasks", 0.62, 0.55, 0.38, 0.45),
)


def layout(key, name, inside, at):
    return {"id": key, "name": name, "createdAt": at, "updatedAt": at, "desktop": inside}


layouts = [
    layout("sample-workload-b", "Workload B", workload, 1),
    layout("demo-writing-desk", "Writing desk", writing, 2),
]

first = desktop(
    window("notes", "notes", 0, 0, 0.28, 0.5),
    window("files", "files", 0, 0.5, 0.28, 0.5),
    window("snap", None, 0.28, 0, 0.44, 0.56,
           snapshot={"name": "Workload B", "origin": "sample-workload-b", "desktop": workload}),
    window("activity", "activity", 0.28, 0.56, 0.44, 0.44),
    window("music", "music", 0.72, 0, 0.28, 1),
    window("photos", "photos", 0.72, 0, 0.28, 1, stack="music"),
    window("calc", "calculator", 0.55, 0.29, 0.19, 0.48, floating=True),
)
# Put into focus view afterwards, round the first of them.
second = desktop(
    window("code", "code", 0, 0, 0.5, 1),
    window("terminal", "terminal", 0.5, 0, 0.25, 0.5),
    window("browser", "browser", 0.75, 0, 0.25, 0.5),
    window("tasks", "tasks", 0.5, 0.5, 0.17, 0.5),
    window("clock", "clock", 0.67, 0.5, 0.17, 0.5),
    window("weather", "weather", 0.84, 0.5, 0.16, 0.5),
)

session = {"instance": "demo-seed", "current": 1, "desktops": {"1": first, "2": second}}
prefs = {"demoNotifications": True, "idleDim": 0, "idleLock": 0, "idleOff": 0}

out.mkdir(parents=True, exist_ok=True)
for name, value in (("layouts.json", layouts), ("session.json", session), ("prefs.json", prefs)):
    (out / name).write_text(json.dumps(value) + "\n")
