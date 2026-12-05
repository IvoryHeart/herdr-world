## Context

Today the warehouse (`TownWarehouse.tsx`, `townWarehouseModel.ts`) stands on
the harbour shore and shows your open pull requests: those you opened, those
waiting on your review and those assigned to you. They appear as crates in a
7×3 yard, with a "+N" pile beyond 21. A crate opens the compact pull request
card in a popover. The sign and the building open Board's Work lens in the
place window, where pull requests sit in fixed lanes (In review, Fixing,
Green, Ready to merge, Merged), sorted by last update. There is no filter,
search, sort control or repository grouping in either place. The crate states
(ready, failing, waiting, unknown, draft) and their reasons are computed in the
browser by `townWarehouseState`, not by World. The work item model has no
author login, label or assignee names.

This change keeps the outside's art and redesigns the inside. It follows the
style guide section "Town art at every zoom" (close-up art, everyday action
first) and opens in place as the Town requirement *Places that open in place*
(change `agent-university`) requires: that requirement owns the levels,
dimming, way out, keyboard controls and reduced motion, and this design says
only what the warehouse's levels hold.

| Screen | What it shows |
| --- | --- |
| `screens/1-loading.webp` | Loading floor: the six bays' heads once along the top, a storey per repository under them with its labelled crates in each bay's swimlane, the filter board above, the top pull request already open in the docked panel |
| `screens/2-filtered.webp` | Prototype: repository "world" and checks "Passing", "Showing 4 of 13" |
| `screens/3-upstairs.webp` | Upstairs: Merged this week by day |
| `screens/4-merge.webp` | Prototype: the docked card with a merge confirm inside the card |
| `screens/5-phone.webp` | Phone: one storey at a time, its swimlanes stacked; the card becomes a bottom sheet |

Screens 1, 3 and 5 are captures of the built warehouse with the synthetic
testing fixture. Screens 2 and 4 come from the first prototype, whose floor
mixed every repository; their filter board and card are unchanged.

## Goals / Non-Goals

**Goals**
- Read, narrow and act on your pull requests inside the warehouse.
- The detail of the most urgent pull request with no extra press, and any
  other with one press.
- A floor readable without opening anything.

**Non-Goals**
- No new source, poll, readiness rule or merge authority. The warehouse
  displays the Sources observation and uses the existing card's rules.
- No change to Board's Work lens or its Tickets tab in this change.
- No new pull request actions (no approve or request changes).

## Decisions

### D1. The outside's art stays; the inside opens in place

The lot, building art, sign, yard crates, the "+N" pile, the closed state and
every entry point stay as today. What changes is where they lead: the
building, its sign, a yard crate and "+N" open the warehouse in place instead
of the place window, with the loading floor as the first level and Merged
this week as the second. A yard crate opens it with that pull request in the panel.
With GitHub off, signed out or not yet answered, the warehouse stays closed
and its sign and building still open Integrations, as today.

The crates and the sign read World's bay (D2) instead of the browser's own
crate state, so the yard and the floor never disagree. A crate keeps today's
look for its bay: green Ready, red Failing, amber Your review, Changes and
Waiting, loose planks Draft, and grey whenever World's unknown mark is set.
The sign counts ready, failing and waiting always (Your review and Changes
count as waiting, as they do today), adding unknown (the unknown mark) and
draft when there are some, in today's form.

### D2. Bays by what to do, computed by World

Each open pull request sits in exactly one bay. World computes the bay, its
reason in words and an unknown mark next to the existing lane
(`shared/worldSources.ts`) and publishes them on the work item. Today's
browser rule (`townWarehouseState` in `townWarehouseModel.ts`) moves there, so
every view that shows the bay reads one answer. The first rule that matches
wins:

| Bay | When |
| --- | --- |
| Draft | the pull request is a draft |
| Ready | every merge rule the card applies holds on fresh detail (`readyToMerge`; your own pull requests only) |
| Your review | GitHub lists your review as requested (the `review-requested:@me` search) |
| Failing | GitHub reports a failed check on its head |
| Changes | changes were requested, or it conflicts with its base |
| Waiting | everything else: checks running, waiting for review, GitHub still checking for conflicts, assigned to you, someone else's ready for its author to merge, or details stale, partial or not read |

The floor shows the bays in the order Ready, Your review, Failing, Waiting,
Changes, Draft. The unknown mark is set when the bay rests on stale, partial
or unread detail ("details out of date", "changed files not read") or on a
failed refresh, where every pull request sits in Waiting with "GitHub out of
date", as today.

Someone else's pull request in a repository World follows (D9) carries none
of your roles and no detail read: Draft, Your review, Failing and Changes
apply from GitHub's list as above; otherwise it waits ("waiting for CI",
"waiting for review", or "ready, for its author to merge"), without the
unknown mark, since no detail is expected for it.

Ready depends on time: detail is fresh for ten minutes
(`shared/pullRequestFreshness.ts`). World recomputes the bay when a detail's
freshness expires, through the service's clock and scheduler, so a pull
request never stays in Ready on expired detail.

### D3. A storey per repository, the bays as its swimlanes

The loading floor is grouped by project. Behind the faded front wall the
warehouse is cut away down to the yard's foot. Along its top stand the six
bays' **head boards**, once, in the floor's order (D2): each in its bay's
colour with its name and the whole floor's count ("Ready · 3", "1 of 2"
while filtering). Under them each repository with open pull requests has its
own storey, stacked top down in the Shipyard's order (alphabetical, the same
colours), its crates in the swimlane under each head. Reading across a
storey gives one project's pull requests in each bay. A storey has:

- **its sign**: a plank across the storey with the repository's colour, its
  name and its count ("web-app · 6", "2 of 6" while filtering);
- **six swimlanes**, side by side as racks under the heads, its crates on
  their shelves;
- **its crates**: each pull request is one crate with a paper label, "#412
  One search opens the finder" over author · age. The crate's post carries
  the state's strap (green ready, red failing, amber waiting), a grey
  tarpaulin under World's unknown mark, loose planks for a draft. The crate
  is the button; "+N more" under a lane pages it.

The swimlanes line up under their heads, so a bay also reads down the whole
building. The wall behind the racks is one plain colour, not brick: the
storey signs' brown, on both levels, so the boards and labels on it stay
legible and the room reads as one timber colour. A desktop shows up to three storeys at once; their crates per lane
follow the room (two each with three storeys, more with fewer), and
**Floors 1–3 of 5 ›** at the floor's foot pages through the rest. The
storey holding the docked pull request is shown on arrival.

The headings are readable where the warehouse opens: signs, lane heads and
crate labels are text over the art, not painted lettering, light on the dark
signs and dark on the light boards and labels, sized for the zoom the
warehouse settles at (about 4 on a desktop, 1.3 to 1.7 on a phone).

Agents do not stand in the warehouse; agents linked to a pull request are
shown on its card as today, and the card still offers Ask the author to fix
where Chat offers it.

### D4. The filter board, kept as the viewer's presentation

The filter board sits above the building:

| Control | Values |
| --- | --- |
| Repository | All, then each repository with open pull requests |
| Your role | Any, author, reviewer, assignee |
| State | Any, then each bay |
| Checks | Any, passing, failing, running, none |
| Author | Anyone, you, each other author login |
| Search | "#412", title words or repository |
| Sort | Recently updated (default), oldest first, number |

It shows "Showing n of m" and Clear. Lanes show only matching crates; lane
and storey counts read "1 of 2"; a storey with no match folds away, so the
storeys left are the repositories that match.

The filter is per-browser presentation, like the camera, zoom or chosen lens.
It is not a World fact. It selects among facts World already publishes (role,
bay, checks, repository, author, update time) and derives none. It changes no
source and is not needed by any other view, browser or the CLI. It is kept in
memory for the open page only, so no storage key is added.

Rejected: a World-stored filter. Two browsers would overwrite each other's
view, and it would need a new store for a choice that is not a fact.

### D5. Detail already open, swapped in place

On arrival a panel docked beside the building shows the top pull request: the
first one in the first non-empty bay across every storey, after the filter.
Pressing any crate swaps it in place. When the filter changes, the panel keeps its pull
request if that one still matches, and otherwise shows the new top one.
The panel is today's `PullRequestCard`, with
checks, reviewers, readiness, head and its actions:

- **Merge…**: merge commit, pinned to the head the card shows
- **Mark ready…**: drafts
- **Close…**: with an optional comment
- **Open on GitHub**
- **Copy merge command**: replaces Merge while GitHub requires a review or
  changes were requested
- **Ask the author to fix**: where Chat offers it

The write actions appear on your own pull requests, as today; a pull request
waiting on your review shows its detail and Open on GitHub.

Each confirms inside the card and follows today's rules, including "Head
changed: review again" and "Refresh Sources before merge". On a phone the
panel is a bottom sheet over the lower part of the screen.

### D6. Merged this week, the second level

The storeys replace the per-repository aisles the first design kept
upstairs. The button at the floor's foot names the window in plain words
with its count, **Merged this week: 5 ↑** (**Merged today: 2 ↑** for a
one-day window, **Merged in the past 14 days: 9 ↑** otherwise), and opens
the second level under that name: your pull requests merged, by day, newest
day open, from the existing merged history.
It keeps the same window (seven days unless changed in Settings →
Integrations) and the same bounds and "history was shortened" message. The
filter does not apply there. **Loading floor ↓** goes back down; the storeys
stay readable below it.

A merged crate leaves the loading floor (carried off; it just goes with calm or
reduced motion) and appears in Merged this week; a closed one fades. That is
today's rule for the yard.

### D7. Author login joins the work item

The GitHub reader adds each pull request's author login (`author { login }`
in `PR_FIELDS`) to the work item, bounded like the title. It is used for the
Author filter and the list rows. It is read in the same GraphQL calls within
today's limits. The service keeps the Sources observation in memory, so no
store or catalog entry changes.

### D9. Every open pull request in the repositories World follows

The warehouse shows every open pull request in the repositories World
follows, not only those you are part of; the filter board's **Your role**
and **Author** narrow them. GitHub is the source of record and World widens
the Sources observation itself, so every view (the warehouse, Board's Work
lens, the yard, the CLI) gets the same set.

The repositories World follows are those of your open pull requests, review
requests and assigned issues, most recently active first, up to six. After
your own searches and their action details, the GitHub reader makes one
GraphQL request per followed repository for its fifty most recently updated
open pull requests (`repository { pullRequests(states: OPEN, first: 50) }`,
the same fields and size as a merged page), and only then reads merged
history. Rows already found by your searches keep your role; the others
carry none, so they get no action detail and the card offers them only Open
on GitHub. A repository with more than fifty open pull requests shows its
fifty newest; the lanes' "+N more" pages within them.

Cost: at most six more requests a refresh, each about one GraphQL rate-limit
point, at the existing refresh rate (once a minute while a browser asks,
never more often than every five seconds when forced): at most 360 points an
hour against GitHub's 5,000. A failed or timed-out repository read fails the
refresh like an open search, so World keeps the last list. The list proves a
pull request's absence (for agent links) only when every followed repository
was read to its end and none was left out.

### D8. Phone, reduced motion and access

- **Phone:** the inside fills the width. The filter board folds into a
  Filter button that opens a sheet; it sits at the floor's foot under Up and
  the floor pager, since the location path covers the room above the
  building. One storey shows at a time, its non-empty swimlanes stacked as
  one list across the width, each under its own head (six heads across
  would not fit their names), and **Floor 1 of 3 ›** turns to the next.
  Merged this week shows its days in two rows of four, each a date over
  "N merged". The card is a bottom sheet.
- **Reduced motion:** as *Places that open in place* requires; a merged
  crate just goes.
- **Keyboard and screen readers:** Tab moves through the filter board, the
  crates storey by storey and lane by lane, the floor's pager and Up, then the
  card. Every crate and row is a button named, for example,
  "#412 One search opens the finder, acme/world, ready to merge".

### Presses compared with today

| Task | Today | After |
| --- | --- | --- |
| Read the most urgent pull request | sign → Work lens → find the card → Details (3+) | press the warehouse (1) |
| Another pull request's detail | crate (1, yard only) or lens card | one press on its crate |
| One repository's pull requests by bay | not possible | its storey, already open (0), or Floors › |
| Only acme/world's failing ones | not possible | two selects |
| Merged this week | sign → Work lens → Merged lane | Merged this week: N ↑ (1) |

## Storage

No new table, data file or browser storage key. The bay, its reason, the
unknown mark and the author login join the existing work item.

## Security

The write actions, confirms and branch-protection rules are unchanged. The
browser never contacts GitHub and never receives a credential. Ask the author
to fix sends through the existing Chat path only.

## Risks / Trade-offs

- A bay is a summary. The card always shows every readiness rule, so the bay
  never hides why.
- Six lanes need width, and three storeys need height. Titles are cut short
  in a desktop lane (the card has the whole title); a phone shows one storey
  with its lanes stacked; more repositories page by floor, and the filter does
  the narrowing.
- Board's Work lens keeps its lanes in this change.

## Sources

`openspec/specs/world-surfaces/town/spec.md` (Town economy and pull-request
projections), `openspec/specs/world-surfaces/town/notes.md` (warehouse),
`openspec/specs/world-surfaces/work-sources/spec.md`, the style guide section
"Town art at every zoom", the requirement *Places that open in place* in the
change `agent-university`, and the change `town-closeup-agents` for agents
seen up close in Town.
