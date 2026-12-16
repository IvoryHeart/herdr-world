#!/bin/sh
# pair-box-exec <command…>: every ordinary command World runs in the
# container goes through this (openspec share-world, D11): a command as `box`
# or as a person's own run account, given by the engine (`exec -u`) or by a
# login (sshd's ForceCommand, with `--login`). It gives up every Linux
# privilege the engine may have handed the new process, sets no-new-privileges,
# then checks that it holds none before it becomes the command. It refuses,
# without starting anything, when it can't: as root, or when a privilege is
# still there after the drop. Only `pair-box-login` ever runs as root.
#
#   pair-box-exec <command…>   run the command
#   pair-box-exec --login      run the login's own command ($SSH_ORIGINAL_COMMAND)
set -eu
PATH=/usr/local/bin:/usr/bin:/bin
export PATH

die() {
  printf 'pair-box-exec: %s\n' "$*" >&2
  exit 126
}

[ "$(id -u)" != 0 ] || die "refusing to run a command as root"

# Whether this process holds any privilege, or may still gain one.
privileged() {
  newprivs=0
  while read -r name value; do
    case "$name" in
    CapInh: | CapPrm: | CapEff: | CapAmb:)
      case "$value" in *[!0]*) return 0 ;; esac
      ;;
    NoNewPrivs:) newprivs="$value" ;;
    esac
  done </proc/self/status
  [ "$newprivs" != 1 ]
}

if [ "${1:-}" != --dropped ]; then
  exec setpriv --no-new-privs --ambient-caps=-all --inh-caps=-all -- "$0" --dropped "$@"
fi
shift
! privileged || die "this command would hold Linux privileges; refusing to run it"

# Files a person's run writes in the workspace stay the other person's to
# change too: everyone is in group box.
umask 007
if [ "${1:-}" = --login ]; then
  [ -n "${SSH_ORIGINAL_COMMAND:-}" ] || die "a login runs only the command it was given"
  exec /bin/sh -c "$SSH_ORIGINAL_COMMAND"
fi
[ "$#" -gt 0 ] || die "no command"
exec "$@"
