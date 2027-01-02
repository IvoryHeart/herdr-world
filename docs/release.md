# Release process

Release-please keeps one release PR current from squash-merged `fix:` and `feat:`
PR titles. Its **simple** strategy owns `version.txt`, the release manifest and
`CHANGELOG.md`; its generic updater changes the annotated version in
`herdr-plugin.toml`. The version uses block markers so system installers can
still read the plain version assignment. Development npm manifests remain at `0.0.0`.
The [configuration](../release-please-config.json) and
[workflow](../.github/workflows/release-pr.yml) run in PR-only mode:
the pinned release-please CLI's `release-pr` command. Automation never creates tags.

## Two owner steps

1. **Merge the release PR.** Complete the [help and docs review](#help-and-docs-review),
   review the version/changelog and merge after **Delivery checks** and independent
   review. Automation opens or refreshes it
   weekly; **Actions → Release PR → Run workflow** can refresh it sooner.
   The optional `release_as` override accepts `0.3.8-rc.1` for the RC rehearsal.
   It is passed to the CLI's `--release-as` flag for that run only; leaving it
   empty bumps the patch by default (`0.3.7` → `0.3.8`), regardless of the
   `feat:`/`fix:` mix. Minor and major bumps require an explicit `release_as`,
   such as `0.4.0`. For subsequent rehearsal releases, use `0.3.8-rc.2`, then
   `0.3.8` for the final release.
   CI (`ci.yml`) is automatically dispatched for the bot PR with the existing
   workflow token; it includes privacy validation and the required **Delivery checks**.
2. **Create `vX.Y.Z` on that merge commit.** Only the owner creates tags, under
   the unchanged tag ruleset. Tag before the next release-please run; this is how
   PR-only release-please finds the previous release. After all channels publish,
   Release automatically changes that merged PR from `autorelease: pending` to
   `autorelease: tagged`, allowing the next release PR without a manual label edit.
   The tag starts
   **Release**, validates main ancestry and the version commit, builds each
   native package once, runs the channel contracts below and seals the bytes.
   It publishes GitHub with `softprops/action-gh-release`, npm with
   `npm publish --provenance` (OIDC), then proposes and merges the Homebrew tap PR.

**Homebrew needs no owner step.** `mislav/bump-homebrew-formula-action` opens the
tap PR (`herdr-world X.Y.Z`, or `herdr-world-rc` for a candidate) with
`create-pullrequest: true` and `HOMEBREW_TAP_TOKEN`, stored in the tag-only
`release` environment used by the `homebrew-pr` job. npm uses OIDC trusted
publishing without that environment. The action updates one URL;
`peter-evans/create-pull-request` completes that same PR with our generated
four-platform Formula and the tap's own macOS install check. An existing proposal
is reused on reruns, and an already merged Formula skips the tap entirely.
Release then waits up to 60 minutes for the tap's **Herdr reuse** check on
`macos-15` and `macos-15-intel` and squash-merges the PR when both pass. It merges
only that run's proposal, only at a head whose Formula and tap check files are
byte-identical to the tested ones, and only at that head commit. Release has
already installed and tested the same Formula on both Mac architectures, so the
tap check is a confirmation, not the first test. Pages deploys independently of tap.

These are the only owner steps. There are no run IDs, receipts, authorization
inputs or copied values.
Write the short notes in `docs/changelog/vX.Y.Z.md` and `docs/releases/vX.Y.Z.md`
as part of the review before merging the release PR.
Release PR puts the changelog file in `CHANGELOG.md` and Release publishes the
release file; without them the generated notes stay, and a stable release PR says so.

For `vX.Y.Z-rc.N`, GitHub marks a prerelease, npm uses `next`, and Homebrew uses
`herdr-world-rc`; stable Latest stays unchanged. Rehearse with `0.3.8-rc.1`.
Recommended after-release check: once Release merges the tap PR, upgrade on a Mac
with the prior service running and confirm the new served version, preserved data
and a healthy restart after keg cleanup.

The pinned v4 action reads `release-as` but omits it from its manifest-mode
[`Manifest.fromManifest` call](https://github.com/googleapis/release-please-action/blob/5c625bfb5d1ff62eadeeb3772007f7f66fdcf071/src/index.ts#L89-L140).
That input is ignored in manifest mode, rather than overridden by `feat:` commits.
The [CLI passes the override through](https://github.com/googleapis/release-please/blob/v17.3.0/src/bin/release-please.ts#L496-L507),
preserving the manifest's simple strategy and extra-file updater. The supported
[`release-as` configuration](https://github.com/googleapis/release-please/blob/v17.3.0/docs/manifest-releaser.md#configfile)
also accepts a package override, but the CLI flag avoids persisting a one-run
version in the repository. The package's `versioning: "always-bump-patch"`
configuration selects patch increments by default; minor and major releases
require an explicit `release_as`.

## Help and docs review

Before making a release candidate, complete the checklist in the release PR.
Use it for stable releases too. Fix gaps in that PR or in a docs PR merged before
it; do not make the candidate with open gaps.

1. Record the last **published** release tag and the head commit being reviewed
   in the PR's **Reviewed range**. Compare those revisions, follow the merged PRs
   and read their OpenSpec changes, including delivered deltas still active under
   `openspec/changes/` and changes already archived or synchronized into specs.
   Do not describe unfinished requirements as shipped features.
2. List each user-visible change under **Changes and gaps**. Link its Help entry
   or docs section. If existing guidance is still accurate, link it and say why
   no edit is needed. Add missing or outdated guidance as unchecked items, then
   link each fix commit or merged docs PR and check it off.
3. Review every surface below against those changes. Keep user text short and
   plain: what someone can do, where to click and what to expect. Remove promises
   about features or commands the release does not ship.

| Surface | Review |
| --- | --- |
| Help and What's new | Read the `*.help.ts` declarations listed in [entries.ts](../web/src/help/entries.ts). Check titles, steps, control locations and `since` versions. What's new in Help and the Town master greeting comes from these entries; check that the release's changes appear for a returning user. |
| Tutorial | Walk the changed learner steps in [docs/TUTORIAL.md](TUTORIAL.md), including menus and shortcuts. |
| First run | Check the [README Quick start](../README.md#quick-start) install, launch and first-connection steps. |
| Release text | Check `docs/changelog/vX.Y.Z.md` and `docs/releases/vX.Y.Z.md` against the same change list; they must agree with Help and What's new. |
| Generated site | Run `bun run build:site` and review the home, `/help/`, `/tutorial/` and `/features/` pages under `.pages-dist/`, including links and pictures. Fix their sources: `site/`, Help declarations, the tutorial or capability notes. `FEATURES.md` and `.pages-dist/` are generated; do not edit or commit them. |
| Installed agent skills | Read the [herdr-world skill text](../server/src/cli/world-skill.ts) and its [managed wrapper/version](../server/src/cli/integration.ts), not a local agent's copy. Compare commands, examples and limits with what ships. Once [#1388](https://github.com/IvoryHeart/herdr-world/issues/1388) ships, review the installed Town master skill too. Until then, record it as not shipped. |

Run `bun run help:check` to validate entries, controls, pictures and generated
Help. When an entry changes, capture only its pictures with
`HELP_PICTURES_IDS="<entry-id>" bun run help:pictures`, then run
`bun run help:docs` and rebuild the site. Do not refresh unrelated pictures.
These checks validate the sources; the change-by-change review establishes
whether a new feature has an explanation.

The checklist comes from [release-please's PR footer](../release-please-config.json).
If a refresh rewrites the body, restore the coverage links and gap resolutions
from the PR edit history, compare the recorded head with the new head and review
the added changes. Update the reviewed head and close every gap before merging
and tagging the candidate.

## What blocks publication

The reusable [candidate workflow](../.github/workflows/release-candidate.yml)
builds each of the six native packages once. Every channel consumes those bytes:

- Fresh standalone installer starts on Linux and macOS, x64 and arm64; native
  Windows archive installation starts; npm installs and launches its packed
  launcher/payload on all six targets; Homebrew installs on all four Unix targets.
- Installer and Homebrew upgrades from the previous published stable release
  begin with World running as a real user service, preserve saved settings/data,
  answer on the new served version and remain healthy. Homebrew removes the old
  keg and restarts the service again to prove its persisted opt path.
- Claude and Codex start on Herdr TUI and herdr-core and World lists each agent.
- The shipped-dependency security audit passes.

Fresh installation, installer upgrade and Homebrew upgrade use separate synthetic
data folders. Each upgrade starts its published baseline before the candidate
touches that folder, then checks the candidate's served version against the same
baseline data. Reusing candidate data for an older baseline would exercise a
schema downgrade instead of an upgrade.

The path-filtered **Published Homebrew install** PR workflow (also available by
manual dispatch) runs the README's explicit two-formula trust/install block on
macOS Intel/Apple Silicon and Linux x64/arm64. It refuses pre-existing trust for
this tap or either formula, checks that no whole-tap trust was granted, and
upgrades a running published 0.3.7 service to the current published stable with
the same data, cleanup and restart checks above. Its artifacts record Homebrew's
version and each completed boundary. Candidate and tap smoke checks include both
stable and RC formulas so their conflict check exercises the user's trust path.

Only then does the standard immutable Actions artifact `verified-release` seal
the tested GitHub assets, npm tarballs and product Formula/tap inputs in this tag
run. The seal job runs only when every contract job succeeded: a cancelled or
skipped job, such as a walk that never got a runner, blocks it. Its `seal.json`
records each contract job's result, and a rerun reuses retained bytes only when
that record is from the same run and all green; otherwise it builds and tests
again. Standard download-artifact checks its digest when publishers retrieve it.
No source or browser suite runs in Release. No candidate is built on main.

## When a step fails

The failed run summary names one stage and what rerunning does.

- **Release PR:** rerun the workflow to refresh the existing PR. If a merged
  release has not been tagged, create that owner tag before its next run.
- **A channel contract:** fix the failing code through a new reviewed release
  PR. Do not move an already published tag. A failed install, upgrade, agent
  start or shipped audit prevents every publication step.
- **Infrastructure:** runner/setup/download failures get one automatic failed-job
  retry. A second failure remains visible; rerun failed jobs after recovery.
- **Interrupted publication:** open **Actions → Release → the tag run → Re-run
  failed jobs**. The retained tested artifact supplies the same bytes. Rerunning
  all jobs also reuses that artifact within the same run; if absent or expired,
  all builds and channel tests run before publication. Existing GitHub assets
  must match and are kept; existing npm integrity must match and is skipped;
  the same open tap PR is completed without another proposal. Label completion
  is retried too, using the PR merged at that exact tag commit. A skipped publisher
  or label job is an incomplete release, never a successful summary.
- **Tap check:** if a tap check fails, is cancelled or does not finish within
  60 minutes, or the tap PR's files differ from the tested ones, Release leaves
  the PR open, fails `homebrew-pr` with a message naming the PR and skips label
  completion. Repair or re-run the tap check, then either merge the PR yourself
  or re-run failed jobs: the rerun reuses the same PR, merges it once its checks
  pass (or skips it when the Formula is already merged) and completes the label.
  GitHub/npm and Pages do not wait for the tap merge.

## Real-runtime release walk

The existing walk runs on Linux/macOS x64/arm64. In release CI it downloads the
exact candidate archive using `--archive`, so it cannot rebuild another binary.
A signed-out real Claude/Codex first screen and input prove launch without model
credentials. Synthetic homes, named runtime sessions and private core state keep
all activity separate from live runtimes. Harness pins and the Codex startup
update opt-out live in `scripts/release-walk/`.

The recorder observes terminal launches only. Nonterminal discovery commands,
including `codex mcp list --json`, run unchanged through their original pipes
and cannot satisfy the agent-launch wait. The complete-argument check still
compares the launched Codex argv exactly, including permissions, sandbox,
effort and the quoted multiline role.

The Linux x64 v0.3.5 negative control keeps that release's connection-scoped
`workspace.create` and `launcher.start` requests so it reaches the original shell
continuation failure. Candidate journeys use `world.create` and `world.launch`.
RPC refusals print the method, error code when supplied, and server message.

To run it independently, use a **disposable OS account or VM** with Bun,
Node/npm, Python/venv, GitHub CLI and a working systemd/launchd user manager:

```sh
bun run test:release-walk --disposable-host --archive PACKAGE.tar.xz --version X.Y.Z
```

A temporary HOME alone cannot isolate native service labels. The walk refuses an
existing World service or configuration. It checks discovery, agent launch/input,
World/CLI listing, saved connections/settings/session upgrade preservation and
native service installation/uninstall. Its synthetic reports bind commit and
archive/binary digests. Redacted listing failure artifacts preserve the last
runtime observation without credentials or transcripts. Optional
`listing_repetitions` on **Release walk** adds independent journeys and stops at
the first failure; it never retries a failed assertion.

## Native platform signal

Every required PR check runs on Linux, including installer/release changes.
Native platform, storage/plugin and running-service upgrade acceptance runs
nightly on main and on release tags. Nightly maintains one advisory issue and
blocks nobody. Main only reports the existing PR proof; it starts no heavy jobs.

## Linux systemd installation gate

`bun run test:install-linux --require-docker` remains an explicit disposable
container acceptance command for Linux startup/reboot and runtime ownership.
See the [development recipe](development.md#linux-installation-acceptance).
Native release channel checks use the exact candidate archives and real user
service managers, not newly built substitutes.

## Pre-merge platform previews

The opt-in `release-preview` label produces six downloadable archives, npm packs
and a Homebrew preview installer after Delivery checks. Download them from the
PR's CI artifacts. Preview version `0.0.0-rc.RUN_NUMBER` is never published to
release channels. Previews retain the normal package/header verification.

## Bumping the verified Herdr

Update World's verified runtime version, target checksums and compatibility
record together. Herdr remains separately installed and retains its installation
owner. Follow [packaging](packaging.md) and [UPSTREAM](../UPSTREAM.md); verify real
runtime journeys with the matching package. Signing/notarization is separate work.

## Refreshing the built-in price list

Before a release, refresh the usage prices World ships, in a reviewed PR:
download LiteLLM's public `model_prices_and_context_window.json` into a new
empty folder, run `bun scripts/usage-prices-builtin.ts <that file>` and record
the file's Git blob and date in [UPSTREAM](../UPSTREAM.md). The script keeps
chat models of the providers World reads usage for and refuses a file without
Claude or GPT prices.
