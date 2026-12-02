## ADDED Requirements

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
