## Why

World's secrets were spread over plain files and the environment: the Jira
token in an owner-only `source-secrets.json`, the generated sign-in recovery key
in `auth-token`. A copy of the data folder (a backup, a synced folder) carried
both in the clear, and every new secret would add another file (#1900).

## What Changes

- One vault for every World secret: `vault.json` in the data folder, sealed
  with AES-256-GCM. Its key is in the system keychain (macOS Keychain, Windows
  Credential Manager, Linux Secret Service) when one answers without a prompt,
  otherwise in an owner-only `vault.key` beside it. The place is chosen once.
- Keychain probes never wait on a prompt: no screen, a locked keyring or
  `HERDR_WORLD_VAULT_KEYCHAIN=off` means the encrypted file. A locked keychain
  later leaves World running; reads retry on their own.
- The Jira token, the sign-in recovery key, the session signing secret and the
  Web Push private key live in the vault. On first start World moves the older
  `source-secrets*.json`, `auth-token` and `session-secret.json` in, and the
  private key out of `web-push.json`, removing each only after the vault
  returns its value.
- Every vault change is one transaction serialized across World processes, so
  the service and the CLI never lose each other's writes.
- World publishes the vault's status in `world.snapshot`; Settings →
  Integrations → Vault shows the backend, whether it is locked, the secrets by
  name and what uses them, and what moved in from older files.
- `herdr-world auth show --reveal` prints the recovery key; the login page,
  `auth`, `doctor` and service install name the vault instead of a token file.
- `scripts/vault-legacy.fixture.ts` writes an older data folder for trying the
  migration.

## Capabilities

### Modified Capabilities

- `world-surfaces/integrations`: the private vault holds every World secret,
  with keychain and encrypted-file backends and a one-time migration.

## Impact

New `server/src/vault/` (replaces `server/src/integrations/vault.ts`); the
auth-token, session secret, Web Push, `herdr-world push`, World publication
(`vault` in `world.snapshot`), sources, integrations HTTP, CLI
auth/doctor/service-context,
plugin command, service manager and server config callers; the Integrations
Vault tab. New data files `vault.json` and `vault.key` and one keychain item
(catalogued); `source-secrets*.json` and `auth-token` become legacy, read until
moved; `session-secret.json` becomes legacy and `web-push.json` no longer holds
the private key. Sign-in digests and the password/PIN environment variables are
unchanged.
