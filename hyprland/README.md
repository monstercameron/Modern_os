# Modern OS on Hyprland

The web prototype in this repository as a real Linux desktop: Hyprland draws and
tiles the windows, Quickshell draws the bar, start screen, overlays and the
prototype's own apps.

![First desktop](screenshots/desktop.png)

![Focus view](screenshots/focus.png)

![Start screen](screenshots/start.png)

| Folder | What |
|---|---|
| `shell/` | The desktop. Start with `shell/README.md`; `shell/PARITY.md` tracks it against the prototype. |
| `shell/patches/` | Small patches to Hyprland 0.57.2 and the script that builds it beside the packaged one |
| `shell/plugin/` | Hyprland plugin: title bars, window controls, stack pill, resize handles |
| `shell/session/` | Lock screen, idle, password prompts, power menu |
| `vm/` | Builds and runs an Arch Linux ARM guest to try it in, without touching the host |
| `demo/` | The demo that `vm/demo.sh` opens: first desktops, sample content, welcome card |
| `tools/` | Generators for files copied from the prototype's own source |

## Status

Work in progress. It has only run in a virtual machine with software rendering,
never on real hardware. Notes for installing it as a login session
(`shell/LOGIN.md` in the comments) are not included yet.

`vm/build.sh` is written for an aarch64 Arch-based host with the Omarchy package
repository.

The demo needs base files that no script here makes yet: `demo/image/` must hold
the guest image, kernel and SSH key from `vm/build.sh`, and a `built.qcow2` with
the patched Hyprland and the two scripts in `demo/guest/` installed.
`demo/shell/` is a copy of `shell/`. With those in place, `demo/prepare.sh` does
the rest.
