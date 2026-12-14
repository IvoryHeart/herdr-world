## ADDED Requirements

### Requirement: Shared runs through harness adapters

Shared runs SHALL go through one harness adapter per harness, giving its headless command, the one address, calls and headers of its model, the variables a run needs to reach World's relay, Vault name, output reading, quota detection and handover prompt. Version 1 SHALL ship the Claude adapter. Every other supported harness SHALL be listed as planned or not supported with its reason until its adapter lands. Adding a harness SHALL need only its adapter and tests.

#### Scenario: A harness without an adapter

- **WHEN** Dev A tries to start a shared run with a harness that has no adapter yet
- **THEN** World shows it as planned or not supported with its reason and starts no run

#### Scenario: A harness World knows no one-task command for

- **WHEN** World lists the harnesses a shared container can run
- **THEN** that harness is listed as not supported with that reason, and one whose one-task command World knows but has not checked is listed as planned

#### Scenario: Quota exhausted

- **WHEN** a Claude run's output shows a usage limit
- **THEN** the adapter reports it, the run stops, and the owner is offered a handover or help
