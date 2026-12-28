#!/bin/bash
# SSH into the running VM as "dev". Example: ssh.sh vm-env hyprctl monitors
VM=$(dirname "$(readlink -f "$0")")
B=${BUILD_DIR:-$VM/build}
exec ssh -F /dev/null -p "${SSH_PORT:-2222}" -i "$B/id_ed25519" \
  -o IdentitiesOnly=yes -o IdentityAgent=none \
  -o UserKnownHostsFile="\"$B/known_hosts\"" -o HostKeyAlias=shell-vm \
  -o ConnectTimeout=5 -o LogLevel=ERROR \
  dev@127.0.0.1 "$@"
