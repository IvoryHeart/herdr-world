## Context

See proposal.md. Baseline synthetic World/core reproduction: nested worktree and ignored reads already succeed; sibling absolute paths are refused in Chat before the host is called. Missing references either hit that refusal or expose ENOENT without Copy.

## Goals / Non-Goals

Reuse one qualified Inspector and existing Files read authority. No new stored state, read grant, root registry, workspace mutation or runtime fallback.

## Decisions

- Preserve checkout-relative confinement and allow explicit absolute references through the existing host Files API. Files already permits absolute filesystem reads/browsing (POSIX `/`, under owner process permissions); a workspace directory is the root for relative reads. Gitignore is a listing presentation rule, not read authority. Symlinks cannot escape the selected root for relative reads; absolute references cannot escape the host filesystem root or redirect to another connection.
- Keep the selected agent target attached to every read, including an absolute reference. Runtime/agent binding retirement still refuses admission and late publication. No automatic worktree selection is needed just to preview a reference.
- Observe actual repo/worktree metadata on the file's host in the read response. A directory label is the fallback for files outside Git. Views display that observation rather than deriving repository identity.
- Ranger file intent is browser presentation state routed through the shared Inspector admission path. Sources qualify connection/generation/workspace; ambiguity offers explicit labelled choices, never a focus-based fallback.
- Carry terminal line intent through detection, desktop menu, phone touch and Inspector handoff. Existing cache/binding admission remains the owner of freshness.

## Risks / Trade-offs

- Filesystem and SSH permissions remain platform-dependent → real temporary Git/filesystem fixture plus existing path and lease tests; no claim of universal filesystem atomicity.
- Repo lookup may fail for non-Git files → bounded same-host Git read falls back to the file directory, without changing file content or read authority.
- Async source selection or host replacement → preserve immutable identity admission; controlled deferred replies and mismatch checks exercise publication boundaries.

## Migration Plan

No migration. Removing the change restores earlier navigation while leaving stored data untouched.
