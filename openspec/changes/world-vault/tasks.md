## 1. Vault

- [x] 1.1 Encrypted vault with keychain and file key places, locked and unreadable states; `server/src/vault/vault.test.ts`.
- [x] 1.2 macOS, Windows and Secret Service key stores that never prompt; `server/src/vault/keychain.test.ts` with fake helpers.
- [x] 1.3 Jira token and sign-in recovery key through the vault; one-time migration of `source-secrets*.json` and `auth-token` without loss.
- [x] 1.4 CLI, login page, doctor and service install name the vault and `herdr-world auth show --reveal`.
- [x] 1.5 Vault tab shows backend, state, names and moved secrets; `web/src/configuration.browser.tsx`.
- [x] 1.6 Storage catalog, capability notes, deployment and security guides; older-folder fixture `scripts/vault-legacy.fixture.ts`.
