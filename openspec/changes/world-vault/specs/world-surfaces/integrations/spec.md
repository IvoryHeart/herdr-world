## MODIFIED Requirements

### Requirement: Private named integration vault

Every World secret (integration tokens, the sign-in recovery key) SHALL stay
in the service's one private vault, encrypted in World's data folder. Browser
status SHALL show only the backend, its state, secret names, labels, consumers
and secrets moved in, never values. Files SHALL be replaced atomically with
private permissions and unsafe read targets refused. An unreadable vault SHALL
report that secrets must be set again; a closed storage owner SHALL refuse
writes.

#### Scenario: Legacy token or unavailable vault

- **WHEN** the vault contains the old Jira token format or cannot be read safely
- **THEN** the old supported token can be used and rewritten in the named format,
  or status explains unavailability without disclosing a token value

## ADDED Requirements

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
older release writes such a file again, the older file SHALL still be read.

#### Scenario: Older data folder

- **WHEN** World starts on a data folder with `source-secrets.json` and `auth-token`
- **THEN** both secrets are in the vault, both files are gone, sign-in and the
  integration keep working, and the Vault tab names what moved in
