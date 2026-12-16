## Implementation

- [x] World's project order in `openPullRequestsByRepo`: latest open pull request first, ties by name.
- [x] The sources service publishes it as `pullRequestProjects`; the browser decodes it as sent and the Warehouse reads it.
- [x] Sign, building and pile entry start at the first floor page with the first storey's top pull request docked; a crate keeps its own.
- [x] Warehouse storeys follow it; filtered storeys keep it; Sort orders crates only.
- [x] Recently updated puts the newest pull request first inside a lane.
- [x] Tests: shared order, decoder, model storeys, Warehouse DOM on a desktop and a phone (Draft-newest / Ready-older arrival), cross-view `bays:` reads the published order.
- [x] Town notes.

## Acceptance

- [ ] PR CI, independent review and owner acceptance; archive after acceptance.
