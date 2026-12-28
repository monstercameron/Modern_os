"""qmp.py SOCKET COMMAND...  Each command is a name, or a whole JSON object."""
import json
import socket
import sys

sock = socket.socket(socket.AF_UNIX)
sock.connect(sys.argv[1])
stream = sock.makefile("rw")
stream.readline()


def run(message):
    stream.write(json.dumps(message) + "\n")
    stream.flush()
    while True:
        line = stream.readline()
        if not line:
            raise SystemExit("qmp: closed")
        reply = json.loads(line)
        if "error" in reply:
            raise SystemExit("qmp: " + reply["error"]["desc"])
        if "return" in reply:
            return reply["return"]


run({"execute": "qmp_capabilities"})
for command in sys.argv[2:]:
    print(json.dumps(run(json.loads(command) if command.startswith("{") else {"execute": command})))
