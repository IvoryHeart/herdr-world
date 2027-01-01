# Desk Attention notes

[Contract](spec.md). Navigation guidance only; OpenSpec ignores this file. **World facts:** this view only displays World's publication and derives no fact. Read each fact from the browser replica ([world-model notes](../../world-model/notes.md), [`web/src/world/worldObject.ts`](../../../../web/src/world/worldObject.ts)); send every change through [`web/src/world/worldCommands.ts`](../../../../web/src/world/worldCommands.ts) (`world.command`), `world.act`, `world.launch` or `world.create`. A missing fact joins World, not this view. Desk reads: names `shared/worldNames.ts`; status `shared/agentStatus.ts`; avatars `shared/worldAppearance.ts`; Now and Answer `shared/needsYou.ts`; pins `shared/worldPins.ts`; task summaries and host authority `shared/worldFacts.ts`; task runs `shared/worldTaskRuns.ts`.

**Surfaces:**

- Choose Desk or /desk for Now, Agents and Reviewed, with a shared filter.
- Cards open exact agent Inspectors; Answer leads to Needs you and review offers Undo.
- Wide screens dock a reading pane and support J/K/Enter/E; phones open the Inspector full-screen.
- TUI/core use the same qualified receipts and stops; missing native evidence remains explicit.

**Code:**

- `web/src/features/desk/mount.tsx` (lazy memoized view, route/navigation contribution and reveal/bin/greeting options)
- `web/src/world/useReviewedWork.ts`
- `web/src/world/useReviewedWork.test.ts`
- `web/src/world/DeskView.tsx`, `web/src/world/DeskControls.tsx` (the lists and the filter in its header)
- `web/src/world/DeskScreen.tsx` (a card's screen lines; `linkText` shows a Markdown link in an ask, report or row as its text, #1943)
- `web/src/world/DeskOtherHosts.tsx`
- `web/src/world/deskAgentLabels.ts` (an agent's place and runtime line; its name is World's published `name`, `shared/worldNames.ts`)
- `web/src/world/MadeSummary.tsx` (what the agent made, on its card; opens the Library)
- `web/src/world/handoffs.ts`
- `web/src/world/ProjectTasks.tsx` (`DeskTaskRuns`, `TaskRunBadge`: task runs with Run again and Ask agent to fix)
- `web/src/world/deskTaskRuns.ts` (`partitionTaskRuns`: a failed run World published finished is To review, a running one In flight, others fold under In flight)
- `server/src/world/desk-watches.ts`
- `server/src/features/desk/register.ts` (feature request routing and lifecycle; persistent marks are resolved lazily)
- `server/src/features/desk/service.ts` (early construction shared with mark recovery)
- `server/src/features/desk/verbs.ts`
- `server/src/features/desk/rpc.ts` (feature requests and service ports are separate inputs, without a central RPC-context adapter)
- `server/src/storage/terminal-marks.ts`

**Tests:**

- `web/src/features/FeatureHosts.test.ts` (view discovery, navigation order and exact callback forwarding)
- `web/src/world/DeskView.test.ts` (also `linkText`)
- `web/src/world/DeskView.quick.browser.test.ts`
- `server/src/world/desk-watches.test.ts`
- `server/src/rpc/desk.test.ts` (direct feature admission with separate ports)
- `server/src/world/testing/review-stop-fixture.ts`, `server/src/world/persistent-terminal-marks.test.ts` (shared review/reopen consumers)

**Pitfalls:**

- Review marks belong to a stop and session, not a name or receipt polling timestamp.
- A previous report must not enable reviewing a new stop whose report is pending.
- Outside-filter summaries are read-only until explicit Reveal & open admission.
- Superseded reveal/focus work cannot revive on returning to Desk.
- There is no Desk view CLI; task summaries are covered by history.

## Usage reference

- **Desk** organizes the filtered hosts' agents by what
  they need from you rather than where they run:
  - **Needs you** lists blocked agents, oldest first, with the question and choices
    read from the agent's screen; **Answer** opens the Needs you tab at that agent.
  - **To review** lists finished turns with your request, the agent's closing
    report, how long it ran, its tool calls and the files it edited, all read from
    the session transcript. **Mark reviewed** (`E`) acknowledges a turn across
    browsers of the same World service.
  - **In flight** lists working agents with their current request and a live line
    from each terminal. Quiet agents collapse below.
  - **Agents** lists every agent in the host filter, those you recently opened from the
    Desk first, then each workspace by recent activity. **Reviewed** lists the
    latest stop you marked for each idle or done agent, newest first, with
    **Reopen**; marking offers **Undo** for that exact stop across browsers.
    Marks, observed stops and recent opens are saved in bounded World storage,
    bound to their original connection, terminal and known agent session. They
    survive reloads and service restarts, reappearing after fresh verification.
    A terminal confirmed absent or a positive session replacement clears them;
    previous browser-local Desk marks are not imported. Marks agree even when
    browsers read different receipts; later stops or native activity need review.
    Review marks survive expiry of the stop's display time. Native state-change
    progress reveals later completed work even when no browser saw it working.
    Newly detected stops refresh their receipts. An older report cannot enable
    **Mark reviewed** during refresh; unavailable reports can settle without
    blocking review.
  - On wide screens, opening a card snaps that agent's Inspector to the right (on
    Chat, or the terminal when the agent has no Chat or **Agents open** is set to
    Terminal) beside the Desk as a reading pane and folds the lanes
    into one queue. `J`/`K` preview the next agent there, `Enter` opens it using
    **Agents open** and `Esc` closes the pane. Phones open the Inspector full screen.
  - **Filter** (the toolbar's filter button, "Filter Desk") filters every mode by agent name,
    thread title, harness, workspace, tab, folder, request and report. `/`, `Ctrl+F` and
    `Cmd+F` open World's one search instead (Find or act, shell-navigation notes);
    choosing an agent there selects it on the Desk. Agents go by World's one name
    (their given name, else their harness); the thread title their harness writes to
    the terminal shows beside it.
  - `J`/`K` move between cards; `Enter` opens the agent's Inspector using **Agents open** to
    answer, review, or watch. Expand an outside-filter host's summary chip to see
    its agents. **Reveal & open [agent] on [host]** explicitly adds that host to
    Hosts and opens that exact agent's Inspector while preserving existing open
    resources. Host controls remain visible beside a reading pane and wrap below
    the counts on phones. Cached, unavailable or replaced agents explain why they
    cannot open. Leaving Desk or starting another opening cancels a pending
    reveal permanently; supersession keeps current agents available to retry.


## Desktop app publication (#1993)

The active [app-view-publication change](../../../changes/app-view-publication/proposal.md)
adds kind-first desk moves and held reads. `agent move TARGET DESTINATION` and
`pane move TARGET DESTINATION` retain the desk's connection and generation;
`--allow-close-room` confirms a last-desk move, `--expected-room` retains its source.
Use `ls --after REVISION --wait-ms 30000 --json` for one completed response on a
change or an explicit unchanged timeout. `board show --json` reads the saved
layout/folds, notes, strings, drawings, elements and zones. New fields retain
contract version 1; removals or semantic changes increment it. These reads expose
no requests, reports, questions or terminal lines and afford only terminal opening
and desk movement to app consumers.

Code: `server/src/world/world-cli-move.ts`, `server/src/world/revision-wait.ts`,
`server/src/world/world-cli-ls.ts`, `shared/deskColumns.ts`,
`shared/deskPublication.ts`, `shared/elements/index.ts`,
`shared/elements/actions.ts`, `server/src/world/host-read.ts`,
`server/src/service/world-moves.ts`, `server/src/world/snapshot.ts` and
`web/src/world/DeskView.tsx`. Desk displays the published column, reviewed mark,
order and since time; its existing text reads still supply card content.
No new store or data file is introduced.

`web/src/world/deskPublished.ts` joins the published column index to Desk's
leaves without invalidating Town or Board room models. Host reads request
timestamp-only turn metadata through `server/src/world/desk-watch-read.ts` and
`server/src/agent/agent-sessions.ts`; `server/src/agent/turn-receipt.ts` shares
the turn boundaries with full receipts without constructing their private text.
