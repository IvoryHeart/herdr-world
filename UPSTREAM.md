# Upstreams

Herdr World derives its application foundation from
[`powerfooI/roamgate`](https://github.com/powerfooI/roamgate) and connects to the
separately installed [`herdrdev/herdr`](https://github.com/herdrdev/herdr) runtime.

The local HTTPS credential checks are derived from [Roamgate #648](https://github.com/powerfooI/roamgate/pull/648)
(`ea6b24414cf3cc815e2bbca8bb5727838afa6c52`). This selective port keeps the Bun service.

The built-in usage price list (`server/src/usage/prices-builtin.json`) is
derived from [LiteLLM](https://github.com/BerriAI/litellm)'s MIT-licensed
`model_prices_and_context_window.json` (main, downloaded 29 December 2026; Git
blob `c43f7304edcd2e89414100f7f82961f8460623fc`), converted by
`scripts/usage-prices-builtin.ts`. World's optional daily price download reads
the same file.

Current synchronization points:

- Roamgate source: main after v0.8.15,
  `bf3879f930ca37419d28cbdf746c8797c5d1530f` (source commit 9 November 2026;
  synchronized 19 November 2026). The integration merge records that exact
  commit as its second parent, following `2b16e991eeb2e90f55c948e249acaef1497d5254`.
  Both fetches used `--no-tags`; no Roamgate release tags are imported.
- Security dependency updates cherry-picked earlier,
  [DOMPurify 3.4.17](https://github.com/powerfooI/roamgate/commit/2c67731651ade2592c798687636cd0a486547fb4)
  and [undici 8.12.3](https://github.com/powerfooI/roamgate/commit/f428337b9ed6b85687d030a60a03adfab32651d8),
  are now inside the recorded source range.
- Selective ports derived from Roamgate [#591](https://github.com/powerfooI/roamgate/pull/591) (`37f435d920b43b06a69cfb1d2fd63e88271322bf`, fork selection),
  [#595](https://github.com/powerfooI/roamgate/pull/595) (`c440f2769544c69b93bea14c44ed6968a43822cf`, forge host guard only),
  [#602](https://github.com/powerfooI/roamgate/pull/602) (`32a8b1874414d9f433c07314d5649c12421fe578`, repository settings).
- Herdr compatibility: Herdr 0.9.5, terminal protocol 22. Windows SSH hosts
  additionally require a running Herdr 0.9.1+ session and Windows PowerShell.
- tmux: compatible with tmux 3.4 for opt-in read-only observation on Linux,
  actually exercised with a private socket, another attached viewer, control
  observer flags, capture and restart. No tmux source is vendored. That version
  supplies no admitted OSC 7501 state; newer OSC formats are fixture-tested,
  with native versions, macOS and real SSH evidence still unclaimed.
- herdr-core: compatible with 0.1.22 (protocol generation 1), also verified
  against 0.1.21 with the live status suites. The status schema and parser are
  unchanged between those releases: `blocked` still needs input. Smoke fixtures
  keep the reporting harness running and use Claude/Codex's `done` report for a
  completed answer; their `idle` report means ready without a result.

Selective fixes are derived from Roamgate [#597](https://github.com/powerfooI/roamgate/pull/597) (`5bbb013a957289b99f6876d03f9d2321f69df133`, Ranger),
[#621](https://github.com/powerfooI/roamgate/pull/621) (`0844664a3e27c23d593a429eda0d04cd7a03a66e`, Last Step),
[#594](https://github.com/powerfooI/roamgate/pull/594) (`4ae2170f7267796e2d8080895ce910183bdb77d5`, editable rules),
[#606](https://github.com/powerfooI/roamgate/pull/606) (`7d3b4d9eae5a3c6eb5f16858a47c4598dbad2e1f`, image paths),
and the single storage scan in [#620](https://github.com/powerfooI/roamgate/pull/620) (`9456e81cf201e4238b7d1cf34fa299aefe74efe3`) following [#610](https://github.com/powerfooI/roamgate/pull/610) (`8cdffe6b6a11396ce3692fb1034c1f5b04786ac1`). World retains manual reload and draft handling.

The integration adopts Ranger workspace chat, background and scheduled tasks,
monitoring alerts, Git commit history and file-preview tabs, tab pinning and
reordering, pane movement, terminal input/font/upload improvements, instance
settings, login throttling and mandatory login with 8–1024-character passwords.
Ranger and uploads are adapted to captured World connection generations.
The v0.8.1 refresh added structured workspace and agent mentions, quick model
and thinking controls, custom thinking effort, explicit all-workspace consent in
High mode, and Open worktree actions. It also fixes terminal composition and
shortcut identity and adds independently stored session signing keys and
optional `HERDR_WORLD_PIN` login. World uses Bun 1.4.4 with standard and native
type checks; its full-check script remains separate from Bun's native checker.
The v0.8.2 refresh adds Ranger task-management and close previews, reorganized
settings and chat history, a minimap below compact conversations, and service-owned
SSH bridges to Windows Herdr sessions. Remote Windows file and Git tools remain
unavailable; terminal and native Herdr workspace operations retain qualified
connection ownership.

The v0.8.4 refresh adds installation-management CLI commands, worktree pull-request
badges, File Explorer mutations and selection, mobile terminal input shortcuts,
Windows privilege diagnostics, safer workspace paths and atomic file moves,
and Ranger provider/error handling fixes. The bundled Herdr setup target is 0.9.4.
CLI configuration and service inspection use World-owned state only.

The v0.8.5 refresh adds a searchable desktop shortcut cheat sheet, readable
asynchronous workspace/worktree name suggestions and corrected IME positioning
when terminal cursors are hidden. The password minimum is 8 characters; startup
recommends 15+ characters. The handoff demo
is attributed as upstream UI, alongside World screenshots. Documentation and local
checks retain World contracts, navigation, formatting and behavioral verification.

The v0.8.6 refresh adds safe login-token discovery, symlinked user configuration
roots, cross-tab pane dragging and breakout, scrollable overflowing tab strips,
and repository-default or selected branch comparisons. Mobile Message input stays
in flow below each qualified terminal, while World's shared top app bar keeps
Tabs and More reachable across Town, Board and Spaces. Upload completion remains
bound to the original draft or terminal; failed Direct insertion retains the path
without replaying input. World retains its managed-window tab sheet and terminal
screen Back layer; upstream's per-layer history guards and departure handling are
adapted to those layers. Tool gestures capture state synchronously before
native blur. Herdr setup now pins 0.9.5 with the official five-platform checksums;
its protocol remains 22 and endpoint generation remains 1. Herdr's hotfixes belong
to the external runtime, including its Codex integration migration; World does not
install or restart a user's existing runtime during source integration.

The v0.8.8 refresh adopts command-picker list styling, editable mobile shell-agent
launch commands, History Chat terminal input and image uploads, a simpler
conversation minimap, and PR/MR last-known status through refresh failures and
paused rebases. World's managed-window tab sheet and top-right More menu receive
the list chrome while retaining their navigation and positioning. Agent launching
sits beside Message and the Direct-mode hint, with commands
stored in World's per-connection browser namespace. Selecting a command sends it
once with Enter; opening or editing the picker does not execute it.

History keeps World's bounded cursor/window hook and captured connection client.
Its terminal input shares the pane's runtime-qualified draft and submission lock;
retired sends restore the draft, and successful late uploads retain paths in the
original draft. Busy/unknown agents require explicit confirmation. World's primary
Chat keeps its session-fingerprint authority, attachments and receipts.
Codex launches default to `--no-daemon` so each pane's hooks inherit its environment;
the attributed optional Bash/Zsh helper supports typed commands too. World retains
explicit linking, title precedence and read-only daemon inference for compatibility.
Missing-session guidance now offers the integration install command and pane-scoped
launch instructions alongside existing `/title` thread-ID recovery. This does not
install or restart an external runtime.

All eight incoming commits, including release metadata, are classified in the
ledger. The upstream version-only release commit is adapted to World's existing
0.2.7 identity; World asset budgets and U1's DOMPurify/undici updates remain.
There are no incoming workflow/control edits or React dependency changes. The
three outstanding workflow/React decisions are reassessed for this frozen source
in [the follow-up assessment](docs/upstream-follow-ups.md#assessment-for-source-b84ccd53-22-october-2026);
this integration introduces no new deferral or policy exception.

The refresh through `2b16e991` lands in three reviewed parts: SSH transport and
port-forward RPCs (#636), Ranger and transcripts (#645), and the web part with the
ledger merge. The web part adds an All servers Spaces list, Pane Search and tab
chips read from World's aggregate observation; per-repository worktree locations
and owner-only create/remove command templates run by the owning runtime; the
navigator's worktree actions; service-stored keyboard shortcuts; reconnect drafts
kept in memory only; image path sends; Option as Alt; read aloud with on-device
voices by default; PR badges cached per connection and stale until checked; PDF.js
only where a browser has no PDF viewer (web total budget 15.25 MiB); a black
background; and warm streams and composer clipboard routing per runtime. World
does not reload a page by itself for a new frontend; StaleBuildToast stays the
manual offer. Deferred for review: the mobile navigation and History input
changes (#482, #489, #493) for one mobile PR, `@pierre/diffs` 1.6 (#508) for its
asset cost and #546's browser forwarding controls. Divergent: Chat as the mobile
entry point (#491), a per-browser Recently opened history (#518) and separate seen
tracking (#544); #504 stays under World's workflow controls. The ledger classifies
all 69 commits, and the
[assessment](docs/upstream-follow-ups.md#assessment-for-source-2b16e991-1-november-2026)
re-reviews the standing workflow and React divergences.

The refresh through `bf3879f93` adopts pane chat with screen-derived questions and
working status, Claude commands, artifact links and bounded attached-image previews,
optional Vim editing, per-agent terminal submit keys, automatic default-tab titles,
and one-pass namespaced storage enumeration. Ranger-created workspaces join their
own chat and captured turn; fixed tasks run over still-open original workspaces,
with omission/restart notices and fresh-run identity checks. World retains its
schema-v4 task storage and already-delivered markdown URL hardening. Compatible
Biome, oxlint, icon, xterm, Shiki and typebox updates land without downgrading World
dependencies. A version-scoped Pierre theme-registry patch excludes theme presets
World never offers, keeping both existing diff appearances. The owner-authorized
20 November repair adopts Roamgate's `@pierre/diffs` `^1.6.1` range (locked 1.6.1),
with Shiki 4.6.0 and the corresponding Pierre theming 1.0.2 patch. Diffs 1.6's
main-thread `shiki/langs` resolver uses World's curated lazy registry, and its
worker build removes unreachable grammar/theme loaders. The 29 November 2026 main refresh retains main's later theme pruning, lazy
grammar grouping and startup chunk ownership, with the 1.6 worker/registry
adaptations and unchanged current main asset limits. The frozen Roamgate source
and deliberate exclusions remain unchanged. Ranger sends and task creation share
a plain-HTTP-safe request ID helper while preserving retry deduplication.

The owner-approved 29 November 2026 privacy policy leaves Roamgate responsible
for commit messages in its recorded source ancestry. The guard derives that
ancestry from this committed source record and verifies the integration's second
parent; it skips only those messages. World commit messages, all introduced file
content (including Roamgate files), and PR metadata remain scanned. Generated
licence attribution retains main's existing value-scoped policy.
The owner's two confirmed package copyright addresses join its exact reviewed
values; other addresses and all other privacy rules remain covered.

World's top app bar, Town entry, memory-only drafts, bounded History window,
connection-qualified image/RPC access, React diagnostic patch, packaging and release
identity remain. The existing mobile navigation and browser
forwarding deferrals are carried, together with the seen/recency divergences.
The new CodeQL-only action update stays outside World's controls; no `.github` or
`.codex` changes are included. Diffs 1.6.1 pins its optional Highlights backend to
0.2.0; World continues to use Shiki WASM, so Roamgate's separate Highlights 0.3.0
update is not a direct dependency. Every incoming commit and outstanding decision is
accounted for in the ledger and the
[19 November assessment](docs/upstream-follow-ups.md#assessment-for-source-bf3879f93-19-november-2026).

World retains its identity, local/SSH connection ownership, same-origin access,
session-bound push revocation, aggregate visual views, isolated browser storage,
and browser regression coverage. World-specific service, packaging, release,
site and agent tooling remain downstream. The v0.8.4 Bun-free plugin installation
is [adapted and accepted](docs/upstream-follow-ups.md#bun-free-plugin-installation)
in PR #194: released plugin installation uses native World installers and commands,
while preserving cached launcher actions, verified standalone archives, npm/Homebrew
channels, downstream update ownership and explicit Bun source builds.
Upstream workflow/action changes remain a separately reviewed control divergence.
The [disposition ledger](upstream/dispositions.json) accounts for every incoming
commit; [adoption policy](docs/upstream-policy.md) requires human approval of new
or changed exceptions and reconsideration of outstanding work each source sync.
Upstream's legacy service migration
and browser-test removal are excluded; World already checks macOS listener
conflicts before installing a service. World now uses React and React DOM 19.3.1
and their 19.x types, matching Roamgate's version range. A version-scoped Bun patch
corrects the development changed-prop diagnostic walk's width counter, removing
the dense-refresh input stall without disabling diagnostics or changing production
React. See the [measurements and patch maintenance](docs/react-19.md). Dialog
callback freshness and qualified focus guards remain in place.

Future source refreshes should merge from the recorded upstream head, resolve
World-specific conflicts explicitly, and update this record and the changelog.
The opt-in [upstream automation](docs/upstream-automation.md) checks stable
releases hourly, freezes one target per PR, and separates Codex integration from
independent revision-bound review and protected merging.
World does not depend on a separately installed Roamgate process, data directory,
service, or private API. Ranger is configured within World and uses its own
workspace permissions and model credentials.

Use these terms consistently:

- **Derived from** describes copied or synchronized Roamgate application source.
- **Compatible with** describes the external Herdr runtime and protocol.
- **Depends on** is reserved for an independently installed package or runtime.

Each World release records the exact Roamgate synchronization point. Required MIT
attribution is retained in [LICENSE](LICENSE) and
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

The post-v0.8.6 main refresh adds Ranger Steer/Queue messages, bounded collapsible
model reasoning, selection-preserving output focus and clearer Composer mode/shortcut
controls. Waiting questions retain their selected World runtime generation; a
replacement holds the queue instead of retargeting. Compatible typebox, xterm,
Radix and lint updates are adopted. The Roamgate-only CodeQL workflow remains
excluded under World policy and requires review. The later React migration
is recorded above.

The v0.8.7 and following main refresh adds History Chat/Timeline views with a
shared Ranger/History conversation minimap, latest workspace PR/MR status,
Inspector refresh and commit navigation, manual Codex session linking and
remote Codex transcript lookup, composer command-picker styling and mobile toast
banners. World retains callback freshness, qualified resource clients,
its measured terminal focus guard and its screen/panel/navigation/popup Back
ordering. Codex links require preview and confirmation against the captured
runtime and foreground process; the external runtime does not offer an atomic
process-and-link operation. World release versions and asset budgets remain
independent of Roamgate's release bookkeeping. Herdr 0.9.5 remains the latest
compatible setup target checked for this refresh.

SSH and session fixes derived from Roamgate [#605](https://github.com/powerfooI/roamgate/pull/605) (`2ee77f7914437a7a96c75436d82cab402a1cc9ed`, multiplex refusals),
  [#592](https://github.com/powerfooI/roamgate/pull/592) (`c2c754e599c4852d16b3d354e26fd67de752fdfb`, network wake only) and
  [#600](https://github.com/powerfooI/roamgate/pull/600) (`37b7b8cb61e17e4556a63821691c7cadfef3e179`, session stat batching).

## Proposed outgoing contributions

These are proposals World may send upstream. None is posted yet; each stays here
until it is posted, adopted or withdrawn.

- Herdr: [a session-bound agent summary](docs/upstream/herdr-agent-status.md).
  It proposes an `applies_to_session` guard on `pane.report_metadata`, so a clear
  never removes a newer session's value, and a documented `agent_summary` token
  key that every Herdr client can show. Checked against Herdr 0.9.5 on 4 December
  2026: Herdr has per-source titles with agent-kind guards and expiring tokens,
  but nothing bound to the agent session. Until it lands, `herdr-world
  task-summary` binds its `task_summary` token to a `task_summary_session`
  fingerprint and has no `--clear`.
