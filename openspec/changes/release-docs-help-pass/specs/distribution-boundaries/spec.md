## ADDED Requirements

### Requirement: Release help and documentation review

Before a release candidate, maintainers SHALL compare changes since the last
published release, including merged PRs and delivered OpenSpec changes, with
the Help entries, What's new, tutorial, README first-run steps, generated site
and agent skills World installs. The review SHALL cover the herdr-world skill
and the Town master skill once it ships. User-facing wording SHALL be short,
plain and describe what users can do.

#### Scenario: A release PR is prepared

- **WHEN** a release PR is opened or refreshed for a stable release or candidate
- **THEN** its template includes the review checklist and space to record the
  previous release tag, reviewed head and links from user-visible changes to
  their Help or docs coverage
- **AND** the release guide identifies the sources and checks for every surface

#### Scenario: The review finds a gap

- **WHEN** a user-visible change has missing or outdated Help, docs or installed
  agent guidance
- **THEN** the release PR records the gap as a checklist item and links its fix
  in that PR or a docs PR merged before the release PR
- **AND** every gap is closed before making the candidate

#### Scenario: Release contents change after review

- **WHEN** the release PR refreshes or more changes enter the release after review
- **THEN** maintainers review the added changes and update the coverage and gap
  checklist before making the candidate

#### Scenario: Existing guidance already covers a change

- **WHEN** the review finds that existing Help or docs remain accurate
- **THEN** the checklist links that coverage and explains why no edit is needed
- **AND** it does not claim that an unshipped skill or feature is available
