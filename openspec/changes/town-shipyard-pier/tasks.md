## 1. Design (this change)

- [x] 1.1 Proposal, design, requirement deltas and screens in `openspec/changes/town-shipyard-pier/`.
- [ ] 1.2 Design approved.

## 2. Build (after approval)

- [ ] 2.1 Open the harbour in place on the shared *Places that open in place* mechanics (`agent-university`), with dimming that spares the sea and the path `Town › Shipyard › <repository>`; stop opening the Releases tab from Town.
- [ ] 2.2 Full pier boards with the model's sign line and **Walk the pier**, the harbour master's **Read GitHub again**, and **Another repository…** with its existing validation.
- [ ] 2.3 Grow the walked pier upward from its lowest berth row over the sea, by at most the first lane's rows above it, and fold it back on step-out, from the same layout at every zoom.
- [ ] 2.4 Close-up pier art (deck, posts, slipway, quay, lighthouse, signal mast, ships, hull planks, crates) per the style guide, switched in at pier zoom; tags and counts as text labels.
- [ ] 2.5 Station labels and cards in the Shipyard model's words: main's checks, waiting changes, release, Worlds; links open in a new tab.
- [ ] 2.6 Release animation on the open pier, with first-read and repository-change suppression and its reduced-motion form.
- [ ] 2.7 Crates count the Warehouse's open pull requests in that repository from `townWarehouseModel.ts` and open what the Warehouse building opens.
- [ ] 2.8 States: stale lane, GitHub off or signed out, World unreachable, no release yet, incomplete waiting evidence.
- [ ] 2.9 Phone layout, tab order and accessible names; frame budget and web asset budget.
- [ ] 2.10 Tests: DOM tests for stations and cards, the lighthouse browser test at pier zoom, reduced motion.

## 3. Docs

- [ ] 3.1 `world-shipyard` and `town` notes: code paths, controls and edge cases.
- [ ] 3.2 Help entry for the Shipyard with pictures.
