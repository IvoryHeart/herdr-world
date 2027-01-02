## Store

`vault.json`: `{version: 4, key: {place, id}, nonce, data, service?}`. `data`
is AES-256-GCM over `{secrets: {<entry>: <value>}}` with a fresh 12-byte nonce
per write and the key place and key id as additional data (tagged `v3`, so a
version 3 file opens unchanged). A keychain vault adds `service: {id, nonce,
data}`: the unattended secrets (`login.token`, `session.secret`) sealed with the
`vault.key` file key, so sign-in and the agent CLI never wait on a locked
keychain. A version 3 keychain vault is split this way once it opens; until
then its sign-in keys are in `data`, so while locked it refuses every write and
a stand-in key is kept outside the vault instead of shadowing them. While the keychain is
locked, a write to a version 4 vault that changes only unattended secrets
reseals `service` and keeps `data` byte for byte; any other write refuses. Entries are
secret names (`login.token`) or, for per-instance secrets, `jira.token@<instance>`
where the instance comes from a `source-secrets-<hash>.json` settings name.
Writes replace the file atomically with mode 0600; links and non-regular files
are refused.

Every read/modify/write is one transaction under `vault.json.lock`: the
service, the CLI and a second service queue on it, so a Jira save racing
`auth rotate` keeps both. A writer makes its own directory holding
`owner` (`<host> <pid> <nonce>`) and renames it into place, so a lock never
exists without its owner record. A lock whose owner is a process on this host
that no longer runs, one older than 60 s, or one with no owner record after
2 s (an older build's, or a crash mid-take) is left over: under a second lock,
`vault.json.lock.takeover`, a writer renames it aside, checks it moved the
same owner record and removes it, or puts it back. A writer releases only the
lock that still holds its own record, so a takeover never frees another
writer's lock; directory names and ages from the file system, not inode
numbers or a clock, decide. A crash never stalls later writes beyond those
2 s. A writer that can't take the lock within about 5 s fails with
"busy with another World process" and changes nothing; the
startup log gives that reason, never "keychain locked".

Secrets: `jira.token@<instance>`, `login.token` (sign-in recovery key),
`session.secret` (session signing state; rotating it signs devices out) and
`push.vapid` (Web Push private key; `web-push.json` keeps the public key and
devices). A new install's push key goes into the vault before `web-push.json`
is published without it.

The 32-byte key's id is a truncated SHA-256 of the key. It lives either in the
keychain (service `herdr-world-vault`, account `vault-<id>`) or in `vault.key`
(hex, 0600). The place is fixed when the vault is made: a later keychain does
not move it, and a locked keychain is never replaced by a file key, so no copy
of a keychain-kept key ever lands on disk. The unattended secrets are the
tradeoff: anything that can read the user's files can read them, as with the
file backend; integration tokens and the Web Push key stay behind the keychain.

## Backends never prompt

- Linux: the Secret Service collection's `Locked` property over D-Bus
  (`busctl`, else `gdbus`), then a `secret-tool lookup` of a probe item (exit 0,
  or 1 with no output, means it answers); values go on stdin.
- macOS: only in an Aqua session with a default keychain; `security -i` reads
  commands on stdin so values stay out of the process list.
- Windows: `CredRead`/`CredWrite`/`CredDelete` through PowerShell, value on stdin.

Every helper has a timeout. Anything else (no session bus, no screen, an
error) is "absent" and the vault uses the file key.

## States

`open`, `empty`, `locked` (key in a keychain that is locked or out of reach:
reads return only the unattended secrets, other writes refuse, the next access
tries again) and
`unreadable` (damaged file, or its key is missing or different: kept byte for
byte, writes refuse with the reason, status, log, `herdr-world vault show` and
doctor say why; the right key brings every secret back). Only the owner's
`herdr-world vault reset` sets it aside as `vault.unreadable-<n>.json` (and
`vault.unreadable-<n>.key`) so the next write makes a new vault; numbered, not
dated, so the vault reads no clock. At startup an unreadable or busy vault gives the listener a stand-in
recovery key (in memory) and session secret; a locked one still gives the
real ones. The stand-in session secret is kept owner-only in
`session-standin.json`, so this computer's CLI (`herdr-world open`, `pair`,
agents' commands) signs with the running World's key and later broken starts
reuse it; devices signed in earlier stay paused in `sign-in.json` (with any
earlier sessions still able to join) and return with the vault's key. The
vault's key wins at the next start once it reads again and the file goes; a
vault that opens without one takes the stand-in in. Until that start the CLI
reads the stand-in first, since the running World still signs with it.
`herdr-world auth revoke-sessions` refuses, changing nothing, while the vault
can't be opened or a version 3 keychain vault is locked: the vault's session key
(and the paused devices tied to it) would come back with the key, so dropping
only the stand-in would promise a sign-out that doesn't hold. Web Push stays off while locked unless an
older `web-push.json` still holds its key, and returns when World restarts
after the keychain is unlocked; a device change rewrites that file
with the key until the vault takes it.

## Publication

World publishes `vault` (status, never values) in `world.snapshot`;
Settings › Integrations › Vault reads it from the browser's World replica.
`server/src/vault/vault-watch.ts` rereads the status at once after a write in
the service, and while a browser is connected looks every 5 s at the vault, its
key file and the older files, rereading when one changed (a CLI write) and
asking a locked keychain again every minute. Only a changed status advances
the revision.

## Migration

`migrate()` reads each legacy file; a value equal to the vault's or written
into the vault is confirmed by reading it back before the file is removed.
While a legacy file exists it wins on read, so an older release that wrote it
after an upgrade is not lost. A locked vault keeps the legacy files for a later
start, except the unattended secrets, which move at once. A legacy file World
can't read (damaged, a link) is left in place and listed by secret name in
status `notMoved` (fixed labels; a parse error could quote the file); status
`moved` lists what this process moved. The service logs both once at start.

Only the service that owns the data folder migrates, after it takes the
folder's lock: the session key at its listener start, the Jira token and
recovery key when its sources start (`moveIntoVault`), the Web Push key when
Web Push starts. The service's configuration reads the recovery key before
the lock without moving it. The CLI may be reading the folder of a World of an
older release, which keeps signing with `session-secret.json` and answers its
own CLI from the older files, so the CLI only reads them (no move, removal,
mode repair or new vault); `auth rotate` writes an older `auth-token` in place
and `auth revoke-sessions` removes an older session key, as those releases did.

## Rollback

Releases before the vault can't read it. Every executable with the vault
answers `--world-vault` with the newest format it reads; `herdr-world rollback`
asks the previous executable, and with `vault.json` present and no answer it
stops, changing nothing, and explains (every browser signs out; Jira and Web
Push stay off until the next update) until `--yes`. It never changes the vault.

## What the file key protects

It keeps secrets out of a copied `vault.json`, logs and the browser. It does not
protect against anything that reads the user's files, which can read
`vault.key` too; the keychain backend closes that gap for copies of the data
folder.

## Outside the vault

Sign-in digests in `sign-in.json` (salted hashes, not secrets) and
`HERDR_WORLD_PASSWORD`/`HERDR_WORLD_PIN` (configured by the user in the
environment). Third-party vaults plug in as another `KeyStore` or `Vault`.
