"""apply.py COPY  Add the demo's own parts to a copy of the shell."""
import pathlib
import shutil
import sys

here = pathlib.Path(__file__).resolve().parent
copy = pathlib.Path(sys.argv[1])
shutil.copy(here / "DemoWelcome.qml", copy / "overlays" / "DemoWelcome.qml")
root = copy / "shell.qml"
text = root.read_text()
if "DemoWelcome {}" not in text:
    anchor = "    Toast {}\n"
    if anchor not in text:
        raise SystemExit("shell.qml has changed: nowhere to put the welcome card")
    root.write_text(text.replace(anchor, "    DemoWelcome {}\n" + anchor, 1))

# The demo resumes a saved machine, and a clock that waits for the next minute
# would show the time it was saved at for up to a minute. Looking every second
# puts it right at once.
tray = copy / "bar" / "Tray.qml"
text = tray.read_text()
if "precision: SystemClock.Minutes" not in text:
    raise SystemExit("bar/Tray.qml has changed: the clock is not where it was")
tray.write_text(text.replace("precision: SystemClock.Minutes", "precision: SystemClock.Seconds", 1))
