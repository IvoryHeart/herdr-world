# Town cold startup evidence

Five cold loads at each CPU rate, measured 2026-12-04 against the main and stacked-base revisions available when this work began. No timing result is a CI assertion. All samples, including the first-load outliers, are retained below.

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

The candidate command also takes the five standard viewport captures through the capture-readiness helper, each in a fresh page. Use `bun scripts/town-startup.ts . candidate capture` to run only that capture stage with existing timing evidence retained. Reports and screenshots stay in `.agents/startup-evidence/`; the source artwork is checked in, screenshots are not.

## Results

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

The fixed landscape adds 55,348 bytes of lossless artwork, while demand-loaded navigator/Inspector/greeting code and deferred greeting pictures reduce total startup bytes. The native image case compares every RGBA byte to the deterministic painters and verifies reuse.

## What remains and what changed

- Connection starvation still reproduced with the current architecture. Shared automatic source/Shipyard/Apartments acquisition and optional observability now wait for first paint. Other routes, no-host presentation and renderer failure release admission; cancelled consumers cannot read later.
- The wild/sea/quay period was already cached per page on main. It still had to be painted on each cold load. The exact painter output is now expanded once from a deduplicated tile atlas and reused; layout-dependent ground stays dynamic.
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
