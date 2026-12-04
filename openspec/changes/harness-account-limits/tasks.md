## Implementation and focused evidence

- [x] Read Claude's and Codex's limit windows through their own login on the host, numbers only.
- [x] Fail closed: signed out, needs a sign-in, not set up, refused, bounded body, no redirects.
- [x] Join the reading to the host's limits as a source; newest wins.
- [x] Bound the schedule per host scope and harness inside the existing host throttle.
- [x] Show "Needs a sign-in" in Town fuel, the observatory, Board facts and the CLI.
- [x] Keep account numbers stale after a failed refresh; carry a sign-in answer over older readings from any source.
- [x] Follow Codex's credential store: a keyring or memory-only login is not read and is never called a sign-out.
- [x] Prove with marker strings that no credential, account ID, plan or raw response leaves the read, under Bun and Node.
- [x] Add the testing-only `?usageFixture=signin` switch; update usage guidance and notes.
- [x] Publish `needs_sign_in` on every limit; views and the CLI read the flag, never the reason's text (#1696).

## Acceptance

- [ ] Full PR CI, independent review and owner acceptance; archive after acceptance.
