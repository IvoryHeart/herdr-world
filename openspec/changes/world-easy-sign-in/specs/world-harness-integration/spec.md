## ADDED Requirements

### Requirement: First agent with no harness installed

When none of the harnesses World lists for a host is installed there, New
agent SHALL show one step instead of an empty choice: install one of the
harnesses World supports, sign in to it, then Check again. Each harness's
install line SHALL be the one World publishes in that host's harness row, and
World SHALL NOT install any of them itself.

#### Scenario: A fresh host without agents

- **WHEN** a person opens New agent on a host where no listed harness is
  installed
- **THEN** New agent lists every harness World supports with how to install
  it, says to sign in to it, and points to Check again, which reads the host
  again

#### Scenario: Install lines come from the host's published row

- **WHEN** New agent shows the first-agent step for a host whose harness row
  World has published (`harnesses` in `world.snapshot`)
- **THEN** it lists every harness that row has as not installed, including
  one only the host's runtime reports, never a fixed set, each with that row's
  `supports.install` (a command, a page or a pointer to its documentation),
  never the browser's own copy of the registry
