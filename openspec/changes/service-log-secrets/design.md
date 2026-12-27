# Design

## Decisions

- Redact at the source: `printServiceAccess` takes whether stdout is a TTY
  (`process.stdout.isTTY === true`, captured at the command boundary and
  injectable for tests) and gates the token line and every tokenized URL on
  it. Detecting a supervisor alone would miss redirected manual installs, and
  scrubbing at write time would miss sinks World does not own (launchd files,
  the journal, Homebrew's logs).
- Pre-create both configured logs in append mode with `0600`, then chmod them
  to `0600` to repair existing files. Contents are kept; the self-repairing job
  may still have them open. The shared macOS Logs folder is left alone. Linux
  keeps using the journal.
- No launchd `Umask` key: it would also change the mode of every file the
  service and its children create. A log deleted later is recreated by launchd
  with its default mode, but no longer receives a token.

## Risks / Trade-offs

Logs written before this change may contain the token. Reinstall restricts
access but does not rewrite them or rotate the token; `herdr-world auth rotate`
does. POSIX mode assertions run on Unix; Windows does not enforce Unix
permission bits.
