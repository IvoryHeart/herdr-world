## ADDED Requirements

### Requirement: Open pull requests on the command line

`herdr-world pulls [--json]` SHALL list the open pull requests of World's open projects as World's Warehouse shows them: each with its bay and World's reason for it. It SHALL read World's existing pull-request source, make no GitHub request of its own and change nothing.

#### Scenario: Same bays as the Warehouse

- **WHEN** Town's Warehouse shows a pull request in a bay
- **THEN** the command lists it in that bay with the same reason

#### Scenario: GitHub is off or signed out

- **WHEN** World cannot read GitHub
- **THEN** the command says why and does not report an empty list as complete
