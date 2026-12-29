## Store

`vault.json`: `{version: 3, key: {place, id}, nonce, data}`. `data` is
AES-256-GCM over `{secrets: {<entry>: <value>}}` with a fresh 12-byte nonce per
write and the version, key place and key id as additional data. Entries are
secret names (`login.token`) or, for per-instance secrets, `jira.token@<instance>`
where the instance comes from a `source-secrets-<hash>.json` settings name.
Writes replace the file atomically with mode 0600; links and non-regular files
are refused.

The 32-byte key's id is a truncated SHA-256 of the key. It lives either in the
keychain (service `herdr-world-vault`, account `vault-<id>`) or in `vault.key`
(hex, 0600). The place is fixed when the vault is made: a later keychain does
not move it, and a locked keychain is never replaced by a file key, so no copy
of a keychain-kept key ever lands on disk.

## Backends never prompt

- Linux: the Secret Service collection's `Locked` property over D-Bus
  (`busctl`, else `gdbus`), then `secret-tool`; values go on stdin.
- macOS: only in an Aqua session with a default keychain; `security -i` reads
  commands on stdin so values stay out of the process list.
- Windows: `CredRead`/`CredWrite`/`CredDelete` through PowerShell, value on stdin.

Every helper has a timeout. Anything else (no session bus, no screen, an
error) is "absent" and the vault uses the file key.

## States

`open`, `empty`, `locked` (key in a keychain that is locked or out of reach:
reads return nothing, writes refuse, the next access tries again) and
`unreadable` (damaged file or lost key: status says so; the next write starts a
new vault). At startup a locked vault gives the listener an in-memory stand-in
recovery key and keeps the session secret, so devices stay signed in.

## Migration

`migrate()` reads each legacy file; a value equal to the vault's or written
into the vault is confirmed by reading it back before the file is removed.
While a legacy file exists it wins on read, so an older release that wrote it
after an upgrade is not lost. A locked vault keeps the legacy files for a later
start.

## What the file key protects

It keeps secrets out of a copied `vault.json`, logs and the browser. It does not
protect against anything that reads the user's files, which can read
`vault.key` too; the keychain backend closes that gap for copies of the data
folder.

## Not in the vault yet

The session signing secret (rotation signs devices out), sign-in digests (not
secrets), Web Push VAPID keys and `HERDR_WORLD_PASSWORD`/`HERDR_WORLD_PIN`
(configured by the user in the environment). Third-party vaults plug in as
another `KeyStore` or `Vault`.
