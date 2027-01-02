## MODIFIED Requirements

### Requirement: Private named integration vault

Every World secret SHALL stay in the service's one private vault, encrypted in
World's data folder. Status SHALL show only the backend, its state, secret
names, labels, consumers and secrets moved in, never values. Files SHALL be
replaced atomically with private permissions and unsafe read targets refused. An
unreadable vault SHALL be kept unchanged, refuse writes and be reported with its
reason; a closed storage owner SHALL refuse writes.

#### Scenario: Legacy token or unavailable vault

- **WHEN** the vault contains the old Jira token format or cannot be read safely
- **THEN** the old supported token can be used and rewritten in the named format,
  or status explains unavailability without disclosing a token value

#### Scenario: A vault World can't open is kept

- **WHEN** World starts with a vault whose key file or keychain item is missing
  or different, or whose file is damaged
- **THEN** World starts without replacing it, refuses to save secrets, and the
  Vault tab, the log and `herdr-world vault show` say why
- **AND** putting the right key back and restarting brings every secret back
- **AND** until World restarts, this computer's agent CLI keeps signing with the
  key the running World signs with, also after the right key is back
- **AND** only `herdr-world vault reset` sets it aside under a numbered name and
  lets World start a new vault

#### Scenario: Signing every browser out while the vault can't be opened

- **WHEN** `herdr-world auth revoke-sessions` runs while World can't open its
  vault, or while a version 3 keychain vault is locked
- **THEN** it signs nobody out, says why and changes no file, because the
  vault's session key would bring earlier devices back with its key
- **AND** once the vault opens again it signs every browser out for good

#### Scenario: Every World secret in the vault

- **WHEN** World keeps an integration token, the sign-in recovery key, the
  session signing secret or the Web Push private key
- **THEN** it is in the vault, and no World file outside it holds the value once
  any older file has moved in

## ADDED Requirements

### Requirement: Vault changes serialized across World processes

Every change to the vault SHALL be one read/modify/write transaction
serialized across World's processes, so no write is lost. A turn left by a
World process that no longer runs on this computer SHALL be taken over at once;
a writer that can't take its turn SHALL fail as busy, without changing the
vault and without blaming the keychain.

#### Scenario: Two World processes write at once

- **WHEN** the service saves a Jira token while the CLI rotates the sign-in
  recovery key
- **THEN** the vault holds both new values

#### Scenario: A crash left the vault's lock behind

- **WHEN** a World process stopped mid-write and its lock is still there
- **THEN** the next write takes it over without waiting, and the vault keeps
  every value

#### Scenario: Many processes take a dead process's lock over at once

- **WHEN** several World processes save at once while a dead process's lock,
  or one without its owner record, is still there
- **THEN** one of them takes it over, the rest queue, and every save is kept

### Requirement: One published vault status

World SHALL publish the vault's status once in `world.snapshot`, and every view
SHALL read that one value. A change by the service or by another World process
SHALL reach every view without any secret value.

#### Scenario: Every view shows one vault

- **WHEN** a secret is saved by the service or by another World process
- **THEN** every browser's Vault tab shows the same published status, without
  any secret value

### Requirement: Vault key kept outside the vault without prompts

The vault's key SHALL be kept in the operating system's keychain when one is
reachable without a prompt, and otherwise in a separate owner-only key file.
The place SHALL be chosen when the vault is made and SHALL NOT change on its
own. Probing a keychain SHALL never wait on a person, and a locked keychain
SHALL leave World running and be retried. In a keychain vault the sign-in
keys SHALL be sealed with an owner-only key file, so sign-in and the CLI never
wait on the keychain.

#### Scenario: No keychain within reach

- **WHEN** there is no screen, the keychain is locked, or the keychain is switched off
- **THEN** World starts without waiting, keeps the key in the owner-only key
  file, and the Vault tab says it uses the encrypted file

#### Scenario: Keychain locked later

- **WHEN** the vault's key is in the keychain and the keychain is locked
- **THEN** World keeps running, reports the vault as locked, and reads the
  integration tokens and Web Push key again once the keychain is unlocked

#### Scenario: Keychain locked when World starts

- **WHEN** World starts while the keychain holding the vault's key is locked
- **THEN** the recovery key, signed-in devices, the agent CLI and
  `herdr-world auth rotate` keep working, and nobody is signed out

### Requirement: Older secret files move into the vault once

On start World SHALL move supported older secret files into the vault, removing
each only after the vault returns its value. While the vault is locked, or an
older release writes such a file again, the older file SHALL still be read, and
World SHALL keep its secret in every rewrite of that file until the vault
returns it. An older file World can't read SHALL be left in place and named,
by secret, in the vault's status and the log.

#### Scenario: Older data folder

- **WHEN** World starts on a data folder with `source-secrets.json`,
  `auth-token`, `session-secret.json` and a `web-push.json` holding its private
  key
- **THEN** every secret is in the vault, the older secret files are gone,
  `web-push.json` keeps its public key and devices without the private key,
  sign-in, signed-in devices, notifications and the integration keep working,
  and the Vault tab names what moved in

#### Scenario: Locked vault and an older push key

- **WHEN** World starts with the vault locked and a `web-push.json` holding its
  private key, and a device then enrols or is removed
- **THEN** Web Push works, the rewritten `web-push.json` still holds the private
  key, and after a restart Web Push still works with the same public key

#### Scenario: A damaged or linked older file

- **WHEN** World starts with a `source-secrets.json` that is damaged or a link
- **THEN** World starts, leaves the file in place, and the Vault tab and the
  log name the secret it couldn't move

### Requirement: Only the owning World service moves older secret files

Only the World service that owns the data folder, once it holds the folder's
lock, SHALL move an older secret file into the vault. The CLI SHALL only read
an older file (it wins while it is there, otherwise the vault) and SHALL NOT
move, remove, narrow or rewrite it, or make a vault to read it; `herdr-world
auth rotate` SHALL replace an older `auth-token` in place.

#### Scenario: This release's CLI on a folder an older World still runs on

- **WHEN** this release's CLI (`auth show`, `url`, `vault show`, agents'
  commands) reads a data folder with a plain `session-secret.json`,
  `auth-token`, `source-secrets.json` and `web-push.json`
- **THEN** its token matches the older World's, every file is unchanged, and
  no vault file is made

#### Scenario: Rotating beside an older World

- **WHEN** `herdr-world auth rotate` runs on a data folder with a plain
  `auth-token`
- **THEN** the new recovery key is in that `auth-token` file and no vault file
  is made

### Requirement: Rollback stops before a release without the vault

`herdr-world rollback` SHALL ask the previous executable whether it reads
World's vault. With `vault.json` present and a release that predates the
vault, rollback SHALL stop, changing nothing, and say that every browser
signs out and Jira and Web Push stay off until the next update; `--yes` SHALL
go back anyway, and rollback SHALL never change the vault.

#### Scenario: Rolling back to a release before the vault

- **WHEN** `herdr-world rollback` would go back to such a release
- **THEN** rollback explains what stops working and changes nothing, and
  `herdr-world rollback --yes` goes back with the vault unchanged
