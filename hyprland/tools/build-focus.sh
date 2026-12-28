#!/bin/sh
# Bundles the prototype's focus view rules for the shell (shell/focus/kernel.mjs).
cd "$(dirname "$0")/.." || exit 1
exec ../node_modules/.bin/esbuild shell/focus/entry.js --bundle --format=esm --target=es2017 \
  --log-level=warning --outfile=shell/focus/kernel.mjs
