## Why

GitHub's todo source read only the first fifty issues assigned to you and
never said when there were more, so unassigned work in a repository you care
about never appeared and a first page passed for the whole list. Issue #370
authorizes a listed-repository scope, bounded paging and an explicit
incomplete-coverage fact, plus issue links to agents if small.

## What Changes

- A list of up to twenty repositories (`owner/name`, validated, no repeats,
  in the order entered) under GitHub in **Settings → Integrations**, stored in
  `settings.json` beside the merged window.
- One open-issue search for the listed repositories and the existing
  assigned search, each read fifty at a time up to 200 with GitHub's
  `issueCount`; an issue in both is one item.
- The service publishes `issueCoverage` (shown, total and its words) when a
  search read less than it matched; Board's and Town's Work lens and
  Integrations show those words.
- Agents link to a GitHub issue reported with `agent-checkout --pr URL`, or
  named by number in the branch of a checkout whose GitHub remote is the
  issue's repository.

## Capabilities

### Modified Capabilities

- `world-surfaces/work-sources`: GitHub issue scope, paging bound,
  incomplete coverage and issue links.

## Impact

GitHub source query and parsing, the sources service and HTTP settings
route, the shared status shape, work-item links, Settings → Integrations,
the Work lens and the `settings.json` catalog row. No new table or file;
GitHub stays the owner of issue identity and state.
