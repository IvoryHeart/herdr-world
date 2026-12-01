## 1. Design (this change)

- [x] 1.1 Proposal, design, requirement deltas and screens in `openspec/changes/town-warehouse-inside/`.
- [ ] 1.2 Design approved.

## 2. World facts

- [ ] 2.1 Compute the bay, its reason and the unknown mark beside the lane in `shared/worldSources.ts` (D2), moving today's `townWarehouseState` rule there; publish them on the work item; recompute when a detail's freshness expires through the service scheduler; cover each rule, the expiry and the failed-refresh case in unit tests.
- [ ] 2.2 Read the author login in `server/src/sources/github.ts` within today's calls and bounds (D7).
- [ ] 2.3 Add the bay and author to the cross-view test so the warehouse's yard, sign and loading floor read the same published bay.

## 3. The warehouse inside

- [ ] 3.1 Open the warehouse in place, as *Places that open in place* requires, from the building, sign, yard crates and "+N"; keep today's outside art, closed state and Integrations entry; the crates and sign read World's bay (D1).
- [ ] 3.2 The loading floor: bays, crates, readable lists, no agents (D3).
- [ ] 3.3 The filter board with in-memory state (D4).
- [ ] 3.4 The docked `PullRequestCard` with the top pull request on arrival and swap in place; phone bottom sheet (D5).
- [ ] 3.5 Up to the aisles: an aisle per repository and Merged this week with today's merged-history bounds (D6).
- [ ] 3.6 Close-up art per the style guide; phone, keyboard order and accessible names (D8).

## 4. Docs

- [ ] 4.1 Town notes: the warehouse inside, its controls, filters and edge cases; code paths.
