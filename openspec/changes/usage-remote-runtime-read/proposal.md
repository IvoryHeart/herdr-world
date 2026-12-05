## Why

Usage and limits on a remote host needed Bun or Node there: World sent its
collector program over SSH and ran it on the host. A host with only the runtime
showed nothing. Remote Claude limits also leaned on the status-line cache file,
which only World-launched sessions write. Issue #1734 asks for remote reads
through the runtime's own API, with nothing extra installed, and limits per host.

## What Changes

- World runs the usage collector itself for a remote host and reads the host's
  files through that host's own connection: herdr-core's `file.read` and
  `machine.exec` (argument list; `sh` only for World's fixed scripts, every
  value a positional argument), or plain `sh` commands over the Herdr TUI
  connection's SSH. The remote Bun/Node program is removed. Each log's bytes
  come from one verified open file on the host, in bounded ranges.
- The parser cache for a remote host is World's, in memory, per runtime
  generation.
- The account request (#1685) runs on the host with its own `curl`: the host
  reads the token from the harness's own login and sends it only in the
  request's header, so it never leaves that computer; World gets the status
  and body and keeps only the numbers. Only where the host has no `curl` does
  World read the login and make the request, the token in memory only.
- Limits are per host: each host shows only its own account's limits.
- The status-line cache file is read only on World's own computer.
- The harness-access layer from #1654 (`server/src/agent/harness-access.ts`,
  `CoreClient.hostFiles`) is shared unchanged.

## Capabilities

### Modified Capabilities

- `world-usage`: remote collection through the runtime's API; limits per host.

## Impact

`server/src/usage/` (host file port, remote reader, collector ports; the SSH
program and `process.ts` are removed), `server/src/herdr-core/` (`hostFiles`),
`server/src/connections/runtime.ts`, `docs/usage.md` and the world-usage notes.
No new table, data file, setting, dependency or view change.
