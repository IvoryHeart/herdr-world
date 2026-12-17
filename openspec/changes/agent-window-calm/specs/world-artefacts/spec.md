## MODIFIED Requirements

### Requirement: Made summaries and Chat cards

An agent's Desk card, Town peek and Chat SHALL each show a short "Made"
summary (the count and the latest one or two titles) that opens the Library's
"Made by agents" wing on that agent. Chat SHALL NOT draw artefacts as cards
among the conversation's messages: what an agent made is not a message, and its
"Made" summary and the Library list it. No view SHALL keep its own artefact
list.

#### Scenario: Open what an agent made from Desk
- **WHEN** the owner clicks an agent's "Made" summary on Desk
- **THEN** the Library SHALL open on that agent's artefacts

#### Scenario: Chat of an agent that made many things
- **WHEN** the owner opens Chat for an agent that made 24 artefacts
- **THEN** Chat SHALL show its "Made 24" summary above the conversation and no
  artefact cards among the messages
