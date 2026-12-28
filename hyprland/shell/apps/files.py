#!/usr/bin/env python3
"""List one folder as JSON for the Files app: name, kind, size and when."""
import json
import os
import sys

CODE = {"js", "jsx", "mjs", "ts", "tsx", "py", "sh", "c", "h", "cpp", "rs", "go", "qml", "lua", "css", "html", "json", "toml", "yaml", "yml"}
IMAGE = {"png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"}
SHEET = {"csv", "tsv", "ods", "xlsx"}

out = []
with os.scandir(sys.argv[1]) as entries:
    for entry in entries:
        if entry.name.startswith("."):
            continue
        try:
            folder = entry.is_dir()
            info = entry.stat(follow_symlinks=False)
        except OSError:
            continue
        kind = entry.name.rsplit(".", 1)[-1].lower() if "." in entry.name else ""
        out.append({
            "name": entry.name,
            "type": "folder" if folder else "code" if kind in CODE else "image" if kind in IMAGE else "sheet" if kind in SHEET else "doc",
            "bytes": 0 if folder else info.st_size,
            "time": int(info.st_mtime),
        })
        if len(out) >= 1000:
            break
json.dump(out, sys.stdout)
