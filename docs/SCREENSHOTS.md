# Product screenshot capture

Use disposable demonstration projects and a real Herdr runtime to refresh
release screenshots. Capture Herdr World's actual UI and work state. Show multiple
workspaces and agents where the view supports them. Keep real
hosts, usernames, paths, sessions, and repository contents out of public assets.

## PR screenshot viewports

Use these CSS-pixel sizes for PR presentation evidence and the Town golden-image
report. They match the existing synthetic Inspector capture helper. DPR is 1 for
repeatable reference images; this does not claim high-DPR or mobile-device coverage.

| Name | Width × height |
| --- | --- |
| Phone | 390 × 844 |
| Mac laptop | 1512 × 982 |
| Half-width Linux window | 1280 × 1440 |
| Wide Linux monitor | 2560 × 1440 |
| Portrait monitor | 1440 × 2560 |

Capture Town/Board/Desk PR assets only through the shared helper, using a fresh
browser profile and a dynamic CDP port from your disposable synthetic fixture:

```bash
bun scripts/capture-world.ts "$CAPTURE_CDP_PORT" .agents/captures example-town town 'canvas[data-office-canvas]'
bun scripts/capture-world.ts "$CAPTURE_CDP_PORT" .agents/captures example-board board '.board-workspace'
bun scripts/capture-world.ts "$CAPTURE_CDP_PORT" .agents/captures example-desk desk '.desk-card'
```

Select the requested view in the fixture before running each command. The entry
uses the shared browser queue and saves five PNGs plus a JSON receipt. Existing
browser fixtures use `captureResumeViewports`; custom consumers use `resizeCapture`
and `captureScene` with an existing CDP command function, then save the returned
bytes. `resizeCapture` invalidates before changing metrics, including same-topology
resizes. Capture explicitly names its desired CSS dimensions; do not read a
pre-resize viewport and use it as the new target.

Readiness is requested on demand: the surface's committed revision (including
resize epochs) and mount owner must survive required font/image loading, the
owner's actual draw with no pending semantic layout/materialization, and a browser
paint opportunity. The document's `data-world-drawn` receipt records view, owner,
revision and dimensions; the helper checks the live controller before and after
capturing. Do not read an old marker alone. Ongoing actor, roof and ambient motion
continues; readiness does not mean every animation has stopped. No fixed sleeps,
status polling or per-frame React updates are used.

For populated fixtures, pass a visible expected-content selector. The helper
rejects missing content and a 64×64 sample of its visible bounds with less than 2% outside its dominant
quantized colour, as a cheap blank-output check. Sampling the expected content
bounds admits populated but sparse component scenes on large viewports. For
portalled Inspector controls, a custom consumer can explicitly set
`content.scope: "document"`; the draw receipt still belongs to the active surface.
Receipts include the sampled rectangle. Omit the selector for legitimately
empty Board/Desk scenes. This heuristic supplements actual draw evidence; it cannot
prove that every visual detail is correct. The 15-second readiness deadline names
the surface, owner, revision and pending stage; changed/retired/hidden surfaces
cannot authorize a screenshot. Removing/replacing an unresolved asset or expiring a
request cancels its owned waiters; a valid current revision can capture while the
obsolete network request remains unresolved. Failures return no bytes for that image. Keep
receipts and inspect all five originals, especially Town floors/buildings/desks.

## Town golden-image report

The advisory [Town golden images workflow](../.github/workflows/town-golden.yml)
compares the production `TownCanvas` (Pixi scene and DOM overlays) with stored
PNGs at five viewports, including weather scenes (19 captures per run), on
renderer-related PRs, pushes to main, a nightly schedule and manual dispatch. The
report remains advisory and separate from required Delivery checks.
The fixture contains only synthetic hosts, four rooms, sixteen desks and mixed
working, blocked, finished and idle agents, and the harbour shows the synthetic
`ready` Shipyard pipeline read in memory. Its usage read is synthetic and
carries only context readings: two agents at 90% and 95% look tired at their
desks (a sweat drop), the expense boards show no data and the observatory
reads "Usage unavailable". Town's time of day
is held at night, so the image never depends on the runner's clock or time zone
and shows the status lighting. It does not start
World or Herdr, contact a runtime, or capture a user's browser. The surrounding World shell, rail,
Inspector, gestures and runtime effects retain their existing tests. The isolated
canvas does not publish Library hosts, so it shows no Library sign; supported-host
signs and unsupported-host absence are covered by the Library tests.

The phone, portrait and linux-half viewports and the seven phone weather scenes
render a narrow Town. Since
[#1351](https://github.com/IvoryHeart/herdr-world/issues/1351) a narrow Town
stands the Library, Observatory, Post Office, Shipyard and Warehouse as buildings
with their full signs, instead of folding them into small signs on the Town
center's wings and a one-line Post Office sign. Their references were redrawn for
that change: in CI run
[45367851102](https://github.com/IvoryHeart/herdr-world/actions/runs/45367851102)
16,085 phone, 53,222 portrait, 46,470 linux-half and 15,885–27,543 pixels per
phone weather scene differed from the folded references. The wide references
(linux-wide, mac-laptop and the laptop weather scenes) are unchanged.

Since [#1690](https://github.com/IvoryHeart/herdr-world/issues/1690) the closed
Observatory lights each agent's window in its harness's one colour from
`shared/harnessLabels.ts` (Claude `#e69f00`, Codex `#56b4e9`) instead of its own
palette. The linux-wide, mac-laptop and seven laptop weather references were
redrawn for that change; only the Observatory's windows differ (2,077–2,126
pixels per laptop image, 6,316 at linux-wide). The narrow references are unchanged.

Since [#1855](https://github.com/IvoryHeart/herdr-world/pull/1855) the City
expenses board above the Town center is as wide as its text
(`web/src/world/town/townExpenses.css`), so its frame is one or two pixels wider
and its "Today" and "7 days" toggles sit a pixel over. Eighteen references were
redrawn for that change ([#1879](https://github.com/IvoryHeart/herdr-world/issues/1879));
only the board differs, within a 231 × 76 pixel box: 2,900 phone, 2,552
mac-laptop, 2,845 linux-wide, 1,262 portrait, 2,550–2,558 per laptop weather
scene and 2,859–2,910 per phone weather scene. linux-half is unchanged.

Since [#1918](https://github.com/IvoryHeart/herdr-world/issues/1918) the
Shipyard pier's version and check labels use the monospace face with lining
figures instead of the pixel face, because "v1.2.0" read as "v1.8.0"
(`web/src/world/town/townShipyardPier.css`, `townHarbour.css`). Nine wide
references were redrawn for that change; only the pier labels differ: 571 pixels
within a 113 × 117 box at mac-laptop and each laptop weather scene, and 484
within 115 × 199 at linux-wide. The local refresh matches CI's current images
pixel for pixel; the narrow references are unchanged.

The fixture fixes its random seed, wall clock, 16 ms frame clock, dark theme,
100% interface scale and DPR 1. Motion stays enabled. Fonts load before layout;
WebGL initializes before mounting, then the production scene runs for 6,000 ms of
test time after its first frame so actors, roofs, camera, textures and shaders
settle before capture. CSS transitions and animations are disabled in this fixture.
All production scene/animation steps run. A fixture-only Pixi render wrapper
rasterizes the first warm-up frame and the final checkpoint; intermediate GPU
paints are batched. Receipts record scene steps and GPU paints, with at most two
GPU paints per capture. This preserves the original full-paint reference pixels
while bounding SwiftShader cost; it does not exercise intermediate GPU frames.
Existing renderer lifecycle and animation browser checks retain that coverage.
Reference fonts are bundled subsets of the Linux fallback faces (Noto Sans and
DejaVu Sans Mono); fixture-only aliases avoid host fontconfig and network fonts.
Font licences and provenance are beside the fixture. Product fonts and styling
are unchanged. This reference deliberately selects those fallback faces rather
than claiming every platform's system-font appearance.

The report requires the checksum-pinned Linux x64 Chrome from
`tools/chrome/test-chrome.json`, forces SwiftShader and sRGB, disables LCD text and
font hinting, and compares decoded RGBA pixels exactly. There is **no tolerance**,
mask or automatic golden refresh. Chrome, fonts and goldens must be reviewed
together when the reference renderer changes.

The DOM overlay (`.town-world`) follows the camera with a fractional translate
and scale. During the settle the camera moves through 6,000 ms of test time in
real task turns, so Chrome's compositor commits land at load-dependent points of
that motion, and Chrome keeps raster-scale history on each composited layer. The
same final transform therefore once rasterized the Add room doorway edges one
channel level apart between page loads (134 linux-half pixels and one portrait
pixel in CI run
[45070932409](https://github.com/IvoryHeart/herdr-world/actions/runs/45070932409),
[#1259](https://github.com/IvoryHeart/herdr-world/issues/1259)). CPU
rasterization and repaint or frame barriers did not remove it.
The fixture now holds the overlay unpainted (`visibility: hidden !important`)
while the scene settles; it still mounts, lays out and runs every production
step. At the checkpoint the fixture removes the hold and waits two real
animation frames, so Chrome creates the overlay's layers once, at the final
transform (`web/src/world/testing/town-golden/overlayHold.ts`). The cold-pan fix
in `townWorldTransform.ts` retains that layer with a 3D translation from the
first paint, preventing missing overlay tiles when a gesture starts. This also
changes Chrome's rasterization of the Shipyard signs at the laptop and wide
viewports and the Post Office sign at phone and linux-half sizes, including the
seven phone weather scenes. All eighteen affected references include that
intentional change; the portrait reference is unchanged. The first refresh
missed the nine Post Office references, producing sign-only mismatches in
[CI run 45912538489](https://github.com/IvoryHeart/herdr-world/actions/runs/45912538489).
Restoring the 2D translation matches those old Post Office references, confirming
the cause; the production 3D translation matches the updated references. Keep
the production transform in the fixture so the report continues to detect
changes to those signs.

Install the pinned browser using the existing [development guidance](development.md#verification),
then run through the browser queue:

```bash
TOWN_GOLDEN=1 bun run test scripts/town-golden.quick.browser.test.ts
TOWN_GOLDEN=1 TOWN_GOLDEN_RUNS=20 TOWN_GOLDEN_OUTPUT=.agents/town-golden-stability \
  bun run test scripts/town-golden.quick.browser.test.ts
```

`CHROME_BIN` must name the pinned browser; on a host that restricts user
namespaces it starts like other local browser tests: through the sandbox
launcher, or with `--no-sandbox` where no OS profile admits it
([development](development.md)). A run uses a fresh Chrome profile;
each viewport gets a new page. The ordinary report captures nineteen images once;
stability mode allows at most twenty runs (380 captures). The five base images total
under 12 million pixels at DPR 1; ordinary CI has a 15-minute job ceiling. Ordinary test
gates skip the opt-in visual test, while the comparison's unit tests stay required.

Outputs default to `.agents/town-golden/`: current images, JSON receipts, Markdown
summary and, on mismatches, expected/current/magenta-diff images. CI retains these
for 14 days and puts the result in its job summary, including failures. Inspect
the images and report rather than rerunning a mismatch to get green.

For an intentional visual change, generate new images locally with
`TOWN_GOLDEN=1 TOWN_GOLDEN_UPDATE=1 bun run test scripts/town-golden.quick.browser.test.ts`,
inspect all five images, then run the twenty comparisons without update mode.
Updates are refused in CI. Commit reviewed PNGs under
`web/src/world/testing/town-golden/images/`; do not commit the generated report
directory. [Initial stability evidence](reviews/town-golden.md) records the
reference and its limits. These test goldens are separate from release screenshots
below, which still require real synthetic runtime work.

### Hosted stability and production visual negative control

For hosted acceptance, open **Actions → Town golden images → Run workflow**,
choose the candidate branch and select **stability**; on a PR, the
`town-golden-stability` label selects the same mode. Every mode stays advisory;
stability has a finite 40-minute ceiling to cover twenty runs plus the negative
control.

Stability mode first compares 380 captures against unchanged stored goldens.
It then temporarily moves the actual production `.town-zoom` control by one CSS
pixel (`right: 16px` → `17px`) in `web/src/world/town/town.css`
and runs the same five-viewport harness in a
child test process. The child must exit nonzero specifically because pixels
differ at every viewport; startup failures do not count. The control restores the
production source byte-for-byte, runs the baseline again, requires exit zero and
five exact matches, and verifies all golden file hashes are unchanged.

To reproduce the negative control locally with the pinned `CHROME_BIN`:

```bash
TOWN_GOLDEN_NEGATIVE_CONTROL=1 \
  bun run test scripts/town-golden-negative.quick.browser.test.ts
```

The production CSS file must be clean before this command. A `finally` block and
signal handlers restore it, including on failure or interruption. The output
defaults to `.agents/town-golden-control/` (override with
`TOWN_GOLDEN_CONTROL_OUTPUT`). It includes `mutation.diff`, each child's exit code,
logs and full capture report, the actual SwiftShader renderer strings, mismatch
PNGs, and a restored-source/reference-hash check in `control.json`.
CI places it inside the same `town-golden` artifact as the complete 380-capture
report. Reports identify the checked-out source commit and GitHub run ID, so
review evidence can be tied to the exact candidate without refreshing goldens.

## Town at full scale

`TOWN_SCALE=1 bun run test scripts/town-scale.quick.browser.test.ts` captures the
production Town canvas with the synthetic full-scale scene at each zoom step
on a laptop and a phone, and measures frame time while panning. It starts no
World or Herdr and compares no pixels. A running World shows the same scene at
`?scene=town-scale`. See [Town at scale](design/town-at-scale.md).

## Capture the shared release set

Use a consistent appearance, interface scale, and terminal font size. Capture
PNG originals without adding fictional UI or agent conversations.

### Town, Board and the sharing images

The Town and Board images and both sharing images are drawn from a synthetic
scene rather than a live runtime, so they can show a busy day reproducibly: two
hosts, four project rooms, agents working, asking, blocked, finished and idle,
their current steps, usage costs, context readings, both subscription gauges and
the warehouse's synthetic crates. The
[scene](../web/src/world/testing/site-shots/scene.ts) holds only synthetic names
and numbers; its [page](../web/src/world/testing/site-shots/SiteShots.browser.tsx)
mounts the production `TownCanvas` and `BoardView` and answers their reads from
the scene. It starts no World or Herdr and contacts no service. Run it through
the browser queue:

```bash
SITE_SCREENSHOTS=1 CHROME_BIN=/path/to/chrome \
  bun run test scripts/site-screenshots.quick.browser.test.ts
```

It rewrites the four files below in `docs/images/`, then draws
`site/herdr-world-og.png` (1200 × 630) and `site/github-social-preview.png`
(1280 × 640) from the [sharing card](../scripts/site-social-card.ts) with the new
Town capture. `SITE_SCREENSHOTS_OUTPUT` and `SITE_SOCIAL_OUTPUT` redirect them
for a trial run. Motion is real and the camera settles before each capture, so
walking agents can differ slightly between runs; inspect every image before
committing.

| View | Shared file under `docs/images/` | Scene |
| --- | --- | --- |
| Desktop Town | `herdr-world-desktop-town.png` | Whole town at 1680 × 1050: receptions, rooms, expenses, fuel board, post office |
| Desktop Town desks | `herdr-world-desktop-town-steps.png` | Two zoom steps in: thought bubbles naming each working agent's step |
| Desktop Board | `herdr-world-desktop-board.png` | One host at 1120 × 700 CSS pixels, drawn at 1.5× |
| Mobile Town | `herdr-world-mobile-town.png` | Town at 390 × 844 with a touch screen |

### Help pictures

Help pictures (`web/public/help/`) are generated from the help declarations
with the same synthetic scene; see
[Help that ships with a feature](../CONTRIBUTING.md#help-that-ships-with-a-feature).
They are never captured or edited by hand.

### Chat, Spaces, Files and Changes

These need a real Herdr runtime and real agents: Chat shows an agent's own
transcript.

1. Use the World release or branch being documented and a compatible Herdr runtime (current captures use 0.9.3 / protocol 22).
   Record their exact versions and source revisions with the untracked capture
   originals. See [development](development.md) for a source build.
2. Create disposable demo repositories with synthetic project names, source,
   Markdown, and images. Use a dedicated Herdr session and a fresh browser
   profile, without personal history or saved credentials. Keep the World
   listener on loopback for desktop capture.
3. Open a workspace and terminal tab in Herdr, then connect World to that local
   runtime. Add only synthetic profile labels. Confirm the Hosts filter and each
   open resource's owning host before photographing any view.
4. Follow the [tutorial's review task](TUTORIAL.md#daily) in a demo
   repository. Run actual supported agents in separate panes, including multiple
   agents in one workspace. Review their diffs, and capture Chat, Terminal,
   Files and Changes from panes in that synthetic workspace.
   Show completed work only when the captured session actually completed it.
   Keep demo repositories at a path without user names (such as `/tmp/demo`),
   because Chat shows the paths an agent's tools used. Agent terminals can show
   private details that the page-text privacy scan cannot see: Claude Code's
   status line (start it with a `--settings` status line of your own) and its
   remote-control session link. Do not photograph an agent's Terminal view. If
   World runs with a separate `HOME`, give it the agents' transcripts there. In
   the 0.2.7 capture, a symlink to one project folder inside a real
   `.claude/projects` folder was not found, while moving that project folder
   into the capture `HOME` worked; symlinking the whole `.claude/projects`
   folder also resolves.
5. For mobile capture, use a reachable private World URL and the
   [remote-access guidance](DEPLOYMENT.md#private-remote-access). Do not photograph
   login tokens, URLs containing credentials, or certificate/private-key content.

Existing captures use 1440 × 900 desktop and 390 × 844 mobile viewports.

| View | Shared file under `docs/images/` | Scene |
| --- | --- | --- |
| Desktop Spaces | `herdr-world-desktop-spaces.png` | Workspace list with agent states, Zen off, and a shell running `bun test` |
| Desktop Chat | `herdr-world-desktop-chat.png` | Town with the agent window docked on Chat: request, tool rows and the agent's report |
| Desktop Files | `herdr-world-desktop-files.png` | Board Inspector previewing a Markdown file with a Mermaid diagram |
| Desktop Changes | `herdr-world-desktop-changes.png` | Board Inspector with the README section the agent added (unified diff) |
| Mobile Chat | `herdr-world-mobile-chat.png` | An agent's Chat with its answer and the composer |
| Mobile Board | `herdr-world-mobile-board.png` | Close-up of a note strung to an agent and its workspace |
| Mobile Spaces | `herdr-world-mobile-spaces.png` | Focused terminal with the Composer/Direct controls |

The Town, Board and sharing images were redrawn for 0.3.0 with the synthetic
scene. The runtime captures above are from 0.2.7, taken from `main` at
`2bd28f2f` after the v0.2.7 release (only documentation commits sit above it, so
the Spaces version badge reads `v0.2.7-11-g54bb8ac8`), with Herdr 0.9.3 /
protocol 22, in the default Zen layout except desktop Spaces. Three real Claude
Code agents ran in the demo workspaces: lantern-notes added a first-run section
to its README (the Chat, Changes and Files captures), orbit-api suggested a unit
test (mobile Chat) and tide-charts waited on a permission prompt. The note on
mobile Board is synthetic. One Chat path the agent ran (`/tmp/…/try`) is elided
because its original contained a session identifier; nothing else in the
captures is edited. The desktop Chat capture still shows the 0.2.7 Town behind
its window, so the website presents Chat with the phone capture instead.
Office, Tree and Graph images, and the earlier History capture, remain
historical assets outside the shared site set; old `/office` addresses open
Town, and `/graph` and `/tree` open Board. The Pages release badge follows
GitHub's latest stable release rather than a hardcoded version.

Inspect every image for private data, clipped controls, stale host indicators,
and misleading agent status before adding it to Git. Preserve raw capture
originals and version notes outside tracked directories. If screenshot names or
coverage change, update the README, site showcase, tutorial references, and
`scripts/build-pages.ts` together. The site builder copies the shared PNGs;
do not maintain separate screenshot copies in `site/assets/`.

## Verify presentation

Run `bun run build:site` and inspect the generated `.pages-dist/` homepage and
tutorial at desktop and phone widths. Check each screenshot link and its alt
text, keyboard navigation, and tutorial reading with JavaScript disabled. Keep
generated output out of commits. Site deployment remains gated on a working
stable installer; see the [release process](release.md).
