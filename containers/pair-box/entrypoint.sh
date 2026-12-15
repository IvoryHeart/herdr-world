#!/bin/sh
# pair-box entrypoint. Runs as the non-root box user (uid 10001) on a
# read-only root filesystem; every path it can write is on /workspace or
# /tmp. It starts herdr-core and then only keeps the container up: there is no
# network and no listener, and World starts each login itself (login.sh).
#
# Environment:
#   HERDR_SHARE_ACCESS            shared-account | per-person (required)
#   HERDR_SHARE_USERS             accepted for the run spec; unused here
#   HERDR_SHARE_LOGINS            read by login.sh only
set -eu

access="${HERDR_SHARE_ACCESS:-}"
home="${HOME:-/workspace/home}"
state="${XDG_STATE_HOME:-/workspace/state}"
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

# The login server needs three privileges in the container's limit, and an
# engine may hand those to this ordinary user too (Podman does for added
# ones). Give them up before anything else starts, and never run with one.
privileged() {
  while read -r name value; do
    case "$name" in
    CapInh: | CapPrm: | CapEff: | CapAmb:)
      case "$value" in *[!0]*) return 0 ;; esac
      ;;
    esac
  done </proc/self/status
  return 1
}
if privileged; then
  [ "${1:-}" != plain ] || die "this container gives its user Linux privileges; refusing to run"
  exec setpriv --ambient-caps=-all --inh-caps=-all "$0" plain
fi
# Group box is everyone's: a person's run writes the shared workspace as its
# own account (D16), and each side must be able to change what the other
# wrote. The home and state folders stay box's alone.
umask 007
chmod 0770 /workspace 2>/dev/null || true
find /workspace -mindepth 1 \( -path "$home" -o -path "$state" \) -prune -o \
  -user box ! -type l ! -perm -g=rw -exec chmod g+rwX {} + 2>/dev/null || true

mkdir -p "$home/.local/bin" "$state/herdr-core/$session"
# Core refuses a socket directory that is not 0700 and ours.
chmod 0700 "$home" "$state" "$state/herdr-core" "$state/herdr-core/$session"
# Where World's probes look (Claude: harness registry; core: its install dir).
ln -sf /usr/local/bin/claude "$home/.local/bin/claude"
ln -sf /usr/local/bin/herdr-core "$home/.local/bin/herdr-core"

# Core's session, started as box. `server start` returns once it is serving.
PATH="$home/.local/bin:$PATH"
export PATH HOME="$home" XDG_STATE_HOME="$state" HC_SESSION="$session"
/usr/local/bin/herdr-core server start >/dev/null || die "herdr-core did not start"

exec /bin/sleep infinity
