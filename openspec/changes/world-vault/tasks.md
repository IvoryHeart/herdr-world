## 1. Vault

- [x] 1.1 Encrypted vault with keychain and file key places, locked and unreadable states; `server/src/vault/vault.test.ts`.
- [x] 1.2 macOS, Windows and Secret Service key stores that never prompt; `server/src/vault/keychain.test.ts` with fake helpers.
- [x] 1.3 Jira token and sign-in recovery key through the vault; one-time migration of `source-secrets*.json` and `auth-token` without loss.
- [x] 1.4 CLI, login page, doctor and service install name the vault and `herdr-world auth show --reveal`.
- [x] 1.5 Vault tab shows backend, state, names and moved secrets; `web/src/configuration.browser.tsx`.
- [x] 1.6 Storage catalog, capability notes, deployment and security guides; older-folder fixture `scripts/vault-legacy.fixture.ts`.
- [x] 1.7 Session signing secret and Web Push private key in the vault, migrated from `session-secret.json` and `web-push.json`; `server/src/config/session-secret.test.ts`, `server/src/notifications/web-push.test.ts`, `server/src/cli/push.test.ts`.
- [x] 1.8 Vault transactions serialized across processes; `server/src/vault/vault.test.ts` races four World processes.
- [x] 1.9 Vault status published in `world.snapshot` and read from the World replica; `server/src/vault/vault-watch.test.ts`, `server/src/world/world-cross-view.test.ts`.
- [x] 1.10 A vault World can't open is kept unchanged and refuses writes; `herdr-world vault show|reset` and a doctor check; `server/src/vault/vault.test.ts` (key file gone, different key, damaged byte, keychain item gone, each with the right key back), `server/src/cli/vault.test.ts`, `scripts/vault-legacy-fixture.test.ts`.
- [x] 1.11 Sign-in keys sealed with the key file in a keychain vault, so a locked keychain keeps sign-in, the CLI and `auth rotate` working; a dead process's lock taken over; unreadable older files named; `server/src/vault/vault.test.ts`, `server/src/cli/auth.test.ts`, `server/src/cli/world.test.ts`.
- [x] 1.12 `herdr-world rollback` stops before a release without the vault until `--yes`; `--world-vault` probe; `server/src/cli/update.test.ts`, `server/src/cli/index.test.ts`.
- [x] 1.13 A vault World can't open or a busy one keeps the CLI signing with the running World's stand-in session key (`session-standin.json`), devices and earlier sessions paused until the key is back, a saved Jira token's refusal names the vault's reason, and the vault's lock is renamed in with its owner record and taken over under a guard; `server/src/config/session-secret.test.ts`, `server/src/cli/world.test.ts`, `server/src/http/sign-in.test.ts`, `server/src/sources/service.test.ts`, `server/src/vault/vault.test.ts` (eight processes on a dead process's lock).
- [x] 1.14 Only the World service that owns the data folder moves older secret files into the vault; this release's CLI only reads them beside an older running World, and `auth rotate` replaces an older `auth-token` in place; `server/src/cli/world.test.ts`, `server/src/cli/auth.test.ts`, `server/src/config/session-secret.test.ts`, `server/src/config/auth-token.test.ts`, `server/src/sources/service.test.ts`, `scripts/vault-legacy-fixture.test.ts`.
