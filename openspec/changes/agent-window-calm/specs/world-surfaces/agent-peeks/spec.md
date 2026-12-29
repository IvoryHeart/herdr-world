## MODIFIED Requirements

### Requirement: Town peeks show recent chatter and take replies

An agent's peek SHALL show the agent's latest message from the conversation
read model that the Inspector's Chat reads (`agent_conversation.latest` for the
exact qualified pane), rendered as Chat renders it, and SHALL reread it when the
service reports the conversation changed, sharing Chat's watch rather than
polling.

#### Scenario: Town peeks show recent chatter and take replies acceptance rules

- **WHEN** World presents agent peeks or opens their resources
- **THEN** It SHALL NOT show terminal
  screen text as the message; when the conversation is unavailable it SHALL show
  Chat's reason. A waiting agent's question, read from the pane's latest lines,
  SHALL be set apart below the message, with its answers as one-tap buttons. The
  peek is a read-only preview: it SHALL have no reply line and no attachments of
  its own, and its Open chat (Follow up for a finished agent) SHALL open the
  agent's window on Chat. The peek's Open terminal action SHALL open the pane's
  full terminal. Attaching files in the phone composer, Spaces or Chat SHALL show
  one chip per file while it uploads, with byte progress where the
  transport reports it, then done. Files that failed for the same reason SHALL
  be one row that says, in plain words, how many failed and why, with Retry and
  Remove for all of them and each file's own Retry and Remove one tap away; one
  failed file's row SHALL name it. The row SHALL wrap within the composer and
  keep its Retry and Remove in view at phone width, and the composer SHALL NOT
  repeat a reason the row shows. Picking a failed file again SHALL retry it. Send SHALL wait for uploads,
  and a file picked again while it uploads SHALL NOT be uploaded twice. A path
  whose upload finishes after its composer closed SHALL be kept for that pane and
  join the draft of the next composer opened for it; a chip SHALL NOT show done
  for a path that can no longer reach a draft. The peek's Inspector action SHALL open World's Inspector
  on the agent's Files view, from which Changes and History are one tap away,
  using the same path as the shell's Actions menu. Answers and replies SHALL be
  sent only to the exact qualified pane, and the result SHALL be confirmed by a
  short notice; a finished agent SHALL announce itself once.

#### Scenario: Reply from the peek

- **WHEN** the user chooses Open chat in an agent's peek
- **THEN** the agent's window opens on Chat, where the reply is written; the
  peek offers no reply line or attachments of its own

#### Scenario: The peek renders the latest message

- **WHEN** an agent's latest message contains a Markdown table
- **THEN** the peek shows a table, not the message's pipes

#### Scenario: An upload fails

- **WHEN** a file attached in a composer fails to upload
- **THEN** its row says it failed and why in plain words, Retry uploads it
  again, and Send is not blocked by the failed file

#### Scenario: Several uploads fail for one reason

- **WHEN** four images fail because the connection changed
- **THEN** one row says "4 images didn't upload. The connection changed." with
  Retry all and Remove all, and nothing repeats under the composer

#### Scenario: Open the Inspector from a peek

- **WHEN** the user taps Inspector in an agent's peek
- **THEN** World's Inspector opens on that agent's Files view
