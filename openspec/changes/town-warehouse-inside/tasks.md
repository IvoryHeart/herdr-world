## 1. Design (this change)

- [x] 1.1 Proposal, design, requirement deltas and screens in `openspec/changes/town-warehouse-inside/`.
- [x] 1.2 Design approved.

## 2. World facts

- [x] 2.1 Compute the bay, its reason and the unknown mark beside the lane in `shared/worldSources.ts` (D2), moving today's `townWarehouseState` rule there; publish them on the work item; recompute when a detail's freshness expires through the service scheduler; cover each rule, the expiry and the failed-refresh case in unit tests.
- [x] 2.2 Read the author login in `server/src/sources/github.ts` within today's calls and bounds (D7).
- [x] 2.3 Add the bay and author to the cross-view test so the warehouse's yard, sign and loading floor read the same published bay.

## 3. The warehouse inside

- [x] 3.1 Open the warehouse in place, as *Places that open in place* requires, from the building, sign, yard crates and "+N"; keep today's outside art, closed state and Integrations entry; the crates and sign read World's bay (D1).
- [x] 3.2 The loading floor: bays, crates, readable lists, no agents (D3).
- [x] 3.3 The filter board with in-memory state (D4).
- [x] 3.4 The docked `PullRequestCard` with the top pull request on arrival and swap in place; phone bottom sheet (D5).
- [x] 3.5 Up to Merged this week, with today's merged-history bounds (D6).
- [x] 3.6 Close-up art per the style guide; phone, keyboard order and accessible names (D8).
- [x] 3.7 Group by project: a storey per repository with the bays as its swimlanes, crates labelled on shelves, the floor pager; the aisles leave the second level (D3, D6).
- [x] 3.8 Readable headings at the opening zoom on desktop and phone: storey signs, lane heads, crate labels, Up and the day boards (D3).
- [x] 3.9 The lane heads once along the floor's top with the storeys read across under them, a plain wall behind the lanes, and the merged window named in plain words with its count (D3, D6, D8).
- [x] 3.10 Every open pull request in the repositories World follows, read by World's GitHub source (D9), with someone else's bays from GitHub's list (D2); the wall the storey signs' brown on both levels (D3).

## 4. Docs

- [x] 4.1 Town notes: the warehouse inside, its controls, filters and edge cases; code paths.
