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
shown. Otherwise only the owner's sends setting copies it. A sent path SHALL
be kept exactly as sent.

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

### Requirement: The owner chooses whether verified sends land in Chat

**Files your agents send** SHALL be one World setting (`chatNativeSends`,
`wait` or `chat`), published in `world.snapshot` and changed only through
`world.command`; without a stored value it SHALL be `wait`. With `wait`
every send SHALL keep its Share to Chat card.

#### Scenario: Sends wait by default

- **WHEN** no choice is stored and a verified agent sends a file in its harness
- **THEN** its Chat shows the Share to Chat card and nothing is copied

### Requirement: Verified sends land in Chat once

With `chatNativeSends` set to `chat`, a harness's own send made within the
last 10 minutes SHALL land once in the maker's Chat as a share by the agent,
when World verifies the maker as for Share to Chat. While the setting is
`chat`, World SHALL read each local host's Library on its own schedule. A send
World cannot verify SHALL keep its Share to Chat card. A send that became a
share SHALL NOT show its card or land again.

#### Scenario: The owner chose Show in Chat

- **WHEN** the setting is `chat` and a verified agent on World's computer sends `notes.md`
- **THEN** every browser's Chat for that agent shows the note rendered, once, without the Share to Chat card, and `share ls` lists it

#### Scenario: A send World cannot verify

- **WHEN** the setting is `chat` and the send came from another computer, another agent now sits in the pane, or the record carries no session
- **THEN** nothing is copied and the card still offers Share to Chat
