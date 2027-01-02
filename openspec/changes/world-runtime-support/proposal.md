# Runtime support contract

## Why

World's two providers encode a growing set of Herdr/core exceptions. A third
runtime needs one admission and support contract, including useful observation
without a terminal or control, before implementation starts.

## What Changes

- Define a runtime, eight Watch admission needs and four published support levels
  composed of individual abilities, narrowed for each desk and occupant.
- Specify reported status, exact conversation identity, nested terminal ownership,
  terminal-free desks, host resources and fenced, non-replayed controls.
- Record public-documentation evidence for Herdr, herdr-core, tmux, Rex and
  LangGraph Server; correct the obsolete Rex architecture assessment.
- Audit two-runtime assumptions and name the model and conformance obligations
  for the first implementation. Generalisation ships with the first new runtime.

## Capabilities

### New Capabilities

None; runtime admission belongs to federation and the reader seam to adapters.

### Modified Capabilities

- `runtime-federation`: runtime definition, Watch admission, support publication,
  source status, identity/ownership and qualified control.
- `world-adapters`: a desk-first runtime observation contract, allowing absent
  terminal and host-folder resources, and provider conformance.

## Impact

Issue #2044 delivered the design. Issue #2045 adds the opt-in read-only tmux provider and generalises runtime registration, catalogue and ability consumers. Existing saved profile encodings and Herdr/core status semantics stay compatible; tmux opt-in belongs to the existing connections.json. The coordinated seven-state migration remains an active target. Capability notes name
connections, CLI, Town, Board, Desk, Chat, Needs you and the Herdr app.

Order is Rex, tmux, harness-hosted background sessions, then LangGraph Server;
tmux proceeds first while Rex's licence remains unresolved. No Rex code before
that decision. LangGraph waits for a real server; here it tests the design on
paper. This change stays active with implementation tasks unchecked and must not
be archived as delivered runtime support.
