# Integrations notes

[Contract](spec.md). Navigation guidance only; OpenSpec ignores this file.

**Surfaces:**

- Menu → Settings → Integrations lists runtimes, harness skills, Sources, metrics and vault status.
- Hosts management and each source's settings remain the routes for actual changes.
- Desktop and phone use the same settings screen.
- The Herdr app view ([how to add it](../../../../herdr/README.md)): one window,
  Town · Board · Desk · Spaces (Herdr's own layout; palette "Layout: World"
  returns), buildings open in place, card, Needs you drawer, keys and a dock of live
  terminals; every place is a piece a Herdr block can hold alone. Read-only towards
  agents but for moving a desk (drag, or `M`), it reads World's command line only,
  here or on a connected machine. Start World acts on the World the window reads.
- `herdr-world integration install|uninstall|status herdr-app` manages it; `export`
  prints an installer for a computer without World.
- TUI/core runtime rows retain their own connection and generation; harness skills are local.

**Code:**

- `server/src/features/integrations/`
- `server/src/integrations/http.ts`
- `server/src/integrations/registry.ts`
- `server/src/vault/` (`vault.ts`: the one vault, key place, migration, status; `vault-lock.ts`: the cross-process lock, renamed in with its owner record and taken over under `vault.json.lock.takeover`; `keychain.ts`: probes that never prompt; `vault-watch.ts`: `vault` in `world.snapshot`), `shared/worldVault.ts`; session and Web Push keys: `server/src/config/session-secret.ts`, `server/src/notifications/web-push.ts`
- `web/src/world/vaultStatusControl.ts` (the Vault tab reads the replica's `vault`; installed by `web/src/world/worldCommands.ts`)
- `server/src/cli/vault.ts` (`herdr-world vault show|reset`), the Vault check in `server/src/cli/doctor.ts`; `scripts/vault-legacy.fixture.ts` (an older data folder for trying the migration, or `--unreadable`: a vault World can't open)
- `web/src/components/IntegrationsSettings.tsx`
- `server/src/cli/integration.ts`
- `server/src/cli/integration-herdr-app.ts` (install, status, sync, export; `herdr-app-files.gen.ts` embeds the files)
- `herdr/herdr-world/` (the layout and its one mod, `mods/world/`: `world.js` finds and asks World, `feeds.js` and `facts.js` hold its last answers, a file per building; `pieces/` names every piece and draws the card and Needs you, `play/` holds the selection, keys, actions and opening in place, `views/` Board and Desk); `herdr/herdr-world/mods/world/pieces/room.js`, `pieces/agent.js`, `pieces/seats.js` (a room and an agent standing alone; the Office's desks as nested agent pieces), `play/scrolls.js` (floor scroll handles kept in module memory), `play/move.js` (drag, room list and last-desk question for World's move command)
- `shared/townKeys.ts`, `shared/townCard.ts`, `shared/townNext.ts`, `shared/makeRoom.ts` (the keys, card actions, step through who needs you and room shift the app's Town shares with World's Town; built into `mods/world/play/rules/`)
- `scripts/herdr-app/` (`bun run herdr-app:build`: pictures from Town's painters, and the file list)

**Tests:**

- `server/src/features/integrations/register.test.ts`, `server/src/features/integrations/rpc.test.ts`, `server/src/integrations/registry.test.ts`
- `server/src/vault/vault.test.ts`, `vault-watch.test.ts`, `keychain.test.ts` (fake helpers; never the real keychain); `server/src/world/world-cross-view.test.ts` (one published vault)
- `server/src/config/session-secret.test.ts`, `server/src/notifications/web-push.test.ts`, `server/src/cli/push.test.ts`, `server/src/cli/vault.test.ts`, `scripts/vault-legacy-fixture.test.ts`
- `web/src/configuration.browser.tsx`
- `server/src/cli/integration.test.ts`, `server/src/cli/integration-herdr-app.test.ts`
- `scripts/herdr-mod.test.ts` (the view against a fake app; the pictures and file list are current)
- `shared/townCard.test.ts`, `shared/makeRoom.test.ts`, `web/src/world/town/townNext.test.ts`

**Pitfalls:**

- Opening the registry must not start runtimes, install skills or refresh Sources.
- A failed provider must not hide healthy providers or supply fallback authority.
- Vault status exposes names and consumers, never stored secret values.
- The Herdr app view shows World's names, colours, looks, states and order; a fact it
  lacks is added to World's command line, never worked out in the view.
- The app saves open desks and the chosen World in `layouts/world.json`. The marker
  records which release's layout it came from, so an update rewrites it only when the
  release changed it.
- A terminal's address is unique on one core: match by core ID, never by name.
- The app view keeps its selection in mod memory, never Herdr's shared state; after a
  restart it reads the view on show from `layout()`. A move is `agent move --expected-room`
  (`ls` `contract_version` ≥ 1) with the addresses pinned at its start; stale, it sends nothing.
- CLI integration commands configure harness skills; they are not a second registry owner.

## Usage reference

### Integrations

**Menu → Settings → Integrations** lists everything World reads from or works through.
**All** opens first and lists every kind under its heading; then one tab per
kind: **Runtimes** (this computer's Herdr or herdr-core and each SSH host),
**Sources** (GitHub, Jira, Weather and Usage metrics), **Agents** (World's skill for
each harness, per host) and **Editors** once one is listed; last, set apart
with its key, the **Vault**. The kind tabs come from the registry's kinds, so a new kind gets
its own tab; a kind with nothing in it has no tab, except Runtimes and
Agents. Each tab shows how many rows it has and a warning mark when one is
failing; the tabs stay on one row and scroll sideways on a phone. The screen
reopens on the tab you last used, or on the row an element's **Connect**
asked for.

**Search** always searches every integration and the vault, by name, status
(`error`, `needs connect`), transport (`ssh`), what a row gives (`tickets`)
or a token's name: typing opens **All** with every match under its kind, and
the counts become match counts. Picking a tab then narrows the results to
that kind; a tab with no match names the tabs that have some
(**Runtimes (1)**) and offers **Clear search**. Agents match within the
host's agent list. To try the screen with dozens of rows, open World with
`?integrationsFixture`: the page drops the parameter and the screen adds 40
sample rows (hosts, trackers and an **Editors** tab) in every state until the
page reloads. Sample rows have no action and give World nothing.

Each row leads with the product's mark where World has one (Herdr, GitHub,
each agent) or a plain symbol (tickets, usage), says what it
gives World (terminals, agents, files, pull requests, tickets, weather or usage) and
shows its state as a coloured chip; its actions stay on its right, on a phone
too. A source's settings open under its row from the settings button
(**Jira settings**). Each kind's own action sits on its heading in **All** and
at the top of its tab: **Add or edit hosts…** for Runtimes, **Refresh
Sources** for Sources.

- **Connected**: in use now.
- **Available**: ready to use; **Connect** switches it on at once.
- **Needs connect**: needs settings first; **Connect** opens them (Jira's site,
  email and token, or the Prometheus URL).
- **Error**: World tried and failed; the row says why.

A source row follows its source while the screen is open: a check that
finishes or fails after the screen opened changes the row at once.

**Connect** and **Disconnect** apply at once. A runtime row acts on the exact
connection it showed: if that connection was replaced since the list was
read, it refuses and asks you to check again rather than acting on the new
one. **Add or edit hosts…** opens the same profile editor as **Hosts → Manage
connections**. Nothing here is required; every request goes from the World
service, never from the browser. A World element missing what it needs (the
closed warehouse, Work's empty lens, Town with no hosts) offers **Connect**,
which opens this screen at that row.

The **Vault** tab shows where World keeps every secret: **System keychain**
(macOS Keychain, Windows Credential Manager or Linux Secret Service holds the
vault's key) or **Encrypted file on this computer** (no keychain reachable
without a prompt: no screen, a locked keyring or `HERDR_WORLD_VAULT_KEYCHAIN=off`).
Either way the secrets sit AES-256-GCM sealed in `vault.json` in World's data
folder. It lists each secret by name with what uses it (the Jira API token, the
sign-in recovery key, the session signing key, the Web Push private key), never
a value, says when the keychain is locked or the vault can't be opened (and
why), and
names the secrets moved in from older files (`source-secrets*.json`,
`auth-token`, `session-secret.json`, the private key in `web-push.json`) on
first start, and any older file it couldn't read (damaged or a link; left in
place, named in the log too). With the key in the keychain, the sign-in
recovery key and session key are sealed with an owner-only `vault.key`
instead, so a locked keychain holds back only the Jira token and the Web Push
key: sign-in, signed-in devices, the agent CLI and `herdr-world auth rotate`
keep working. The tab reads the status World publishes in `world.snapshot`, so
every window agrees and a CLI change (`herdr-world auth rotate`) shows up within
a few seconds; every vault change holds `vault.json.lock`, so the service and
the CLI never lose each other's writes (a lock left by a World process that no
longer runs is taken over at once; a vault held too long by another process
fails as busy). `herdr-world rollback` stops before a release older than the
vault until `--yes`, saying who signs out and what stays off. A token is entered in its
integration's settings and is write-only from the browser; links, symlinks or
unreadable files are refused. A vault World can't open is never replaced: it
stays as it is, saves are refused (a Jira token's save says why in Jira's
row, as every change's result shows in the row it started in), and
meanwhile World signs with a stand-in session key kept in owner-only
`session-standin.json`, so `herdr-world open`, `pair` and agents' commands
keep working while earlier devices wait paused (the CLI keeps the stand-in
until World restarts, also once the key is back, and `herdr-world auth
revoke-sessions` refuses until the vault opens); putting its key back and
restarting brings every secret and those devices back; only `herdr-world vault reset` sets it aside as
`vault.unreadable-<n>.json` for a new one (`herdr-world vault show` and
`doctor` report it too). Try the migration with
`bun scripts/vault-legacy.fixture.ts <new data folder>`, and an unreadable vault
with `--unreadable <new data folder>` (its key waits in `vault.key.right`), then
a preview on that folder. The registry is read-only
at `GET /api/world/integrations`; editors join it as they land.
