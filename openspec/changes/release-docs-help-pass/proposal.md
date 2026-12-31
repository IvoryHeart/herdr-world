## Why

Issue #1999 asks for a release-wide check that Help, docs and installed agent
guidance match what ships. Per-feature updates do not establish that coverage.

## What Changes

- Add a help and docs review before a release candidate, using merged PRs and
  OpenSpec changes since the last published release.
- Put coverage and gap checklists in the release PR footer template.
- Document the shipped sources, checks and how to close gaps before a candidate.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `distribution-boundaries`: review the release's Help, docs, generated site and
  installed agent guidance before making a candidate.

## Impact

Release runbook, release-please PR footer, distribution notes and focused template
tests. No runtime, storage, publisher authority or release artifact changes.
