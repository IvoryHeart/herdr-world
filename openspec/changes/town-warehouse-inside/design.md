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
| `screens/1-loading.webp` | Loading floor: six bays with crates and readable lists, the filter board above, the top pull request already open in the docked panel |
| `screens/2-filtered.webp` | Repository "world" and checks "Passing": non-matching crates dim, lists show matches only, "Showing 4 of 13" |
| `screens/3-upstairs.webp` | Upstairs: an aisle per repository, and Merged this week by day |
| `screens/4-merge.webp` | The docked card with a merge confirm inside the card |
| `screens/5-phone.webp` | Phone: the inside fills the width; the card becomes a bottom sheet |

The screens come from a prototype with synthetic data. Its exteriors are stand-ins;
the real warehouse keeps today's outside art.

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
of the place window, with the loading floor as the first level and the aisles
as the second. A yard crate opens it with that pull request in the panel.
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
| Waiting | everything else: checks running, waiting for review, GitHub still checking for conflicts, assigned to you, or details stale, partial or not read |

The floor shows the bays in the order Ready, Your review, Failing, Waiting,
Changes, Draft. The unknown mark is set when the bay rests on stale, partial
or unread detail ("details out of date", "changed files not read") or on a
failed refresh, where every pull request sits in Waiting with "GitHub out of
date", as today.

Ready depends on time: detail is fresh for ten minutes
(`shared/pullRequestFreshness.ts`). World recomputes the bay when a detail's
freshness expires, through the service's clock and scheduler, so a pull
request never stays in Ready on expired detail.

### D3. Readable lists, no agents

Each bay shows its crates (a short "#n" tag, the repository's colour stripe
and a state mark) and, under the bay, a list: "#412 One search opens the
finder", repository · author · age, up to four rows and "+N more". The list
rows and the crates are the same buttons. Bay names, counts and rows are text
over the art, not painted lettering. Agents do not stand in the warehouse;
agents linked to a pull request are shown on its card as today, and the card
still offers Ask the author to fix where Chat offers it.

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

It shows "Showing n of m" and Clear. Non-matching crates dim and sink to the
back of their bay; lists show matches only; bay counts read "1 of 2".

The filter is per-browser presentation, like the camera, zoom or chosen lens.
It is not a World fact. It selects among facts World already publishes (role,
bay, checks, repository, author, update time) and derives none. It changes no
source and is not needed by any other view, browser or the CLI. It is kept in
memory for the open page only, so no storage key is added.

Rejected: a World-stored filter. Two browsers would overwrite each other's
view, and it would need a new store for a choice that is not a fact.

### D5. Detail already open, swapped in place

On arrival a panel docked beside the building shows the top pull request: the
first one in the first non-empty bay, after the filter. Pressing any crate or
row swaps it in place. When the filter changes, the panel keeps its pull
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

### D6. The aisles, the second level

**Up to the aisles** opens the second level, which holds two floors:

- **Aisles:** one aisle per repository holding its open pull requests, with
  the same filters.
- **Merged this week:** your pull requests merged, by day, newest day open,
  from the existing merged history. It keeps the same window (seven days unless changed in Settings →
  Integrations) and the same bounds and "history was shortened" message.

A merged crate leaves the loading floor (carried off; it just goes with calm or
reduced motion) and appears in Merged this week; a closed one fades. That is
today's rule for the yard.

### D7. Author login joins the work item

The GitHub reader adds each pull request's author login (`author { login }`
in `PR_FIELDS`) to the work item, bounded like the title. It is used for the
Author filter and the list rows. It is read in the same GraphQL calls within
today's limits. The service keeps the Sources observation in memory, so no
store or catalog entry changes.

### D8. Phone, reduced motion and access

- **Phone:** the inside fills the width. The filter board folds into a
  Filter button that opens a sheet. Bays stack as one list, and the card is a
  bottom sheet.
- **Reduced motion:** as *Places that open in place* requires; a merged
  crate just goes.
- **Keyboard and screen readers:** Tab moves through the filter board, the bay
  lists, then the card. Every crate and row is a button named, for example,
  "#412 One search opens the finder, acme/world, ready to merge".

### Presses compared with today

| Task | Today | After |
| --- | --- | --- |
| Read the most urgent pull request | sign → Work lens → find the card → Details (3+) | press the warehouse (1) |
| Another pull request's detail | crate (1, yard only) or lens card | one press on its crate or row |
| Only acme/world's failing ones | not possible | two selects |
| Merged this week | sign → Work lens → Merged lane | Up to the aisles (1) |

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
- Six bays need width. On narrow screens they stack, and the filter does the
  narrowing.
- Board's Work lens keeps its lanes in this change.

## Sources

`openspec/specs/world-surfaces/town/spec.md` (Town economy and pull-request
projections), `openspec/specs/world-surfaces/town/notes.md` (warehouse),
`openspec/specs/world-surfaces/work-sources/spec.md`, the style guide section
"Town art at every zoom", the requirement *Places that open in place* in the
change `agent-university`, and the change `town-closeup-agents` for agents
seen up close in Town.
