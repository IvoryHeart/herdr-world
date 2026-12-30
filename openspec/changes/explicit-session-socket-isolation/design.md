# Startup session isolation design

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

## Evidence

Fresh-process startup configuration tests cover both session sources and each
conflicting endpoint, plus both together, matching/absent settings and legacy
selection. A server-entry process test exercises refusal before listener/runtime
creation. The kit's existing environment test adds both sockets and the pane ID.
These are synchronous selection decisions with no new ordering states: direct
process and environment cases provide evidence without a new Quint model.

## Risks and migration

Launchers that intentionally mix a named session with custom socket environment
settings must clear the variables or use deliberate socket flags. The updated
recipes clear pane context and check the connection list before runtime actions.
Saved connection catalogues are not rewritten; use fresh preview data.
