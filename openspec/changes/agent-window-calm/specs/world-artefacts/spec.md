## MODIFIED Requirements

### Requirement: Made summaries and Chat cards

An agent's Desk card, Town peek and Chat SHALL each show a short "Made"
summary (the count and the latest one or two titles) that opens the Library's
"Made by agents" wing on that agent. Chat SHALL NOT draw artefacts as cards
among its messages, except a harness's own send (`native_send`), whose Share
to Chat card stays where it was sent. No view SHALL keep its own artefact list.

#### Scenario: Open what an agent made from Desk
- **WHEN** the owner clicks an agent's "Made" summary on Desk
- **THEN** the Library SHALL open on that agent's artefacts

#### Scenario: Chat of an agent that made many things
- **WHEN** the owner opens Chat for an agent that made 24 artefacts
- **THEN** Chat SHALL show its "Made 24" summary above the conversation and no
  artefact cards among the messages

#### Scenario: A file a harness sent itself keeps its card
- **WHEN** an agent that made 3 artefacts also sent one file with its harness's own send-file tool
- **THEN** Chat SHALL show its "Made" summary and only that sent file's card, with Share to Chat, among the messages
