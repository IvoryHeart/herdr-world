## Context

See proposal.md. The existing generation-owned host worker already keeps
numeric parser state and file metadata; it reads off the view thread and is
shared by local and SSH runtimes. No durable storage is needed.

## Decisions

- Admit the bounded discovered inventory for continuity checks, rather than
  invalidating cache entries merely because another 64 logs were selected.
- Unchanged cached files reuse numeric state without spending parsing slots.
  New and changed files retain newest-first/bound-file priority and share the
  existing 64-per-harness, 384-total work budget. Older Codex identity-only
  admission remains separately capped at 64.
- Reattach validated cached sessions even when parsing work is exhausted;
  deferred changed files keep their last proven numbers under partial coverage.
  Rewrites, removed files and daily verification retire affected session groups.
- Increase cache entries from 448 to 8,192, sufficient for the bounded four
  harness inventories, while retaining 32 MiB and session-group eviction.
- Discovery counts every entry under a log root, old logs and other files
  included. Real Claude and Codex folders keep months of logs and exceed 2,048
  entries, which left the week unlisted and every day without runs unknown.
  The per-harness entry bound is 32,768; the 10-second work deadline and depth
  eight still bound a slow or deep tree.
- One refresh runs further passes while logs stay unread and each pass reads
  more than the observation before it, at most eight, each with every collector
  bound and its own deadline. Passes stay inside the refresh's four-collector
  admission and its cancellation; no timer starts collection. A multi-gigabyte
  week then needs about a minute rather than one parsing allowance per 30-second
  view read. A pass that reads no further stops the refresh; the next read
  retries.
- Keep all response limits. A large result can still be clipped explicitly;
  log discovery, parsing and response coverage are different bounds.

## Risks and evidence

Continually changing or oversized inventories can still prevent completion;
fixed limits and partial/truncated source states remain authoritative. UTC daily
rebuilds and generation replacement restart progress. Deterministic direct
collector regressions exercise all supported token harnesses, admission and cache
recovery. Existing Q38 numeric consumer evidence and full verification stay in
PR CI; no mutation authority or new lease state machine is introduced.
