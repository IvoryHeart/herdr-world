## ADDED Requirements

### Requirement: Two Worlds observe one shared core session

pair-box's herdr-core session SHALL admit the two Worlds of its share and no other. In the `shared-account` mode both Worlds SHALL open the socket as the one container account. In the `per-person` mode a broker in pair-box SHALL hold the socket and SHALL admit each World as its person, starting that person's runs under their own Linux user. Facts both Worlds must agree on SHALL live in the session's `herdr-app` document or pair-box's tasks file; each World's own overrides SHALL stay its own.

#### Scenario: A third World

- **WHEN** a World that holds no grant for the share tries to connect to pair-box
- **THEN** it is refused before it reaches the core socket

### Requirement: Per-run environment without files

World SHALL pass a run's credentials as per-run environment on `terminal.run` and SHALL NOT write them to a file, log them, store them in World's stores or include them in any published fact. In the `per-person` mode the credential proxy SHALL add them so they never enter the container.

#### Scenario: A Claude run

- **WHEN** Dev B's World starts a headless Claude run on pair-box
- **THEN** Dev B's token reaches only that run, no file in pair-box holds it, and no snapshot, log or history entry contains it
