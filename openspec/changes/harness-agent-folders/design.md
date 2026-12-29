## Context

Foreground identity belongs to the runtime. A login belongs to a harness configuration.

## Decisions

Use a generation-owned cache. Filter the registry allowlist before any process output leaves a remote host and discard local bytes. Require a unique foreground harness, same user and matching process starts. Fall back to native evidence. Keep one scheduled account batch per host and harness. Within that batch each folder owns its freshness, refusals and tap file. Keep the default tap path compatible.

## Risks / Trade-offs

Refusals and ambiguous process evidence leave a null key. The OS may deny access. Source paths remain private to the host readers. No settings list, persistent discovery or credential transfer is introduced.
