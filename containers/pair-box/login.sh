#!/bin/sh
# pair-box-login <command…>: what World runs as the container's root, and the
# only thing that ever is. It makes the SSH host key and the login key file
# where they are missing, then becomes the command. World starts it through
# the container engine with a fixed command; nobody inside can start it as
# root. Everything it touches is root's: the host key is on a volume of its
# own that box can't open, and /run is root's in-memory folder.
#
# Environment (the container's definition, which nobody inside can change):
#   HERDR_SHARE_LOGINS   public keys, one per line, that may log in
set -eu
PATH=/usr/bin:/bin
export PATH
cd /
host=/etc/herdr-share/login
run=/run/herdr-share

umask 022
mkdir -p /run/sshd "$run"
(
  umask 077
  exec 9>>"$run/setup.lock"
  flock -x -w 10 9
  if [ ! -f "$host/ssh_host_ed25519_key" ]; then
    rm -f "$host/new" "$host/new.pub"
    ssh-keygen -q -t ed25519 -N '' -C '' -f "$host/new"
    mv -f "$host/new.pub" "$host/ssh_host_ed25519_key.pub"
    mv -f "$host/new" "$host/ssh_host_ed25519_key"
  fi
  # Forgotten at every stop: a key World added since then is added again by
  # the next login it belongs to.
  if [ ! -f "$run/authorized_keys" ]; then
    printf '%s\n' "${HERDR_SHARE_LOGINS:-}" >"$run/authorized_keys.new"
    # sshd reads it as box; only root may change it.
    chmod 0644 "$run/authorized_keys.new"
    mv -f "$run/authorized_keys.new" "$run/authorized_keys"
  fi
) </dev/null >&2
exec "$@"
