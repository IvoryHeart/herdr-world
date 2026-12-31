## 1. Release review

- [x] 1.1 Document the pre-candidate comparison, coverage sources and gap closure
  in docs/release.md and capability notes; verify guide links and source paths.
- [x] 1.2 Add the coverage and gap checklist to the actual release PR footer;
  verify scripts/release-pr.test.ts fails without it and passes with it.
- [x] 1.3 Validate the OpenSpec delta and run focused release PR regressions
  and feature-map tests.

## Workflow follow-up

- Independent review and full verification run in PR CI before merge.
- Archive through the reviewed OpenSpec archive process after merge.
