## ADDED Requirements

### Requirement: First agent with no harness installed

When none of the harnesses World lists for a host is installed there, New
agent SHALL show one step instead of an empty choice: install one of the
harnesses World supports, each with its install command, page or a pointer to
its documentation from World's harness registry, sign in to it, then Check
again. The list SHALL be every harness World lists for that host, never a
fixed set, and World SHALL NOT install any of them itself.

#### Scenario: A fresh host without agents

- **WHEN** a person opens New agent on a host where no listed harness is
  installed
- **THEN** New agent lists every harness World supports with how to install
  it, says to sign in to it, and points to Check again, which reads the host
  again
