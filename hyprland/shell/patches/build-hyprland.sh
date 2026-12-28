#!/bin/sh
# Builds the Hyprland the shell needs: the laptop's own build (Omarchy's
# 0.57.2-12.1, which is upstream's release with the packager's patches) plus the
# ones in hyprland/ here, into a prefix of its own. The stock package is left as
# it is, so going back is a matter of starting it.
#
#   build-hyprland.sh [WORKDIR] [PREFIX] [JOBS]
#
# With DESTDIR set, the files are staged under it instead, for copying to
# another machine of the same make.
#
# Needs: base-devel cmake ninja meson glaze hyprland-protocols hyprwayland-scanner
# xorgproto cpio curl, and Hyprland's own dependencies (its package has them).
set -eu

here=$(cd "$(dirname "$0")" && pwd)
work=${1:-${XDG_CACHE_HOME:-$HOME/.cache}/modern-shell/hyprland}
prefix=${2:-/opt/modern-hyprland}
jobs=${3:-6}

version=0.57.2
release=https://github.com/hyprwm/Hyprland/releases/download/v$version/source-v$version.tar.gz
release_sum=34dbec0738ab88c8228caf89385662688ab1601ea58fbe5c60a6b6ab383db46d
# The commit whose PKGBUILD the laptop's package was built from (its checksum is
# the one in the package's .BUILDINFO, with pkgrel 12.1).
recipe=https://raw.githubusercontent.com/omacom-io/omarchy-pkgs/91555291e2c70c08cfe1d8d323fcc152924cfba7/pkgbuilds/hyprland
# name and checksum, in the order the PKGBUILD applies them
packager="
nvidia-egl-teardown.patch 26d62139b8ae55e286bcdff1838a6bc01a021d8f1039b40b8fa523df83f61610
wl-output-global-grace.patch 8fa0f57dc1b3246ab4e30ae81419150f4af7767fb31e739e36c824c6d99fab73
monitor-rule-vrr.patch c14fb0ec02d97100bcfa4e5c8daaf524972fa5c665e04960619744ba01c73c39
held-pointer-without-keyboard-focus.patch 87b9af2452d79ff23c88864dabab962ac361dda8c8e18a2c3bf5289e19cbe9b0
hypr-monitor-added-zoom.patch 8dde72284cdddfc7937f1eda9e3fd1c6e1b1392f953ae65ccacee4e3ad43646c
hypr-startup-hold.patch f1fc3883d8e59acb64439a31c08349915373a6ec890584f872a48bcb6a975e9d
hypr-startup-cursor.patch 753ff50093b7f67e28791d38fdc288d9def18c5db33af3b9a5b0eb5bd768ebd0
modeless-monitor-blur-refresh.patch 7ebff4c4e62f37af181d4bf6397e28b2eeca77ab1cc620af3a466a969f859621
"

mkdir -p "$work/get"

fetch() { # url file sha256
    if ! echo "$3  $2" | sha256sum -c --status 2>/dev/null; then
        curl -sSfL --retry 5 --retry-all-errors --retry-delay 3 -A generic-client -o "$2" "$1"
        echo "$3  $2" | sha256sum -c --status || { echo "checksum mismatch: $2" >&2; exit 1; }
    fi
}

fetch "$release" "$work/get/source.tar.gz" "$release_sum"
echo "$packager" | while read -r name sum; do
    [ -n "$name" ] || continue
    fetch "$recipe/$name" "$work/get/$name" "$sum"
done

# A tree per set of patches: one already prepared is built again as it is.
key=$({ echo "$packager"; cat "$here"/hyprland/*.patch 2>/dev/null || true; } | sha256sum | cut -c1-12)
tree="$work/tree-$key"
if [ ! -f "$tree/.patched" ]; then
    mkdir "$tree"
    tar -xzf "$work/get/source.tar.gz" -C "$tree" --strip-components=1
    echo "$packager" | while read -r name sum; do
        [ -n "$name" ] || continue
        patch -d "$tree" -Np1 --fuzz=0 -i "$work/get/$name"
    done
    for ours in "$here"/hyprland/*.patch; do
        [ -e "$ours" ] || continue
        patch -d "$tree" -Np1 --fuzz=0 -i "$ours"
    done
    # As the PKGBUILD does.
    sed -i -e '/^release:/{n;s/-D/-DCMAKE_SKIP_RPATH=ON -D/}' "$tree/Makefile"
    sed -i -e '/find_package.glaze/s/7...<8 //' "$tree/CMakeLists.txt" "$tree/hyprpm/CMakeLists.txt" "$tree/start/CMakeLists.txt"
    touch "$tree/.patched"
fi

cd "$tree"
[ -f build/CMakeCache.txt ] || cmake --no-warn-unused-cli -DCMAKE_BUILD_TYPE:STRING=Release -DCMAKE_SKIP_RPATH=ON \
    -DCMAKE_INSTALL_PREFIX:STRING="$prefix" -S . -B ./build
cmake --build ./build --config Release --target all -j"$jobs"
if [ -n "${DESTDIR:-}" ] || [ -w "$(dirname "$prefix")" ]; then
    cmake --install ./build
else
    sudo cmake --install ./build
fi
echo "Installed $prefix/bin/Hyprland"
