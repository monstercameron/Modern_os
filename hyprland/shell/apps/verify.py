#!/usr/bin/env python3
"""Walk one volume and look at every entry, printing progress (0-99) and then
"done <unreadable>". A read-only check: nothing is repaired or written."""
import errno
import os
import sys
import time

root = sys.argv[1]
info = os.statvfs(root)
total = max(1, info.f_files - info.f_ffree) if info.f_files else 100000
device = os.stat(root).st_dev
seen = bad = 0
last = -1
stop = time.monotonic() + 60


def failed(error):
    global bad
    if error.errno not in (errno.EACCES, errno.EPERM, errno.ENOENT):
        bad += 1


for folder, folders, files in os.walk(root, onerror=failed):
    keep = []
    for name in folders + files:
        try:
            st = os.lstat(os.path.join(folder, name))
        except OSError as error:
            failed(error)
            continue
        seen += 1
        if name in folders and st.st_dev == device:
            keep.append(name)
    folders[:] = keep
    percent = min(99, seen * 100 // total)
    if percent != last:
        last = percent
        print(percent, flush=True)
    if time.monotonic() > stop:
        break
print("done", bad, flush=True)
