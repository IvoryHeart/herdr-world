## ADDED Requirements

### Requirement: Pull request bays and filter fields

World SHALL compute, for each of the user's open pull requests, one bay
(Draft, Ready, Your review, Failing, Changes or Waiting, first match in that
order) and its reason beside the existing lane, and SHALL carry the author's
GitHub login on the work item, so every view filters on the same published
facts. Stale, partial or unknown detail SHALL never put a pull request in
Ready. A view's filter choice is presentation and SHALL NOT be stored.

#### Scenario: One bay for every view

- **WHEN** a Sources observation reports #409 with changes requested and
  checks still running
- **THEN** World publishes #409 in Changes with the reason "changes requested",
  and Town and the CLI show the same bay

#### Scenario: A draft with failing checks

- **WHEN** draft #411 has a failed check on its head
- **THEN** World publishes it in Draft, and the card still shows the failed check

#### Scenario: Author read within today's bounds

- **WHEN** a refresh lists the user's open pull requests
- **THEN** each work item carries its author's login from the same requests,
  within today's call, size and time bounds, and a missing login reads as unknown
