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

### Requirement: Letters in the other person's Post office

With the scope `ask`, the other person's World SHALL list the shared container's open questions beside its own, marked as from outside, untrusted and from an unverified asker. It SHALL bound and clean their text so that showing one fetches nothing, SHALL keep none of them in its stores, and SHALL NOT relay or deliver them. An answer or dismissal SHALL go to the sharer's World, which alone closes the question and delivers the answer.

#### Scenario: Dev B answers from their own Post office

- **WHEN** Dev B answers Dev A's question in Dev B's World
- **THEN** Dev A's World closes it once, as Dev B's answer, and it leaves Dev B's list

#### Scenario: A letter that names a picture

- **WHEN** a question from Dev A's World holds an image link, a tag or a terminal control character
- **THEN** Dev B's World shows it as words, and neither the browser nor a terminal acts on it

#### Scenario: The share ends

- **WHEN** Dev A revokes the share or takes `ask` away
- **THEN** Dev B's World lists none of its questions once it has learned of it and sends no answer
