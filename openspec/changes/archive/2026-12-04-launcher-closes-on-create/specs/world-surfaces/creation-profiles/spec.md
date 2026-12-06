## MODIFIED Requirements

### Requirement: New agent from a profile or a kind

The shell's Actions menu in the visual views, each actionable Town room
(including on phones), Spaces (beside New tab) and Board's New tab dialog SHALL
offer New agent; like other view actions, it SHALL NOT add buttons to a view's
toolbar.

#### Scenario: New agent from a profile or a kind acceptance rules

- **WHEN** World configures profiles or prepares, dispatches and completes creation
- **THEN** It SHALL name a destination room on a
  ready host and start, in one tap, a profile or an agent kind. The kinds SHALL be
  those the host's Herdr reports as supported (its agent manifests); a Herdr that
  reports none SHALL be offered Claude and Codex, and Herdr SHALL validate the
  choice.

  For a Herdr TUI destination, through the room's own connection and runtime generation, the service SHALL
  create a tab labelled with the profile or kind, start the agent in its root
  pane under a Herdr agent name derived from the label and unused on that host,
  wait within a bound until that same agent in that pane and terminal is
  interactive, then send the first prompt once. When Herdr refuses the start
  because the new shell is not yet at its prompt or the name is taken, nothing
  has started, and the service SHALL retry the start within a bound. Any other
  refusal SHALL fail with Herdr's reason. A lost start reply SHALL be inspected,
  never relaunched. An agent that stops on a question before it is ready, or that
  exits as it starts (the shell is back in the foreground), SHALL be reported at
  once without a prompt; a timeout SHALL be reported as uncertain. Every outcome
  SHALL say what was created and offer to open it. Once World reports the agent
  created (any outcome other than a failure that names its terminal), on Herdr
  and herdr-core alike, the agent SHALL open in a terminal window and New agent
  SHALL close, also when the agent stopped on a question such as a trust,
  update or first-run prompt; its desk then shows it waiting for you, and the
  outcome's reason SHALL remain as a notice. A failed creation, or one that
  names no terminal, SHALL keep New agent open with its reason. A launch from a profile SHALL give the new tab the profile's
  colour, and Town SHALL draw that agent with the profile's look; other agents
  keep the look derived from their identity.

  Herdr-core launch admission and native operations SHALL follow
  [Herdr-core runtime](../../herdr-core-runtime/spec.md).

#### Scenario: Start Claude in a new tab

- **WHEN** the user chooses Claude in New agent for a room whose new shell takes a moment to reach its prompt
- **THEN** Claude starts in the new tab once the shell is ready, rather than leaving a plain shell

#### Scenario: A harness refuses its options

- **WHEN** a harness exits as it starts because it rejects an option
- **THEN** World reports that the agent exited, without waiting for the timeout, and offers to open the tab

#### Scenario: A question before the agent is ready

- **WHEN** the new agent asks whether to trust its folder
- **THEN** World sends nothing, New agent closes and the agent's terminal opens at the question, with the reason as a notice and its desk waiting for you

#### Scenario: A failed creation

- **WHEN** World cannot create the agent, for example because the harness is missing or Herdr refuses the start
- **THEN** New agent stays open with the reason and can be retried
