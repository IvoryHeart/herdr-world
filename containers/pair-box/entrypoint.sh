#!/bin/sh
# pair-box entrypoint. Runs as the non-root box user (uid 10001) on a
# read-only root filesystem; every writable path is on /workspace or tmpfs.
# No secret is baked in and none is expected in the environment at start.
#
# Environment:
#   HERDR_SHARE_ACCESS            shared-account | per-person (required)
#   HERDR_SHARE_LOGINS            public keys, one per line (World passes these)
#   HERDR_SHARE_AUTHORIZED_KEYS   or: path of a read-only file of public keys
#   HERDR_SHARE_SSH_PORT          sshd port (default 2222)
#   HERDR_SHARE_USERS             accepted for the run spec; unused here
set -eu

access="${HERDR_SHARE_ACCESS:-}"
home="${HOME:-/workspace/home}"
state="${XDG_STATE_HOME:-/workspace/state}"
keys="${HERDR_SHARE_AUTHORIZED_KEYS:-/etc/herdr-share/authorized_keys}"
port="${HERDR_SHARE_SSH_PORT:-2222}"
session="${HC_SESSION:-default}"

die() {
  printf 'pair-box: %s\n' "$*" >&2
  exit 1
}

case "$access" in
shared-account) ;;
per-person) die "per-person mode is not supported by this image yet (the broker is a later task)" ;;
'') die "HERDR_SHARE_ACCESS is not set; expected shared-account" ;;
*) die "unknown HERDR_SHARE_ACCESS '$access'; expected shared-account" ;;
esac

[ "$(id -u)" != 0 ] || die "refusing to run as root; run as uid 10001"
umask 077
# World passes the login keys as a variable; a mounted key file also works.
if [ -n "${HERDR_SHARE_LOGINS:-}" ]; then
  mkdir -p /run/herdr-share
  keys=/run/herdr-share/authorized_keys
  printf '%s\n' "$HERDR_SHARE_LOGINS" >"$keys"
fi
[ -r "$keys" ] || die "no login keys: set HERDR_SHARE_LOGINS or mount $keys read-only"
[ -s "$keys" ] || die "the login key file $keys is empty"
case "$port" in
'' | *[!0-9]*) die "invalid HERDR_SHARE_SSH_PORT" ;;
esac

mkdir -p "$home/.local/bin" "$state/herdr-core/$session" /workspace/ssh /run/sshd
# Core refuses a socket directory that is not 0700 and ours.
chmod 0700 "$state" "$state/herdr-core" "$state/herdr-core/$session" /workspace/ssh
# Where World's probes look (Claude: harness registry; core: its install dir).
ln -sf /usr/local/bin/claude "$home/.local/bin/claude"
ln -sf /usr/local/bin/herdr-core "$home/.local/bin/herdr-core"

# Host keys persist on the volume so the fingerprint stays stable.
[ -f /workspace/ssh/ssh_host_ed25519_key ] ||
  ssh-keygen -q -t ed25519 -N '' -f /workspace/ssh/ssh_host_ed25519_key

# Keys only; no passwords, no root login. The only forwarding allowed is
# the Unix socket forward World opens to the core socket (ssh -L to a socket).
cat >/run/sshd_config <<CONF
Port $port
ListenAddress 0.0.0.0
HostKey /workspace/ssh/ssh_host_ed25519_key
PidFile /run/sshd.pid
AuthorizedKeysFile $keys
StrictModes yes
UsePAM no
PubkeyAuthentication yes
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitEmptyPasswords no
PermitRootLogin no
AllowUsers box
AllowAgentForwarding no
# OpenSSH applies AllowTcpForwarding (and PermitOpen) to Unix-socket
# forwards too, so the core socket forward needs "local" and no PermitOpen.
# A local TCP forward gives a logged-in person nothing their shell doesn't;
# no listener is ever opened on the person's side of the container.
AllowTcpForwarding local
PermitListen none
AllowStreamLocalForwarding local
GatewayPorts no
PermitTunnel no
X11Forwarding no
PermitUserEnvironment no
SetEnv XDG_STATE_HOME=$state HC_SESSION=$session
PermitTTY yes
LogLevel INFO
CONF

# Core's session, started as box. `server start` returns once it is serving.
PATH="$home/.local/bin:$PATH"
export PATH HOME="$home" XDG_STATE_HOME="$state" HC_SESSION="$session"
herdr-core server start >/dev/null || die "herdr-core did not start"

exec /usr/sbin/sshd -D -e -f /run/sshd_config
