# Preview instance isolation design

## Context

See proposal.md. Startup resolves a session and sockets before creating any
runtime. The isolated kit already builds an allowlisted environment; the manual
preview recipe previously inherited the pane's live endpoints.

## Decisions

Refuse contradictory effective inherited sockets instead of silently replacing
them. A stopped preview is easy to diagnose and cannot display or act on the live
session. Compare native socket paths against the existing session resolver, so
XDG configuration, Windows pipe conversion and SSH tunnel paths remain shared.
Name variables, not their private values, in the diagnostic.

An explicit socket flag is deliberate and retains precedence. Validate each
inherited endpoint only when its corresponding flag is absent. Matching or
absent inherited settings and startup without a session retain their behavior.

The shared agent CLI endpoint resolver refuses a missing service settings file
before constructing a default address. An explicit `HERDR_WORLD_URL` still
selects a loopback listener with either an explicit CLI token or the existing
data-folder signing secret. Existing configured listeners retain their behavior.
This also covers Shipyard, which uses the same resolver. Ask reports a confirmed
non-recording; existing unavailable/fallback-alert behavior stays unchanged.

The kit's allowlisted `exec` environment supplies its recorded World port as
`HERDR_WORLD_URL` once startup has observed it. No URL is fabricated before that
observation, and inherited URLs/tokens are never copied. Original runtime
processes start before the World port is known, so commands typed directly there
must set the printed URL or use the wrapper.

## Evidence

Fresh-process startup configuration tests cover both session sources and each
conflicting endpoint, plus both together, matching/absent settings and legacy
selection. A server-entry process test exercises refusal before listener/runtime
creation. The kit's existing environment test adds both sockets and the pane ID.
These are synchronous selection decisions with no new ordering states: direct
process and environment cases provide evidence without a new Quint model.
Temporary-home CLI tests with intercepted HTTP cover the finite settings/URL/token
selection branches and assert zero requests for missing settings, including
`ask` and Shipyard. Explicit URL and configured endpoint cases assert the exact
destination and authorization. No concurrency or recovery state is added.

## Risks and migration

Launchers that intentionally mix a named session with custom socket environment
settings must clear the variables or use deliberate socket flags. The updated
recipes clear pane context and check the connection list before runtime actions.
Saved connection catalogues are not rewritten; use fresh preview data.
