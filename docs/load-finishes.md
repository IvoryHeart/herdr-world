# Load: six tabs while 30 agents finish

`bun run load:finishes` measures what World's pages see while many agents
finish at once (world-busy-service-recovery task 2.3). It is a preview recipe,
not a CI test: it needs real `herdr` and `herdr-core` binaries, the pinned
Chrome and, for representative Town frames, a GPU. It runs for about five
minutes and its task times depend on how busy the machine is, which hosted
runners do not control. The pure accounting it relies on
(`scripts/load/tab-metrics.ts`) is unit tested.

## What it does

1. Starts an [isolated runtime kit](isolated-runtimes.md) (`--name load-finishes`):
   its own Herdr session, herdr-core server and loopback World with new state.
   It never touches the default Herdr session or herdr-core server.
2. Seeds World's data folder, before World starts, with 5,500 past Apartments
   residents (`scripts/load/seed.ts`, synthetic names).
3. Starts 30 agents in Herdr panes, five desks to a room. Each is a stand-in
   `claude`: a small `sh` script that draws Claude's working and idle screens,
   so Herdr detects its state from the screen as it does for real Claude. Each
   has a synthetic transcript under the kit's scratch home for Chat.
4. Opens six tabs in a private context of the repository's shared, pinned
   Chrome (`CHROME_BIN` or the cached pin; queued with other browser work): Town with an agent's Chat open,
   Town with Apartments open in place, Board, Spaces and two phone-width Town
   tabs (390 × 844). Each tab must have drawn its view (World's draw receipt)
   before the finishes start, so they measure updates, not a page's first build.
5. Marks every agent working, then makes all 30 finish within one minute (one
   about every second).
6. Records per tab: the largest WebSocket reply, the longest main-thread task,
   heartbeat delay, Chat read latency, `world.snapshot` and Desk reads, and
   reconnects. It counts `closing slow websocket`, page disconnects and
   "World is busy" lines in the service log.
7. Stops the kit and Chrome, removing every process and folder it made.

```bash
bun install --frozen-lockfile
bun run build:web
bun run load:finishes                     # table on stdout
bun run load:finishes --json result.json  # also the full result
bun run load:finishes --graphics software # SwiftShader, no GPU
```

The command exits non-zero and lists the tab and value when a limit is broken:
no reply over 1 MB, no main-thread task over 50 ms, no reconnect, no
slow-socket close, heartbeat answered within its grace. `--agents`,
`--residents` and `--spread-ms` change the scenario. `--profile <tab>` saves a
CPU profile of that tab's finish window. `LOAD_RENDERS=<prefix>` also writes
`<prefix>-<tab>.json` per tab: React commits over the finish window, renders
per component and what changed for each (props, state or context).

Use the GPU for verdicts. SwiftShader (`--graphics software`) draws Town's
canvas on the CPU, which adds hundreds of milliseconds per frame that a real
page does not have. The first line of the table names the renderer and the
machine's load average while the agents finished; compare runs only at
similar load.

## Results

Before: `main` at 2ecbd0f97. After: this change. Herdr 0.9.5, herdr-core
0.1.23, AMD GPU, 20 CPUs. Both runs used a private Chrome 158 before the
script moved to the shared pinned Chrome; a five-agent run confirmed the
shared launcher. The machine was shared with other work
throughout (load average about 35–45), which stretches every task time.

Before (30 agents finish in 29.7 s, revisions 208 → 345):

| Tab | Largest reply | Longest task open / finish | Heartbeat | Chat read | `world.snapshot` reads | Desk reads | Reconnects |
| --- | --- | --- | --- | --- | --- | --- | --- |
| town | 132.4 KB | 238 / 208 ms | 95 ms | 478 ms | 113 | 30 | 0 |
| town-in-place | 132.4 KB | 196 / 130 ms | 6 ms | — | 124 | 30 | 0 |
| board | 132.4 KB | 89 / 93 ms | 2 ms | — | 130 | 30 | 0 |
| spaces | 132.4 KB | 112 / 52 ms | 27 ms | — | 130 | 0 | 0 |
| phone-1 | 132.4 KB | 202 / 188 ms | 5 ms | — | 123 | 30 | 0 |
| phone-2 | 132.4 KB | 116 / 198 ms | 11 ms | — | 120 | 32 | 0 |

After (30 agents finish in 29.6 s, revisions 184 → 319, load average 42):

| Tab | Largest reply | Longest task open / finish | Heartbeat | Chat read | `world.snapshot` reads | Desk reads | Reconnects |
| --- | --- | --- | --- | --- | --- | --- | --- |
| town | 132.3 KB | 255 / 246 ms | 29 ms | 264 ms | 109 | 30 | 0 |
| town-in-place | 132.3 KB | 198 / 160 ms | 6 ms | — | 119 | 30 | 0 |
| board | 132.3 KB | 242 / 90 ms | 39 ms | — | 124 | 30 | 0 |
| spaces | 132.3 KB | 128 / 75 ms | 35 ms | — | 123 | 0 | 0 |
| phone-1 | 132.3 KB | 260 / 260 ms | 20 ms | — | 121 | 30 | 0 |
| phone-2 | 132.3 KB | 129 / 446 ms | 30 ms | — | 121 | 32 | 0 |

Both runs: 0 slow-socket closes, 0 page disconnects, 0 "World is busy" lines.
Desk reads are one per control: each of the 30 controls is a different
agent's finish, a second apart. Notices that arrive while a read is in flight
share it.

Third step (30 agents finish in 30.0 s, revisions 201 → 344, load average
38.5). Town keeps its placed town while only statuses change, the Spaces
windows follow only their tabs' names and rooms, and the page shell reads the
all-servers agent list only while a search shows it. Earlier runs started the
finishes before the phone tabs had drawn Town, so those counted Town's first
build; this run waits for every view's draw receipt:

| Tab | Largest reply | Longest task open / finish | Heartbeat | Chat read | `world.snapshot` reads | Desk reads | Reconnects |
| --- | --- | --- | --- | --- | --- | --- | --- |
| town | 132.4 KB | 312 / 144 ms | 21 ms | 192 ms | 116 | 29 | 0 |
| town-in-place | 132.4 KB | 210 / 94 ms | 12 ms | — | 121 | 30 | 0 |
| board | 132.4 KB | 142 / 61 ms | 3 ms | — | 132 | 30 | 0 |
| spaces | 132.4 KB | 240 / 0 ms | 41 ms | — | 130 | 0 | 0 |
| phone-1 | 132.4 KB | 238 / 97 ms | 25 ms | — | 123 | 30 | 0 |
| phone-2 | 132.4 KB | 166 / 125 ms | 3 ms | — | 128 | 30 | 0 |

The 50 ms main-thread limit is not shown to hold on this machine. At load 40
on 20 CPUs a page's thread waits for a CPU: CPU profiles of the long tasks
show much of their length outside any script. Rendering work per World
revision, counted in React commits rather than milliseconds, fell as follows:

| Per revision | Before | After |
| --- | --- | --- |
| Board | 5 commits (560 + 295 + 31 + 269 + 295 components) | 2 (556 + 31) |
| Town, an agent finishing | Town rendered again for its toast (about 553 components) | only the toast list |
| Town, any status change | town placed again; its atmosphere and landscape planned and drawn again | kept as placed |
| Spaces, any status change | the page shell rendered again | unchanged |
| Top bar status | the whole page again when the shown World changed | only when a count changes |
| Town greeting cover check | layout read on every render | only when a window, the card or the screen changes |

The shell follow-up (#1775) replaces those legacy topology subscriptions with
published World navigation selectors (`web/src/appShellTopology.ts`), including
the annotation setup and the mobile workspace attention dot. Status and activity
updates leave the shell idle; status-bearing children subscribe independently,
and an open pane switcher reads current statuses. Mobile controls measure on
placement, geometry and viewport changes and drag start, rather than unrelated
shell commits. The measurements above predate that follow-up: its six-tab
50 ms acceptance still needs runner evidence in the PR before task 2.3 is ticked.

## Remote host with only `sh`

Not measured: the kit has no second host. A remote host needs an SSH target,
and the isolated kit must not use the owner's keys or hosts. By the code path,
an agent finishing on a remote Herdr host needs nothing beyond `sh` there:
World reads its state through Herdr's API on the SSH connection, and its Chat
transcript with `sh` commands (`cat`, `head -c`, `date`; see
`server/src/agent/claude-ssh.test.ts`). The stand-in agent is itself an `sh`
script. Two remote reads do need `python3`: the tab titles of Hermes and
Antigravity agents (`server/src/connections/agent-tab-title.ts`); without it
those tabs keep their runtime titles.
