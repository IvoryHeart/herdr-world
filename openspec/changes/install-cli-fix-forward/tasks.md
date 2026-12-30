## 1. Rollback

- [x] 1.1 `--world-schema` and the frozen release table; rollback refuses newer data, naming the snapshot (`server/src/cli/rollback-schema.ts`, `server/src/cli/update.ts`, `server/src/cli/update.test.ts`, `server/src/cli/index.test.ts`).
- [x] 1.2 `rollback --help` and DEPLOYMENT.md "Roll back an update".

## 2. herdr-core only

- [x] 2.1 An ask with no Herdr connection succeeds and waits (`server/src/world/attention-dispatch.ts`, `server/src/cli/world.ts`, tests beside them).
- [x] 2.2 World commands resolve the caller's current core host (`server/src/world/world-cli.ts`, `server/src/world/world-cli-core-address.test.ts`).
- [x] 2.3 `connections test` and `doctor` reach core through its endpoint (`server/src/herdr-core/transport.ts`, `server/src/cli/connections.ts`, `server/src/cli/doctor.ts`).

## 3. Smaller faults

- [x] 3.1 `open` closes Settings first (`web/src/world/worldOpen.ts`, `web/src/world/worldOpen.test.ts`).
- [x] 3.2 systemd install refuses an occupied port; SIGTERM exits 0 (`server/src/config/service-manager.ts`, `server/src/connections/shutdown.ts`).
- [x] 3.3 Plain CLI errors, stamp usage, completion entries.
- [x] 3.4 DEPLOYMENT.md uninstall order; README and runtime notes herdr-core release.
