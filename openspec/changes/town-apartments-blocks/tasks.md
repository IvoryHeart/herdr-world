## 1. Design (this change)

- [x] 1.1 Proposal, design, requirement deltas and screens in `openspec/changes/town-apartments-blocks/`.
- [x] 1.2 Design approved.

## 2. Service

- [x] 2.1 Counts by harness (summed over hosts: total, today, yesterday, in the service's local days) from the agent store's residents (`readApartments`), published in `world.snapshot`; move the sign's and hub's counts to them; add them to the cross-view test.
- [x] 2.2 A query by harness, day and page on `world.apartments.list` returning each day's count and newest residents; verify the bounds (every resident listed, every record kept, newest 200 shown) are unchanged.
- [x] 2.3 The same query returns every resident that names an away agent (`away_agent_id`, `world-agent-identity` tasks 7.5 and 9.2), whatever floors are asked for; add the away line's count to the cross-view test.

## 3. Town

- [x] 3.1 Open the building in place from its sign, the building and the town center ring through the shared *Places that open in place* mechanics; keep Board's hub window, and the ring's window when Town stands no building; remove Apartments from the place-window requirements (the `town-place-windows` and `town-phone-civic-buildings` deltas, or the Town spec if they are archived first).
- [x] 3.2 The lobby with its concierge search and resident board, and one block per harness with residents (and Other), in the D2 order.
- [x] 3.3 Flats with residents asleep in close-up art, name-tag buttons, the pinned resident card and today's refusals.
- [x] 3.4 Older floors growing upward, day plates, the day list and the directory; neighbours dim.
- [x] 3.5 The resume walk-out and its reduced-motion form.
- [x] 3.6 Phone block chooser, keyboard order and frame budget.
- [x] 3.7 The lobby's away line and **Resume agents** on desktop and phone with `world-agent-identity`'s resume and binding rules unchanged; "away" name tags; the away line in the resident card; Board's hub window keeps its away line.

## 4. Docs

- [x] 4.1 Apartments notes: code paths, controls and edge cases.
- [x] 4.2 Help entry for Apartments with pictures.
