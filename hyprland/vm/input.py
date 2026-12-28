"""Send real keyboard and mouse input to the shell VM through QEMU's control socket.

Use it for anything with Super: wtype's virtual keyboard cannot fire those binds.

    python3 vm/input.py k:meta_l+spc s:1 t:calc k:ret
    python3 vm/input.py m:600,400 kd:meta_l down m:800,400 up ku:meta_l

Steps run in order: k:CHORD  t:TEXT (a-z, 0-9, space, dot)  m:X,Y  click  rclick
down  up  rdown  rup  wheel:up  wheel:down  kd:KEY  ku:KEY  s:SECONDS. Keys are QEMU qcodes. Coordinates
are guest pixels on the first screen.
"""
import json
import os
import socket
import subprocess
import sys
import time



def screen_size():
    # The guest's screen follows its window, so ask it.
    ssh = os.path.join(os.path.dirname(os.path.realpath(__file__)), "ssh.sh")
    out = subprocess.run([ssh, "vm-env hyprctl -j monitors"], capture_output=True, text=True, check=True).stdout
    screen = next(m for m in json.loads(out) if m["name"] == "Virtual-1")
    return screen["width"], screen["height"]


if any(step.startswith("m:") for step in sys.argv[1:]):
    WIDTH, HEIGHT = screen_size()

sock = socket.socket(socket.AF_UNIX)
sock.connect(os.environ["XDG_RUNTIME_DIR"] + "/" + os.environ.get("VM_NAME", "shell-vm") + ".qmp")
stream = sock.makefile("rw")
stream.readline()


def command(execute, **arguments):
    message = {"execute": execute}
    if arguments:
        message["arguments"] = arguments
    stream.write(json.dumps(message) + "\n")
    stream.flush()
    while True:
        reply = json.loads(stream.readline())
        if "error" in reply:
            raise SystemExit(reply["error"])
        if "return" in reply:
            return


def send(*events):
    command("input-send-event", events=list(events))
    time.sleep(0.03)


def key(code, down):
    send({"type": "key", "data": {"down": down, "key": {"type": "qcode", "data": code}}})


def button(name, down):
    send({"type": "btn", "data": {"down": down, "button": name}})


command("qmp_capabilities")
for step in sys.argv[1:]:
    kind, _, value = step.partition(":")
    if kind == "wheel":
        button("wheel-" + value, True)
        button("wheel-" + value, False)
    elif kind == "k":
        codes = value.split("+")
        for code in codes:
            key(code, True)
        for code in reversed(codes):
            key(code, False)
    elif kind == "t":
        for char in value:
            code = {" ": "spc", ".": "dot"}.get(char, char)
            key(code, True)
            key(code, False)
    elif kind == "m":
        x, y = (int(n) for n in value.split(","))
        send({"type": "abs", "data": {"axis": "x", "value": x * 32767 // (WIDTH - 1)}},
             {"type": "abs", "data": {"axis": "y", "value": y * 32767 // (HEIGHT - 1)}})
    elif kind in ("click", "rclick"):
        name = "left" if kind == "click" else "right"
        button(name, True)
        button(name, False)
    elif kind in ("rdown", "rup"):
        button("right", kind == "rdown")
    elif kind in ("down", "up"):
        button("left", kind == "down")
    elif kind in ("kd", "ku"):
        key(value, kind == "kd")
    elif kind == "s":
        time.sleep(float(value))
    else:
        raise SystemExit("unknown step " + step)
