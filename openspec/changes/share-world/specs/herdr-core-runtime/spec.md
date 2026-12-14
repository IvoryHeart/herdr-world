## ADDED Requirements

### Requirement: Two Worlds observe one shared core session

pair-box's herdr-core session SHALL admit the two Worlds of its share and no other. In the `shared-account` mode both Worlds SHALL open the socket as the one container account. In the `per-person` mode a broker in pair-box SHALL hold the socket and SHALL admit each World as its person, starting that person's runs under their own Linux user. Facts both Worlds must agree on SHALL live in the session's `herdr-app` document or pair-box's tasks file; each World's own overrides SHALL stay its own.

#### Scenario: A third World

- **WHEN** a World that holds no grant for the share tries to connect to pair-box
- **THEN** it is refused before it reaches the core socket

### Requirement: A shared run's environment holds no credential

World SHALL give a run in a shared container only the address of its model relay and a random placeholder made for that run, as per-run environment on `terminal.run`. It SHALL NOT put a credential in the container's environment, arguments, files or core's run record, nor write a credential or a placeholder to a log, World's stores, a history entry, an error or any published fact.

#### Scenario: A Claude run

- **WHEN** Dev B's World starts a headless Claude run on pair-box
- **THEN** the run gets the relay's address and its placeholder, its model calls are made by Dev B's World with Dev B's token, and neither the container nor any snapshot, log or history entry holds that token

### Requirement: A started local shared container is a host

When World starts a shared container on this computer's engine, it SHALL add the container's herdr-core session as a host profile through the profile creation path views use, so every view and the CLI show it as its own island. The profile SHALL store only the engine, the share id and the fields every profile has. A stopped container's host SHALL stay and show offline; a removed container's host SHALL be removed with it.

#### Scenario: Start adds an island

- **WHEN** the person starts a shared container for share `demo` on Docker
- **THEN** World adds a herdr-core profile holding only `docker` and `demo`, and every view and the CLI show one more host, its own island

#### Scenario: Remove

- **WHEN** the person removes the container
- **THEN** its host profile is removed and no view shows the island

### Requirement: World derives a shared container's login route

World SHALL derive the container name, the login route, the SSH options and the core's session and state directory from the profile's engine and share id, and SHALL NOT store an SSH option, command or key. The login SHALL run through the engine (`<engine> exec -i <container> sshd -i`) as the image's shared account, with the person's own SSH agent or default keys. A script World runs for that host SHALL run inside the container through its engine.

#### Scenario: A profile with an SSH option

- **WHEN** a saved or submitted container profile carries an SSH destination, a proxy command, a key path or a core state directory
- **THEN** World refuses it and keeps nothing of it

#### Scenario: A container profile made by hand

- **WHEN** a browser or the CLI sends `connections.create`, `connections.update` or `connections.test` with a `container` profile
- **THEN** World refuses it and only starting the container in Integrations, Containers adds the host

#### Scenario: A feature with no container route

- **WHEN** a feature that needs its own SSH route (a terminal upload or a web IDE) is asked of a shared container's host
- **THEN** World answers "Not available in a shared container yet" and runs nothing on this computer

### Requirement: A recipient's World logs in through the sharer's

In the recipient's World, the login and every script World runs for that host SHALL go through the sharer's World with the same pinned client options. Nothing for that host SHALL run on the recipient's own container engine.

#### Scenario: A container here with the same name

- **WHEN** Dev B's own engine also runs a share container named `demo`
- **THEN** everything for Dev A's `demo` still goes through Dev A's World or is refused

### Requirement: World pins a shared container's host key through its engine

World SHALL read the container's SSH host key through the engine on every connect (a recipient's World SHALL use the key pinned from the sharer's World) and SHALL check the login strictly against a known-hosts file it owns for that connection, never the person's own known-hosts file.

#### Scenario: A changed host key

- **WHEN** the key the login presents differs from the one the engine printed for that container
- **THEN** the connection fails and World writes nothing to the person's own SSH files
