#!/usr/bin/env python3
"""For each process id given: id, resident memory in MB and CPU time in ticks."""
import os
import sys

page = os.sysconf("SC_PAGE_SIZE")
for pid in sys.argv[1:]:
    try:
        with open(f"/proc/{int(pid)}/stat") as f:
            fields = f.read().rsplit(")", 1)[1].split()
    except (OSError, ValueError):
        continue
    print(pid, int(fields[21]) * page // 1048576, int(fields[11]) + int(fields[12]))
