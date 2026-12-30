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
- **AND** only `herdr-world vault reset` sets it aside under a numbered name and
  lets World start a new vault

#### Scenario: Every World secret in the vault

- **WHEN** World keeps an integration token, the sign-in recovery key, the
  session signing secret or the Web Push private key
- **THEN** it is in the vault, and no World file outside it holds the value once
  any older file has moved in

## ADDED Requirements

### Requirement: Vault changes serialized across World processes

Every change to the vault SHALL be one read/modify/write transaction
serialized across World's processes, so no write is lost; a writer that can't
take its turn SHALL fail without changing the vault.

#### Scenario: Two World processes write at once

- **WHEN** the service saves a Jira token while the CLI rotates the sign-in
  recovery key
- **THEN** the vault holds both new values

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
SHALL leave World running and be retried.

#### Scenario: No keychain within reach

- **WHEN** there is no screen, the keychain is locked, or the keychain is switched off
- **THEN** World starts without waiting, keeps the key in the owner-only key
  file, and the Vault tab says it uses the encrypted file

#### Scenario: Keychain locked later

- **WHEN** the vault's key is in the keychain and the keychain is locked
- **THEN** World keeps running, reports the vault as locked, and reads secrets
  again once the keychain is unlocked

### Requirement: Older secret files move into the vault once

On start World SHALL move supported older secret files into the vault, removing
each only after the vault returns its value. While the vault is locked, or an
older release writes such a file again, the older file SHALL still be read, and
World SHALL keep its secret in every rewrite of that file until the vault
returns it.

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
