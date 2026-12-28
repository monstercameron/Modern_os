#!/usr/bin/env python3
"""Record the default microphone to a WAV file, printing its level (0-100)
about nine times a second. Stops cleanly on SIGINT or SIGTERM."""
import array
import signal
import subprocess
import sys
import wave

RATE = 16000
STEP = RATE * 110 // 1000 * 2  # bytes in 110 ms of 16-bit mono

capture = subprocess.Popen(
    ["pw-record", "--format", "s16", "--channels", "1", "--rate", str(RATE), "-"],
    stdout=subprocess.PIPE,
)


def stop(*_):
    capture.terminate()


signal.signal(signal.SIGINT, stop)
signal.signal(signal.SIGTERM, stop)

with wave.open(sys.argv[1], "wb") as out:
    out.setnchannels(1)
    out.setsampwidth(2)
    out.setframerate(RATE)
    while True:
        data = capture.stdout.read(STEP)
        if not data:
            break
        data = data[: len(data) // 2 * 2]
        out.writeframes(data)
        samples = array.array("h", data)
        peak = max(map(abs, samples), default=0)
        print(round((peak / 32768) ** 0.5 * 100), flush=True)
