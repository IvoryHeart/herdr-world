# Usage history

[Usage snapshot](../.github/workflows/usage-snapshot.yml) runs every Monday at
06:23 UTC and through **Actions → Usage snapshot → Run workflow**. It collects
aggregate public counts only, with no visitor identities, IP addresses, cookies,
telemetry from World, or personal data. Traffic metrics require privileged access
even though they describe visits to public repositories.

## Owner setup

1. Create a **private**, initialized repository, for example
   `IvoryHeart/herdr-world-stats` (include an initial README/default branch).
2. In this repository's **Settings → Secrets and variables → Actions → Variables**,
   set `USAGE_STATS_REPOSITORY` to that repository's `owner/name`.
3. Add an Actions secret `USAGE_STATS_TOKEN`: a fine-grained token owned by someone
   with push access to `IvoryHeart/herdr-world` and `IvoryHeart/homebrew-tap`.
   Select **only those two source repositories** and grant read-only
   **Administration: read** and **Actions: read**. This token only reads source
   metrics; grant no write permissions and do not select the private destination.
4. Add a separate Actions secret `USAGE_STATS_WRITE_TOKEN`: a fine-grained token
   selecting **only the private stats repository**, with **Contents: read and write**.
   This token reads existing history and commits the new snapshot there; it needs
   no access to World or the tap. Fine-grained permissions apply to every selected
   repository, so keep these credentials separate. The ordinary `GITHUB_TOKEN`
   cannot read this traffic or write the private destination. Set expiry reminders
   for both tokens. If replacing an earlier combined token, revoke that token.
5. Run the workflow manually and open the private repository to check the commit.
   Either token missing means a successful skip that names the missing secret,
   before any network access. A token with insufficient
   access, a missing destination or a public destination fails without publishing
   an incomplete snapshot. No snapshot is written into this public checkout,
   workflow logs, job summaries or Actions artifacts.

## Reading the files

- `snapshots/YYYY-MM-DD.json`: one observation per UTC date (same-day reruns
  replace it). For both World and the tap it contains the GitHub traffic views,
  daily unique visitors, clones, referrers and popular paths, stars, forks and
  every release asset's cumulative download count. Referrers and paths are
  rolling aggregates, not daily counts. npm includes daily downloads for
  `@ivoryheart/herdr-world` and all six platform packages from the public API.
- `daily.csv`: long-form `date,source,metric,value` rows. Source/metric fields use
  percent encoding (`decodeURIComponent` to read them). Date/source/metric is a
  unique key: recent overlapping days are updated rather than added twice;
  older observations remain. Traffic/npm rows exclude today's partial day.
  Stars, forks and release assets are cumulative observations on snapshot days,
  **not** daily new users/downloads; difference two dates to measure growth.
- `ci-downloads.json`: accounting ledger keyed by run, attempt and asset. Every
  attempt of the release workflow's **Public download smoke (counted)** job has
  three explicitly named download steps: the installer, Linux x64 archive and
  its checksum (one request each, no retry). The snapshot lists this ledger and
  puts `ciEstimate`, `uncertainRequests` and `peopleEstimate` beside raw asset
  totals. The CSV also records daily `ci.public_downloads` and per-asset raw,
  CI-estimate and people-estimate observations.

`peopleEstimate = max(0, raw − counted CI requests)` is an approximation.
Successful download steps confirm a request; failed/interrupted steps might
have reached GitHub and are included as uncertain estimates. Other bots, CI
before this accounting was introduced, deleted workflow runs, and caches cannot
be retrospectively identified. Unique visitors/cloners cannot be subtracted or
summed across days to obtain unique people. npm totals also count package-manager
activity, not distinct users. The scheduler's checkout itself visits World;
release publication still accesses the tap to propose/merge its Formula, rather
than to install/test a build. Those necessary publication operations are not
attributed as human tap traffic.

Install/runtime/upgrade checks build exact source tags locally, preserving their
historical launcher, checksum verification, service assertions and the 0.3.5
negative control. Candidate checks use their own artifacts and locally generated
conflicting Formula definitions. Published-asset retry protection compares
GitHub's upload SHA-256 digests, refusing missing or differing digests without
fetching the assets. Pages checks uploaded-asset metadata, and the Homebrew
proposal action receives the tested archive digest instead of downloading it.
The one counted smoke check verifies real post-publication
bytes. Native source baselines may differ in build bytes from the original
release; they preserve the tagged code and version under test.

GitHub keeps only a short traffic window. Weekly overlapping reads preserve it
from setup onward; a gap longer than that window cannot recover expired days.
No user history is trimmed automatically. Expired/deleted Actions runs likewise
limit CI attribution, so keep this workflow enabled.

API references: [GitHub traffic permissions and retention](https://docs.github.com/en/rest/metrics/traffic),
[npm download counts](https://github.com/npm/registry/blob/main/docs/download-counts.md).
