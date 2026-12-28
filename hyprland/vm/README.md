# Shell VM

An aarch64 Arch Linux ARM guest for developing the Hyprland + Quickshell shell
in `../shell`, built from this laptop's package sources. No sudo needed. Nothing
outside this workspace is changed.

## Use

| Do | Command |
|---|---|
| Start in a window, detached | `vm/run.sh --service` |
| Start in a window from a terminal | `vm/run.sh` |
| Start with no window | `vm/run.sh --headless` (add `--service` to detach) |
| Stop, cleanly | `vm/ssh.sh sudo poweroff` |
| Stop, at once | `systemctl --user stop shell-vm` |
| Shell inside the guest | `vm/ssh.sh` |
| Run against the guest's Hyprland | `vm/ssh.sh vm-env hyprctl clients` |
| Screenshot of the guest | `vm/ssh.sh 'vm-env grim -' > shot.png` |
| Press keys and click in the guest | `python3 vm/input.py k:meta_l+spc` |
| Throw away guest changes | stop it, then `vm/reset.sh` |
| Second VM (own disk) | `VM_NAME=shell-vm2 SSH_PORT=2223 GPU=soft vm/run.sh --headless --service`; set the same `VM_NAME` and `SSH_PORT` for `ssh.sh`, `input.py`, `twin.sh` |
| Rebuild the image | stop it, then `vm/build.sh` |

A rebuild logs one failed "Updating linux initcpios" hook. That is expected:
`guest/setup.sh` builds the initramfs itself.

Guest user `dev`, password `dev`, passwordless sudo. SSH is on 127.0.0.1:2222,
key only.

Closing the window kills the VM at once, like pulling the plug.

## Keys

**Ctrl+Alt+G** (or the window's View > Grab Input) grabs and releases the
keyboard. While grabbed, Super goes to the guest instead of this desktop.
Ctrl+Alt+F toggles full screen.

In the guest: Super+Enter terminal, Super+X close window, Super+Shift+Backspace
exit Hyprland (leaves a text login; `dev` / `dev` starts it again). Super+/ lists
the rest.

## Editing the shell

`shell/` is shared read-only into the guest at `/mnt/shell`. Save a file on the
laptop and, within about a second, the guest reloads Hyprland and restarts
Quickshell (`guest/after/usr/local/bin/vm-watch`, since file events don't cross
the share). Quickshell state is lost on each reload. If it doesn't come back,
`vm/ssh.sh journalctl -b -t vm-session` shows why.

## Graphics

The guest uses `virtio-gpu-gl` (virgl) on the laptop's Adreno GPU. Software
rendering, for comparison or if virgl breaks: `GPU=soft vm/run.sh --service`.
Other settings: `CPUS` (8), `MEM` (8G), `SSH_PORT` (2222), `RES` (the screen's
size, e.g. `2304x1440`).

## The shell's own Hyprland

Some of the shell needs a change inside Hyprland (`shell/patches/`): live
small windows in the focus view, live pictures of hidden windows (snapshots),
floating windows that drop behind tiles, console drawers that are part of their
window, and even tiling halves. It is built from the official source into
`/opt/modern-hyprland`, beside the package, and `vm-session` uses it when it is
there. `build.sh` does this for a new image; the package's Hyprland stays beside
it as the way back. To prove a build without touching the image you are using,
give it its own folder:

    BUILD_DIR=$PWD/vm/build-new vm/build.sh
    BUILD_DIR=$PWD/vm/build-new SSH_PORT=2228 VM_NAME=shell-new GPU=soft vm/run.sh --service

Never run `build.sh` on the default folder while a VM is running from it. Done
on 28 Dec: the new image booted the patched Hyprland 0.57.2 with the laptop's
package versions, built the plugin and started the shell cleanly.

In a running guest (`SSH_PORT` picks which):

| Do | Command |
|---|---|
| Build it in the guest, staged | `vm/patched.sh build` |
| Copy the staged build to `vm/cache` | `vm/patched.sh pack` |
| Put it into a guest, restarting its desktop | `vm/patched.sh install` |
| Back to the package's Hyprland | `vm/patched.sh stock` |

`vm/twin.sh vt` tries a build on the guest's third console first, leaving the
desktop on the first one alone.

## Comparing with the prototype

`vm/twin.sh start` runs a second, hidden 2304x1440 desktop in the guest. It
needs virgl. With `GPU=soft`, start the VM with `RES=2304x1440` and use
`vm/twin.sh live` instead: the same commands then drive the VM's own desktop.

For scripted checks, `pkill -STOP -x vm-watch` in the guest stops the restart on
every save (any file under `shell/` counts); `pkill -CONT -x vm-watch` after.

**The shared folder does not survive a suspend.** After the guest sleeps and
wakes, anything that reads `/mnt/shell` can hang for good (processes stuck in
`p9_client_rpc`), and so can the next reboot. Stop the VM at once
(`systemctl --user stop <VM_NAME>`) and start it again. To test suspend, run a
copy of `shell/` from the guest's own disk.
Arm the guest's clock alarm first, or it never wakes:
`echo +40 | sudo tee /sys/class/rtc/rtc0/wakealarm` (write `0` first).

Not covered by the VM: GPU rendering, battery, Wi-Fi, Bluetooth, brightness,
suspend, the real screen, camera and microphone. The guest's kernel has no
virtio sound driver, so there is no sound card until `sudo modprobe snd-dummy`.
Stand-ins that were used for the rest: a `v4l2loopback` camera, `mac80211_hwsim`
radios for Wi-Fi, small backlight and battery modules built against the guest's
kernel headers, and a virtual touchpad made through `uinput` for pinch.

## Files

`build.sh`, `run.sh`, `ssh.sh`, `reset.sh`; `guest/` files put into the image;
`cache/` downloaded packages; `build/` the image (`base.raw`), your changes on
top of it (`overlay.qcow2`), kernel, SSH key.
