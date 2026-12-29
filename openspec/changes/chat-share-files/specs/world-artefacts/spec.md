## ADDED Requirements

### Requirement: Native send-file evidence

A harness tool call that sends a named file to the harness's own client (Claude
Code's SendUserFile) SHALL be recorded as artefact evidence `native_send`, with
the call's caption. Its Chat card SHALL say the file was sent in that harness
and is not available in World, and SHALL offer **Share to Chat**.

#### Scenario: A native send in Chat

- **WHEN** a Claude agent sends `report.pdf` with SendUserFile
- **THEN** its Chat shows a card saying it was sent in Claude Code, with Share to Chat

### Requirement: Share to Chat copies only a recorded send

World SHALL copy a natively sent file only when the owner chooses Share to
Chat, only on the agent's own connection and current runtime generation on
World's own computer, and only for a path the host's Library recorded for that
call, with the caption and time the card showed, at the generation the card
was read at. A later send or change of the file SHALL NOT stand in for the one
shown. It SHALL NOT copy it on its own. A sent path SHALL be kept exactly as
sent.

#### Scenario: The owner shares a native send

- **WHEN** the owner chooses Share to Chat on that card
- **THEN** the PDF appears in that agent's Chat as a shared file with the call's caption

#### Scenario: A path the Library did not record

- **WHEN** a Share to Chat request names a path or pane the Library has no native send for
- **THEN** World refuses and copies nothing

#### Scenario: The agent sent the file again

- **WHEN** the Library's record of that file now has another caption or time than the card the owner chose
- **THEN** World refuses as stale and copies nothing

### Requirement: Share to Chat credits only the send's maker

World SHALL save a Share to Chat only while the agent in that pane is still the
send's maker, by its reported session, both when World admits the share and
when it saves it.

#### Scenario: Another agent took the pane

- **WHEN** the agent that sent the file left the pane and another agent sits there, before or while World copies
- **THEN** World refuses, credits nothing to the new agent and keeps no copy
