# Town cold startup evidence

Five cold loads at each CPU rate, measured 2026-12-04. The final repair is compared with current main `50cbd5484`; the original atlas measurements against earlier main and the stacked base remain below as historical evidence. No timing result is a CI assertion. Every sample, including outliers, is retained.

## Recipe

`bun scripts/town-startup.ts <source-root> <label>` builds that root with the pinned production Vite configuration, serves only static assets and synthetic HTTP/WebSocket replies on an OS-selected loopback port, and uses the pinned Chrome through the shared browser queue. It starts no World or runtime service.

The fixture has 12 rooms, 144 idle agents and five repository lanes. A source read and five per-repository reads can occupy all six HTTP/1.1 connections. The timing recipe gives those reads a simulated 2 s upstream deadline; the ordinary CI case instead holds their replies until an observed Town paint, without a timed release. HTTP caching is disabled and origin storage is cleared before each navigation. The viewport is 1440 × 900, device scale 1, SwiftShader, CPU rates 1 and 4. Each root gets a fresh browser context; five navigations at each rate share it. Assets are uncompressed locally; byte comparisons use decoded bodies so compression does not change the counts.

First frame is the native animation frame after Town's first WebGL draw submission. Interactive is the next native frame after pressing the real Town center sign has mounted its ring. This is a reproducible interaction boundary, not a claim that every background read has settled.

To compare frozen sources without changing branches, export each revision with `git archive` into separate ignored `.agents/startup-main` and `.agents/startup-base` directories in this worktree, and link the installed root/web/server `node_modules` into each. Then run:

```sh
bun scripts/town-startup.ts .agents/startup-main main
bun scripts/town-startup.ts .agents/startup-base base
bun scripts/town-startup.ts . candidate
```

The candidate command also takes the five standard viewport captures through the capture-readiness helper, each in a fresh page. Use `bun scripts/town-startup.ts . candidate capture` to run only that capture stage with existing timing evidence retained. Reports and screenshots stay in `.agents/startup-evidence/`; diagnostic images are not checked in.

## Final pixel-copy implementation

The asset-headroom failure reproduced at 16,831,977 bytes / 317 files. Main had grown while this PR retained a 55,348-byte fixed-image atlas. The repair copies the existing opaque tile pixels into each fixed period's image buffer, uploads it once, and then paints its marks and objects normally. It reuses those canvases for the page and leaves layout-dependent ground on its native path. Every output pixel matches the native painter, and each fixed period requires fewer native draws. No atlas, metadata or generation script ships.

The same production build and unchanged asset checker now pass at 16,776,573 bytes / 316 files, a reduction of 55,404 bytes and one file from the failing candidate. The bundle budget and its checker are unchanged. Versioned report builds can differ by a few bytes.

The final timing run used the recipe above, in order: `bun scripts/town-startup.ts .agents/startup-main-run12 main-run12`, then `bun scripts/town-startup.ts . candidate-run12`. The baseline was exported from `50cbd5484`; the candidate is the pixel-copy repair on `9f095c519`. Reports are under their corresponding `.agents/startup-evidence/` directories. No own build or test ran concurrently with a timing run.

Seconds: median (minimum–maximum), five cold loads per row.

| Source | CPU | First Town frame | Town interactive |
| --- | --- | --- | --- |
| main `50cbd5484` | 1× | 3.000 (2.964–3.305) | 3.112 (3.071–3.943) |
| final pixel-copy candidate | 1× | 0.955 (0.918–1.674) | 1.072 (0.981–2.138) |
| main `50cbd5484` | 4× | 4.720 (4.634–5.212) | 4.811 (4.734–5.322) |
| final pixel-copy candidate | 4× | 2.486 (2.417–3.248) | 2.610 (2.539–3.438) |

Median Town interactive falls 45.7% at 4× and 65.6% at 1× against this main. Pre-frame resources fall 76 → 61, fetch reads 16 → 5, RPCs 29 → 22–24 and decoded HTTP bytes 3,751,296 → 3,504,711. All twenty navigations report no browser errors. Original count limits and the injected-heavy-read negative control remain unchanged.

Raw milliseconds, in load order; none excluded:

| Source | CPU | First frames | Interactive |
| --- | --- | --- | --- |
| main `50cbd5484` | 1× | 3305, 3056, 3000, 2965, 2964 | 3943, 3161, 3112, 3075, 3071 |
| final candidate | 1× | 1674, 966, 918, 955, 932 | 2138, 981, 1038, 1099, 1072 |
| main `50cbd5484` | 4× | 4720, 4634, 5212, 4817, 4706 | 4811, 4734, 5322, 4909, 4803 |
| final candidate | 4× | 2475, 2486, 2417, 2496, 3248 | 2610, 2587, 2539, 2721, 3438 |

## Original atlas results (historical)

The following results describe implementation `3ed655943`, before the pixel-copy repair and later main integrations.

Seconds: median (minimum–maximum), five loads per row.

| Source | CPU | First Town frame | Town interactive |
| --- | --- | --- | --- |
| main `39f9c1364` | 1× | 2.968 (2.914–3.190) | 3.075 (3.027–3.730) |
| main `39f9c1364` | 4× | 4.246 (4.225–4.266) | 4.343 (4.318–4.356) |
| stacked base `7504deef8` | 1× | 2.946 (2.904–3.206) | 3.050 (3.009–3.743) |
| stacked base `7504deef8` | 4× | 4.264 (4.196–4.345) | 4.388 (4.284–4.436) |
| candidate | 1× | 0.917 (0.868–1.752) | 0.939 (0.880–2.184) |
| candidate | 4× | 2.061 (2.052–2.075) | 2.149 (2.138–2.164) |

At 4×, interactive falls 50.5% against main and 51.0% against the stacked base. At normal CPU it falls 69.5% against main. These are local synthetic measurements; hosted CI protects ordering and counts, not those elapsed times.

| Before first draw | Main | Stacked base | Candidate |
| --- | ---: | ---: | ---: |
| HTTP resource requests | 74 | 74 | 60 |
| Fetch reads | 16 | 16 | 5 |
| RPCs | 29 | 29 | 22–23 |
| Decoded HTTP body bytes | 3,626,099 | 3,627,141 | 3,435,761 |
| Early source/Shipyard reads | 7 | 7 | 0 |
| Early full Apartments list reads | 2 | 2 | 0 |

The original atlas candidate added 55,348 bytes of lossless artwork, while demand-loaded navigator/Inspector/greeting code and deferred greeting pictures reduced total startup bytes. That atlas is replaced by the final pixel-copy implementation above.

## What remains and what changed

- Connection starvation still reproduced with the current architecture. Shared automatic source/Shipyard/Apartments acquisition and optional observability now wait for first paint. Other routes, no-host presentation and renderer failure release admission; cancelled consumers cannot read later.
- The wild/sea/quay period was already cached per page on main. It still had to be painted on each cold load. The original candidate expanded a deduplicated tile atlas once. The final implementation above copies cached tile pixels and uploads each fixed period once; layout-dependent ground stays dynamic.
- No initial live xterm attach reproduced on this baseline. The hidden navigator and empty terminal owner list still mounted, and closed dialogs still subscribed; these now mount on demand. The navigator stays mounted after its first reveal to preserve its state. Inspector and greeting code load on first use. Automatic greeting waits for Town paint.
- The default-scale zoom probe forced layout. Its appearance application is extracted without changing storage keys; the probe remains for non-default scales. Town leaves file/diff prefetch to shown operational surfaces. Settings' initial sign-in reads wait for Town paint, while explicit opens refresh immediately. Apartments' synchronous connected callback no longer duplicates its initial read.
- Remaining Desk/Board/answer-delivery reads and the Town Master figure are not redesigned here. The stacked base's view-isolation behavior remains covered by its six desktop/phone browser cases.

## CI contract and visual checks

`web/src/world/TownStartup.browser.test.ts` runs in ordinary World browser CI: at most 65 pre-frame resources, five fetch reads, 30 RPCs and 4,000,000 decoded HTTP body bytes, zero early heavy reads or terminal attach, zero hidden sidebar content/xterm mounts, and successful lazy navigator/Menu/greeting reveals. A separate fresh-page negative control injects an actual early heavy fetch and proves the probe observes it even while its reply is held. No existing budget or bundle checker changes.

The gate's fake-clock cases cover immediate reads outside cold Town, the draw/frame/task boundary, cancelled subscriptions and release. Native pixel comparison and production-entry ordering provide evidence for this browser presentation sequence; no new source authority, protocol, persisted state or command recovery state is introduced. Full verification remains in PR CI.

All five candidate captures passed current revision, dimension and foreground checks and were visually inspected: phone, Mac laptop, half-width Linux, wide Linux and portrait. The ordinary greeting remains present, Town rooms/desks are populated and the land/sea drawing is unchanged. An initial capture named an Apartments sign that is outside some viewports; that capture correctly refused to save. The selector was corrected to visible rooms/building signs. A later same-page batch crossed Town's existing five-second observation tick and correctly discarded a stale frame; each viewport now starts in its own fresh page. Native animation remains live, and every timing sample is retained before the independent capture stage.


## Raw samples

Milliseconds, in load order; no samples excluded.

| Source | CPU | First frames | Interactive |
| --- | --- | --- | --- |
| main | 1× | 3190, 2968, 2943, 2972, 2914 | 3730, 3077, 3059, 3075, 3027 |
| main | 4× | 4246, 4232, 4249, 4266, 4225 | 4343, 4320, 4344, 4356, 4318 |
| base | 1× | 3206, 3037, 2946, 2920, 2904 | 3742, 3138, 3050, 3028, 3009 |
| base | 4× | 4329, 4264, 4196, 4239, 4345 | 4416, 4388, 4284, 4329, 4436 |
| candidate | 1× | 1752, 868, 926, 894, 917 | 2184, 880, 939, 909, 1068 |
| candidate | 4× | 2076, 2065, 2058, 2061, 2052 | 2164, 2152, 2145, 2149, 2138 |
