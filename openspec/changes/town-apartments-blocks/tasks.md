## 1. Design (this change)

- [x] 1.1 Proposal, design, requirement deltas and screens in `openspec/changes/town-apartments-blocks/`.
- [ ] 1.2 Design approved.

## 2. Service

- [ ] 2.1 Counts by harness (summed over hosts: total, today, yesterday, in the service's local days) from `apartment_residents`, published in `world.snapshot`; move the sign's and hub's counts to them; add them to the cross-view test.
- [ ] 2.2 A query by harness, day and page on `world.apartments.list` returning each day's count and newest residents; verify the bounds (5,000 kept, newest 200 listed) are unchanged.

## 3. Town

- [ ] 3.1 Open the building in place from its sign, the building and the town center ring through the shared *Places that open in place* mechanics; keep Board's hub window, and the ring's window when Town stands no building; remove Apartments from the place-window requirements (the `town-place-windows` and `town-phone-civic-buildings` deltas, or the Town spec if they are archived first).
- [ ] 3.2 The lobby with its concierge search and resident board, and one block per harness with residents (and Other), in the D2 order.
- [ ] 3.3 Flats with residents asleep in close-up art, name-tag buttons, the pinned resident card and today's refusals.
- [ ] 3.4 Older floors growing upward, day plates, the day list and the directory; neighbours dim.
- [ ] 3.5 The resume walk-out and its reduced-motion form.
- [ ] 3.6 Phone block chooser, keyboard order and frame budget.

## 4. Docs

- [ ] 4.1 Apartments notes: code paths, controls and edge cases.
- [ ] 4.2 Help entry for Apartments with pictures.
