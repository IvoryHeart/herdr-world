## Why

An end-to-end test of the 0.4.1 install, upgrade and CLI (#1917) found three
breakages and a set of smaller faults. `herdr-world rollback` after 0.4.1 had
started left World down: 0.4.0 cannot read the newer data. With only herdr-core,
every `herdr-world ask` reported a failed alert and `--wait` did not wait, and
World commands naming `me` (`colour set`, `board card pin`, `town desk move`)
said the core host was not connected.

## What Changes

- `herdr-world rollback` asks the previous executable which data schema it reads
  (`--world-schema`; a frozen table answers for releases without that flag) and
  refuses, changing nothing, when World's data is newer. The refusal names the
  snapshot World kept at the upgrade and how to restore it. `rollback --help`
  and the deployment guide warn.
- With no Herdr connection, an ask is recorded and shown in Needs you without an
  alert; it succeeds and `--wait` waits. Herdr refusing an alert still exits 6.
- World commands for an agent on a herdr-core host act on that current host.
- `connections test` and `doctor` check a herdr-core connection through its own
  endpoint and hello; `doctor` fails when the default core is not running.
- `herdr-world open` closes Settings before it shows a view or element.
- Service install refuses a systemd port another program holds; stopping the
  service exits 0, not as a failure.
- CLI errors drop Bun's developer hint; `help stamp` prints stamp's usage and
  bare `stamp` is a usage error; completion includes `herdr upgrade`,
  `connections add --core` and `update --finish-install`.
- Docs: `service uninstall` before removing the npm package; the herdr-core
  release a real install fetches.

## Capabilities

### Modified Capabilities

- `distribution-boundaries`: rollback refuses data the previous World cannot read.
- `world-surfaces/needs-you`: an ask from a host with no Herdr connection.

## Impact

- `server/src/cli/rollback-schema.ts`, `server/src/cli/update.ts`,
  `server/src/cli/index.ts`, `server/src/storage/world-schema.ts`.
- `server/src/world/attention-dispatch.ts`, `server/src/world/world-cli*.ts`,
  `server/src/cli/world.ts`.
- `server/src/herdr-core/transport.ts`, `server/src/cli/connections.ts`,
  `server/src/cli/doctor.ts`, `server/src/config/service-manager.ts`,
  `server/src/connections/shutdown.ts`, `server/src/index.ts`,
  `server/src/http/local-world.ts`, `server/src/herdr/spawn-stamp.ts`.
- `web/src/world/worldOpen.ts`, `web/src/settings/`.
- No new storage; rollback reads `PRAGMA user_version` and existing snapshots.
