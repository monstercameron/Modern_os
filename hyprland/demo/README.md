# The demo

    vm/demo.sh            open it (the prepared desktop; changes are thrown away)
    vm/demo.sh --keep     a desktop of its own that keeps what you change
    vm/demo.sh --stop     stop it

It runs as the user unit `shell-demo`, so it outlives the terminal. In its
window, Ctrl+Alt+G sends Super to the demo (again to take it back) and
Ctrl+Alt+F is full screen. Both are also in the window's View menu.

A normal start resumes a saved, running machine. `--keep` boots one instead
(a few seconds longer) on its own disk, `demo/run/keep.qcow2`; delete that file
to start it over, or to pick up a newer shell.

## What is in here

| | |
| --- | --- |
| `shell/` | the frozen copy of the shell that the demo runs |
| `update.sh` | take the live `shell/` in, only if it loads without errors; the old copy stays in `shell.prev/` |
| `swap.sh` | put a build made beside a running demo (`image.next/`, `shell.new/`) in its place |
| `prepare.sh` | make `image/prepared.qcow2` and `image/state` from `shell/` (about a minute) |
| `seed/` | the first desktops, the saved layouts and the settings |
| `extra/` | the welcome card, added to the demo's copy only |
| `guest/` | the two guest scripts installed in `image/built.qcow2` |
| `image/` | the demo's own disks; `built.qcow2` holds the patched Hyprland |
| `ISSUES.md` | shell bugs seen while using it |

`DEMO_CPUS`, `DEMO_MEM` and `DEMO_RES` override the machine's size. A saved
machine only loads with the same CPUs and memory: run `demo/prepare.sh` with the
same variables first.

It renders in software. It never uses the laptop's GPU in the guest.
