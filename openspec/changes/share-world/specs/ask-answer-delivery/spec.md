## ADDED Requirements

### Requirement: Letters from another person's World

A letter (an ask) from another person's World SHALL carry only its question, options and answer, SHALL be labelled untrusted with its sender, and SHALL follow the existing delivery rules: never typed into a shell, ssh, docker or similar foreground process. One answer SHALL close it, in both Worlds.

#### Scenario: A letter arrives

- **WHEN** Dev A's agent asks Dev B's agent on pair-box how a payment is retried
- **THEN** Dev B's Post office shows the letter as from Dev A, untrusted, and Dev B's agent answers it on Dev B's account

### Requirement: What another person may see and answer

Only questions asked in the shared container SHALL cross to the other person's World; one kept for a World's owner never does. An answer from the other person SHALL be recorded as theirs, never as the owner's, and SHALL be refused when it holds control characters.

#### Scenario: Dev B answers Dev A's agent

- **WHEN** Dev B, holding `ask`, answers a question an agent asked in the shared container
- **THEN** Dev A's World records the answer under Dev B's login, and the agent reads it marked as another person's and untrusted

#### Scenario: A question for Dev A only

- **WHEN** an agent in the shared container asks a question kept for its owner
- **THEN** Dev B's World neither sees it nor can close it, even with its id
