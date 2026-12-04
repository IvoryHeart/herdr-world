# World work sources

## Purpose

Define the user-facing work sources contract across World views, preserving qualified runtime ownership and explicit failure behavior.

## Requirements

### Requirement: Built-in sources

Weather is a separate optional, disabled-by-default observation source; its
location, acquisition and API contract is in [World weather](../../world-weather/spec.md).
The work-source requirements below apply to GitHub and Jira.
World SHALL include built-in sources for GitHub and Jira Cloud, each enabled
by default and switchable in World settings.

#### Scenario: Built-in sources acceptance rules

- **WHEN** World reads work sources or presents and acts on their observations
- **THEN** The service SHALL make every
  source request with the service user's credentials, bound each refresh in
  time, size and frequency, and refresh only while a browser asks.
  A source
  without its prerequisites SHALL report that it is not connected with plain
  guidance, and a failed refresh SHALL keep its last items.
  The browser SHALL
  NOT contact a source directly or receive a source credential.
  World SHALL link a work item to an agent pane only through that pane's own
  reported pull request, or through the branch and GitHub remotes of its
  reported, pane or workspace checkout on its own connection.
  Board SHALL offer
  a Work lens of pull requests by lane and tickets by status whose cards name
  their linked agents, and Town SHALL show a linked item's badge on the agent's
  desk.
  For the user's own open pull requests World SHALL compute readiness from what
  GitHub reports, never store it, and show each rule as met, failed or unknown.
  World SHALL merge, close or mark a pull request ready only after the user
  confirms a sheet that states the outcome, SHALL pin a merge to the head the
  user saw, and SHALL NOT bypass branch protection.
  Reviewer attribution SHALL be an explicit sender claim in the review or comment,
  not an identity inferred from a shared GitHub login.
  Unattributed RESULT evidence
  SHALL remain visible with its source link and SHALL NOT confirm readiness.
  Reviewed heads SHALL come only from review commit metadata or an unambiguous
  explicit SHA, never timestamps; conflicting claims SHALL remain unknown.
  Pull request detail SHALL have its own source, head and read-time qualification,
  independent of successful list refreshes.
  Failed, partial, expired or deferred
  detail SHALL NOT establish current readiness or authorize a merge.
  Matching
  cached evidence MAY remain visible as stale with its original observation time.
  The service SHALL retain bounded ten-item detail requests and at most twenty
  details per refresh, isolate retired configuration caches, and revalidate source
  generation, detail expiry and exact-head admission before dispatching a merge.

#### Scenario: List succeeds while expired detail fails
- **WHEN** an unchanged pull request list succeeds but its expired detail read
  fails or returns only a partial response
- **THEN** matching old evidence remains labelled stale, findings and screenshot
  readiness remain unknown, and a list success does not update its read time
- **AND** Refresh Sources can recover current detail within the existing bounds;
  a changed head never inherits the old detail

#### Scenario: Prerequisite missing
- **WHEN** `gh` is not signed in, or Jira has no site, email or token
- **THEN** that source shows not connected with how to connect it, and other
  sources and views keep working

#### Scenario: Agent works on a pull request
- **WHEN** an agent's checkout is on the head branch of one of the user's
  open pull requests and has that branch's own repository (the fork, for a
  fork's pull request) as a GitHub remote
- **THEN** the Work lens names the agent on that pull request's card and the
  agent's Town desk shows its number and check state

#### Scenario: Jira token saved
- **WHEN** the user saves a Jira API token in Settings → Integrations
- **THEN** the service keeps it in private storage and every later response
  reports only that a token is set

#### Scenario: Pane reused after a restart
- **WHEN** a Herdr runtime restarts or a new agent session starts and reuses
  a linked pane ID
- **THEN** Board and Town show no item for that pane until World links it
  again

#### Scenario: A busy merged window
- **WHEN** more than a hundred pull requests the user authored were merged
  in the merged window (seven days unless changed in Settings → Integrations)
- **THEN** the Work lens shows every one, grouped by the day it merged with
  only the newest day open, when at most 400 fit within the shared one-minute
  refresh deadline; due action details for the user's own open pull requests
  are read before merged history

#### Scenario: Merged history exceeds the refresh bounds
- **WHEN** the first merged page reports more than 400 pull requests, history
  continues beyond eight pages of fifty, or the history exhausts the shared
  one-minute refresh deadline
- **THEN** the source reports that history was shortened, keeps its last
  complete list and asks the user to shorten the window in Settings → Integrations
- **AND** a count over 400 stops immediately after the first merged page;
  the message names the oldest valid merge date actually observed, or states
  that no merge date could be confirmed, without claiming continuous coverage
- **AND** partial history never replaces the list, proves absence or grants
  action authority; cached action details retain their head and read-time
  qualification independently of the failed history

#### Scenario: A pull request merges between list requests
- **WHEN** an open-work request reports a pull request as OPEN and a later
  history request reports the same pull request as MERGED
- **THEN** World keeps one merged item with its observed merge time and all
  observed roles, without attaching open-only action details

#### Scenario: Merge confirmed on the head the user saw
- **WHEN** the user confirms Merge on a pull request GitHub would merge as it
  is, and nobody pushed since the card was read
- **THEN** World merges it with a merge commit and keeps the branch; if the
  head moved, World refuses with "Head changed: review again"

#### Scenario: Required review outstanding
- **WHEN** GitHub still requires a review on the user's own pull request
- **THEN** the card offers Open on GitHub and the plain merge command instead
  of Merge, and World runs no merge

#### Scenario: A reviewer confirmed an older head
- **WHEN** a rev agent's latest result confirms its findings on a commit
  before the current head
- **THEN** the findings rule is unknown and says which commit it confirmed
  and how many commits came since

#### Scenario: Jira site or account changed
- **WHEN** the user changes the Jira site or email without entering a token
- **THEN** the service removes the saved token and never sends it to the new
  site

### Requirement: Pull request bays and filter fields

World SHALL compute, for each open pull request it lists, one bay
(Draft, Ready, Your review, Failing, Changes or Waiting, first match in that
order), its reason in words and an unknown mark when the bay rests on stale,
partial or unread detail or a failed refresh, beside the existing lane, and
SHALL carry the author's GitHub login on the work item, so every view uses the
same published facts. A view's filter choice is presentation and SHALL NOT be
stored.

#### Scenario: Ready only on fresh detail

- **WHEN** a pull request's detail is stale, partial or expires without a new read
- **THEN** World SHALL recompute its bay, through the service's clock and
  scheduler, and SHALL NOT publish it in Ready; Ready SHALL require every merge
  rule the pull request card applies to hold on fresh detail

#### Scenario: One bay for every view

- **WHEN** a Sources observation reports #409 with changes requested and
  checks still running
- **THEN** World publishes #409 in Changes with the reason "changes requested",
  and the warehouse's yard crate, sign and loading floor show that bay

#### Scenario: A draft with failing checks

- **WHEN** draft #411 has a failed check on its head
- **THEN** World publishes it in Draft, and the card still shows the failed check

#### Scenario: A failed refresh

- **WHEN** GitHub's last refresh failed after an earlier success
- **THEN** World keeps the last list and publishes every pull request in
  Waiting with "GitHub out of date" and the unknown mark

#### Scenario: Someone else's pull request

- **WHEN** an open pull request in a repository World follows carries none of
  the user's roles and passes its checks with its review still required
- **THEN** World publishes it in Waiting with "waiting for review" and no
  unknown mark, and never in Ready

#### Scenario: Author read within today's bounds

- **WHEN** a refresh lists the user's open pull requests
- **THEN** each work item carries its author's login from the same requests,
  within today's call, size and time bounds, and a missing login reads as unknown

### Requirement: Every open pull request in followed repositories

World's GitHub source SHALL list, besides the pull requests and issues the
user authored, was asked to review or is assigned, every open pull request in
the repositories World follows: those of the user's open pull requests,
review requests and assigned issues, most recently active first, up to six,
each read for its fifty most recently updated open pull requests in one
request within the refresh's existing time, size and frequency bounds, so
every view shows the same set.

#### Scenario: The crew's pull requests beside yours

- **WHEN** the user has open pull requests in acme/world, where others have
  twelve more open
- **THEN** World lists all of them; the ones the user is not part of carry no
  role and no action detail, and a view's role or author filter narrows them

#### Scenario: A repository read fails

- **WHEN** a followed repository's request fails or the refresh runs out of
  time there
- **THEN** the refresh fails as a failed open search does, World keeps the
  last list, and that list does not prove any pull request's absence
