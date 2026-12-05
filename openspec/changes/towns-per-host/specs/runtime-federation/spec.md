## ADDED Requirements

### Requirement: Read another host through its runtime

World SHALL read a host's files and run read-only commands there through the host's runtime first: herdr-core's `file.read` and `machine.exec`, and Herdr's API where it offers the read. It SHALL use plain `sh` over SSH only where the runtime offers no such read, such as a Herdr-TUI-only host. Later it MAY ask a World running on that host. A read SHALL NOT require Bun, Node or Python on the host. It MAY use them where present to go faster. World SHALL parse what it reads on its own computer, SHALL keep each read bounded and fenced by connection ID and generation, and SHALL never fall back to another connection.

World SHALL NOT install anything on another host, and SHALL NOT store anything there except a file that belongs to one agent launch. Such a file SHALL be readable only by the user, and SHALL be removed when that agent ends and swept again at reconnect.

#### Scenario: A herdr-core host without Bun, Node or Python

- **WHEN** World reads harness skills, memory files and usage logs on macbook, which runs herdr-core and has none of Bun, Node or Python
- **THEN** World lists and reads them through hc's `machine.exec` and `file.read`, and no command it runs there needs Bun, Node or Python

#### Scenario: A Herdr-TUI-only host

- **WHEN** World reads pi-lab's memory files and pi-lab runs only Herdr TUI
- **THEN** World reads them with plain `sh` over SSH, using only standard commands

#### Scenario: Secrets stay on the host

- **WHEN** World reads a harness's account limits on buildbox
- **THEN** the request that uses the harness's sign-in token runs on buildbox, and only the limit numbers reach World

### Requirement: Publish towns, reach and place status

World SHALL publish, in the same revision as its host grouping:
- each host as one machine, in World's host order, with this computer marked and a permanent machine id when the runtime gives one, so two connections to one machine are one host;
- each host's reach: the route that answered, and what is missing;
- each host's place status for its University, Library, Observatory, Apartments and office buildings, and the shared places' status, each with state (`live`, `reading`, `unavailable` or `offline`), reason, as-of time, the plaque's counts and the allowed actions;
- Reception's and the Post office's counts per host.

Views and the CLI SHALL read these and SHALL NOT work out a state, count, order or grouping themselves. An offline host's places SHALL keep their last facts with their as-of time, and allow no action. One shared layout function SHALL turn the host order and count into map positions for every view that draws towns.

#### Scenario: One machine reached twice

- **WHEN** macbook is connected through Herdr TUI and through herdr-core, and hc gives its machine id
- **THEN** World publishes one host for macbook, with both runtimes under it

#### Scenario: The CLI matches Town

- **WHEN** the user runs `herdr-world ls --json` while pi-lab is offline
- **THEN** it lists pi-lab's reach and each place's status, offline with the same as-of time Town shows, and no allowed actions
