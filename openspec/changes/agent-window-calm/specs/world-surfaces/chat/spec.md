## MODIFIED Requirements

### Requirement: Honest agent startup presentation

When Chat is the chosen opening view, an agent SHALL open on Terminal until
Chat can show its conversation. Until the window's first read of the
conversation answers, bounded by a short wait, the window SHALL show Chat's
loading placeholders with its real bar, never Terminal and never loading text
over other content; an agent whose conversation reads in that time SHALL open
on Chat without showing Terminal.

#### Scenario: Honest agent startup presentation acceptance rules

- **WHEN** World presents Chat or prepares conversation input
- **THEN** No session, unsupported harness, missing
  integration and unreadable records SHALL all keep it on Terminal; a reported
  session alone is insufficient. When the same agent's conversation becomes
  readable, the window SHALL switch to Chat unless the user has chosen a view.
  Replacing the terminal or harness SHALL cancel that automatic switch, including
  late replies after the original identity is restored.

  While a window waits on Terminal for Chat, one plain status line under its
  bar SHALL say so; it SHALL offer no buttons, since choosing Terminal in the
  bar keeps the window there. Unavailable Chat explanations SHALL appear only
  when the user chooses Chat.
  Chat before a conversation exists SHALL show an empty conversation, plain
  starting/waiting guidance and Open Terminal. A named record that is missing or
  unreadable SHALL keep its error. Startup presentation SHALL NOT allow sending
  messages or answering prompts without their existing authority checks.

#### Scenario: An agent's conversation reads at once

- **WHEN** an agent whose conversation is readable is opened on Chat
- **THEN** the window shows Chat's placeholders, then the conversation, and
  never shows Terminal or a waiting line

#### Scenario: An agent is waiting at a startup question

- **WHEN** the agent has not reported a conversation
- **THEN** its window opens on Terminal once the read answers; manually opened
  Chat explains startup without suggesting an integration install

#### Scenario: Chat becomes available

- **WHEN** the same agent's conversation becomes readable and no view was chosen by hand
- **THEN** the existing window switches to Chat

#### Scenario: A reported session has an unreadable record

- **WHEN** the agent is opened and Chat cannot read its reported record
- **THEN** the window shows Terminal; choosing Chat manually shows the
  original record error and Open Terminal

#### Scenario: A view was chosen or the agent was replaced

- **WHEN** a session is later reported
- **THEN** the old automatic switch does not change the chosen view

### Requirement: Conversation navigation and inspection inside Chat

Chat SHALL offer the same conversation minimap component as Ranger at desktop and phone widths. Chat controls SHALL expose timeline entries, full tool arguments/output, session statistics including tokens, session file and records, transcript preview and raw export. There SHALL be one Chat composer and no separate Details conversation view. Existing send authority, bounded history loading and qualified session reads SHALL remain unchanged. Rarely used tools SHALL be one tap away, never removed.

#### Scenario: Navigate a conversation on desktop or phone

- **WHEN** Chat displays multiple entries
- **THEN** the rail is visible, selecting a mark reveals its corresponding message, and a narrow window uses the component’s horizontal rail

#### Scenario: Inspect and export from Chat

- **WHEN** the user opens Chat’s timeline or session controls
- **THEN** full tool output, statistics and export remain available without replacing Chat with another conversation or creating another composer

#### Scenario: Open inspection panels from the Refresh row

- **WHEN** Chat is displayed at desktop or phone width
- **THEN** Chat's bar says the agent's state in words beside its mark, Timeline and one more-tools button remain visible on one row, Session, Open transcript, Export raw session and Refresh are in that button's menu, and either expanded panel has a visible, scrollable area while the single Chat composer remains available

#### Scenario: Messages are loading

- **WHEN** Chat has not yet read the conversation's messages
- **THEN** placeholders stand where the messages will appear and no loading text is drawn over other content

#### Scenario: A read fails

- **WHEN** reading the conversation's messages fails
- **THEN** Chat says so with Try again beside it, keeping the last messages read

#### Scenario: Metadata or export is unavailable

- **WHEN** a qualified session read or raw export fails
- **THEN** Chat shows the error without silently selecting another host or transcript
