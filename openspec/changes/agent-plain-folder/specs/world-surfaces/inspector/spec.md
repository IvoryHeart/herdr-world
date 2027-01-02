## MODIFIED Requirements

### Requirement: Agent worktree source-control context

An agent Inspector's Files and Changes SHALL share one selected worktree,
independently of its workspace launch directory.

#### Scenario: Agent worktree source-control context acceptance rules

- **WHEN** World opens, updates or uses an Inspector and its resources
- **THEN** World SHALL rank evidenced
  candidates from live Herdr pane foreground_cwd, then that exact occupant's own
  session/transcript/Codex rollout cwd or session-bound checkout report, then its
  branch matched within an explicitly known repository's Git worktree list.
  Roots SHALL be canonicalized on the target runtime, including SSH. Detached HEAD
  SHALL remain a valid root with null branch. A reachable folder outside Git SHALL
  be a valid root with no Git directory and no branch: Files SHALL show it, and it
  SHALL have no Changes or history and SHALL NOT seed Git worktree discovery. A
  removed or unreadable cwd SHALL remain attributed unavailable evidence whose
  reason says the folder is missing or can't be reached, without guessed sibling
  folders or repositories.

  The observation SHALL carry connection, generation, pane/terminal and session,
  revision/time, source/reference/basis and resolved, ambiguous, unavailable or
  stale state. A client SHALL submit a candidate identity plus qualified subject
  and revision; the service SHALL resolve and revalidate it for RPC and HTTP file
  reads, previews, downloads and actions. Old occupants, moved/replaced roots or
  retired generations SHALL NOT fall back to another root or host.

  The existing location line SHALL show the selected tree/branch and source mark.
  Its popover SHALL offer Worktree radio choices and Refresh, with phone tap
  rows at least 44px. Equal-rank ambiguity SHALL require an explicit choice.
  Stale evidence SHALL remain visible but SHALL NOT admit resources. The empty
  Files/Changes state SHALL open the same chooser. Other entries from that scoped
  worktree list MAY be offered as worktree_list viewer choices; they SHALL NOT
  become automatic bindings or claims of agent/branch ownership. Selection SHALL
  apply to Files and Changes together and remain separate from observed claims.

  Existing explicit checkout reports SHALL retain versioned session guards and
  Reported PR attribution; viewing another root SHALL NOT rewrite those reports.
  Observers SHALL refresh from events or explicit demand rather than polling.
  Unchanged source bindings MAY reuse a bounded observation; selected roots and
  inferred branch ambiguity SHALL still be revalidated at operation boundaries.

#### Scenario: Agent changes directory or uses another linked checkout

- **WHEN** an agent launched in the main checkout has stronger live/session
  evidence for a linked worktree, or the user deliberately chooses a listed tree
- **THEN** Files, Changes and HTTP previews use that same qualified selected root,
  and the location popover explains the source without asserting ownership

#### Scenario: Worktree evidence conflicts or expires

- **WHEN** equal-rank candidates conflict, a source/root changes while a request
  is pending, or the occupant/generation is replaced
- **THEN** no stale or guessed default admits access; the chooser retains
  attributable evidence and resource access waits for a current selection

#### Scenario: Agent works in a plain folder

- **WHEN** an agent's live or session cwd is a reachable folder that is not in Git
- **THEN** Files lists that folder and opens its files through its binding, the
  location line names the folder and says it is not in Git, and Changes and
  Commits are absent

#### Scenario: Agent's folder was removed

- **WHEN** the agent's evidenced folder is removed or can't be reached
- **THEN** the window says the folder is unavailable and why, and no other folder
  is offered in its place
