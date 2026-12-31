## Why

World sends nothing home, so nobody can tell how many Worlds are in use.
Issue #1936 asks for an opt-in "I'm running" signal: off by default, World
asks permission once, with a plain notice of exactly what would be sent.
This touches World's privacy promise, so the design is settled here first.

## What Changes

- A daily **usage ping**, off until you say yes. It carries only World's
  version, the operating system and processor type, the install channel
  (Homebrew, npm, Herdr plugin, installer, binary or source) and how many of
  the last seven days World ran. No identifier, host name, user name, path,
  agent or project data.
- **Consent**: a dismissible card at the top of Settings asks once, with the
  notice, a "See what would be sent" preview of the real payload and Yes / No
  / Ask later. Settings → This World → Privacy changes it any time. The
  choice is a World setting (`usagePing` in `settings.json`), changed only
  through `world.command` and its history.
- **Off switch for managed installs**: `HERDR_WORLD_USAGE_PING=off` forces it
  off and hides the card; `herdr-world config` sets it.
- **Where it goes**: `HERDR_WORLD_USAGE_PING_URL`. Releases ship with no
  address, so nothing is sent even with consent until a collector is chosen.
- World publishes one usage-ping status in `world.snapshot` that the card,
  the Privacy page and every browser show.

## Capabilities

### Modified Capabilities

- `distribution-boundaries`: a new requirement for the opt-in usage ping.

## Impact

- Server: `server/src/service/usage-ping.ts` (schedule, payload, send),
  World setting command, snapshot publication, config keys.
- Shared: `shared/usagePing.ts` (setting, payload and status shapes).
- Web: consent card in Settings, Privacy page.
- Storage: `ui.usagePing` and `custom.world_usage_ping` in the existing
  `settings.json`; no new file or table.
- Docs: "What World sends" in README and SECURITY.md.

## Owner steps

- Choose a collector (for example a tiny counter that keeps only per-day
  totals by version, platform and channel and stores no address), then ship
  its URL as the default or set `HERDR_WORLD_USAGE_PING_URL`.
- Confirm `settings.json` (`ui.usagePing`, `custom.world_usage_ping`) as the store.
