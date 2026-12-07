## ADDED Requirements

### Requirement: Letters from another person's World

A letter (an ask) from another person's World SHALL carry only its question, options and answer, SHALL be labelled untrusted with its sender, and SHALL follow the existing delivery rules: never typed into a shell, ssh, docker or similar foreground process. One answer SHALL close it, in both Worlds.

#### Scenario: A letter arrives

- **WHEN** Dev A's agent asks Dev B's agent on pair-box how a payment is retried
- **THEN** Dev B's Post office shows the letter as from Dev A, untrusted, and Dev B's agent answers it on Dev B's account
