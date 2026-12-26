## Context

A host can have both personal and work configurations. Shared skills can still be a single file.

## Goals / Non-Goals

Keep the registry authoritative for variables, default locations, profiles, parts and marker evidence. Do not start an agent or create a configuration when discovering folders.

## Decisions

Resolve configured paths before defaults, then native profiles and marked siblings. Deduplicate canonical directories. Label on the service and hash the host identity and real path. A selected folder must match a discovered key or path. Share removal intent only for a shared skill. Use the existing bounded host file ports and the host's own environment.

## Risks / Trade-offs

A backup can resemble a live configuration. Reject backup suffixes, external links, foreign owners and weak markers. Expose discovery reasons. Retain bounds on reads and count copied responses once.
