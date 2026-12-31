## ADDED Requirements

### Requirement: Opt-in usage ping
World SHALL send nothing about its use unless the user said yes. With consent, World SHALL send
at most one usage ping a day carrying only its version, operating system, processor type, install
channel and a count of days active in the last seven days, to a configured address, and SHALL ship
with no address configured.

#### Scenario: Fresh install
- **WHEN** World starts with no usage-ping choice saved
- **THEN** it sends nothing and every view shows one consent card with the exact notice, a preview of the payload and Yes, No and Ask later

#### Scenario: No or Ask later
- **WHEN** the user chooses No or Ask later
- **THEN** World sends nothing; after Ask later the card returns only once World has restarted

#### Scenario: Yes
- **WHEN** the user chooses Yes and an address is configured
- **THEN** World sends exactly the previewed payload to that address with no credentials or identifier, within an hour and then at most once a day with random delay, and a failed send is not retried until the next day

#### Scenario: Turned off
- **WHEN** the setting is changed to off, or the environment sets `HERDR_WORLD_USAGE_PING=off`
- **THEN** World sends nothing; with the environment override the card is not shown and Settings says the install turned it off

#### Scenario: No address
- **WHEN** no valid usage-ping address is configured
- **THEN** World sends nothing even with consent, and the notice says so

#### Scenario: Choice through World
- **WHEN** a view changes the usage-ping choice
- **THEN** the change goes through World's setting command and its history, and every view shows the one published usage-ping status
