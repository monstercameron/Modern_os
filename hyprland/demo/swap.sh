#!/bin/bash
# Put the tested build in image.next/ and shell.new/ in place of the demo's.
# Only while the demo is stopped: a running one stands on the files it replaces.
set -euo pipefail
. "$(dirname "$(readlink -f "$0")")/lib.sh"
! systemctl --user is-active -q shell-demo || die "stop the demo first: vm/demo.sh --stop"
[[ -f $DEMO/image.next/prepared.qcow2 && -f $DEMO/image.next/state && -d $DEMO/shell.new ]] ||
  die "nothing to swap in"
mv "$DEMO/image.next/prepared.qcow2" "$DEMO/image.next/state" "$IMG/"
rm -rf "$DEMO/shell.prev" "$DEMO/image.next"
mv "$DEMO/shell" "$DEMO/shell.prev"
mv "$DEMO/shell.new" "$DEMO/shell"
echo "Swapped in. vm/demo.sh now starts the new build."
