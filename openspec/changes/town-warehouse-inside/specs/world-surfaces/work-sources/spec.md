## ADDED Requirements

### Requirement: Pull request bays and filter fields

World SHALL compute, for each of the user's open pull requests, one bay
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

#### Scenario: Author read within today's bounds

- **WHEN** a refresh lists the user's open pull requests
- **THEN** each work item carries its author's login from the same requests,
  within today's call, size and time bounds, and a missing login reads as unknown
