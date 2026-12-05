## 1. Paged Apartments reads

- [x] 1.1 Return only the residents a storage write changed, and apply them to the service's list slot by slot.
- [x] 1.2 Answer `world.apartments.list` with a bounded page (200 residents, 256 KiB) for a search, IDs, terminals or away agents.
- [x] 1.3 Carry the revision on `world_apartments_changed`; views ask again only for the page they show and only when it could have changed; no read on connect.
- [x] 1.4 Page the Apartments window with Newer and Older; read Town's sign, cards and search from pages and counts from `world.snapshot`.
- [x] 1.5 Cover storage deltas, pages, the store's revisions and the paged window with unit and DOM tests, and Town with 5,500 residents in a browser test; add `?apartments-preview=many`.
- [x] 1.6 Document the behaviour in the Apartments notes.
- [x] 1.7 Page the away agents' residents (`{ page: { away: true } }`); Resume agents reads the rest page by page when pressed; floors and day lists carry at most 256 KiB of residents.
- [x] 1.8 Move the revision when a host's label or the profiles change; keep shown residents by the profiles' content, not their copy.

## 2. Synchronize

- [x] 2.1 Synchronize these deltas into the current specs when the change is archived after merge.
