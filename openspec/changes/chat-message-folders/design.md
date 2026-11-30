## Context

Native cwd evidence is discarded during transcript projection. History and
conversation.latest consequently carry only text, and the shared source resolver
interprets relative paths from the selected worktree root.

## Decisions

- Attach native cwd to each record's emitted ATIF steps and retain it on History
  and conversation messages. Older pages derive from the same trajectory.
- Codex uses ordered session_meta/turn_context; Claude uses each visible record's
  cwd; Pi/OMP retain native session cwd; Muse retains workspace_root metadata.
  Kimi, Grok and Antigravity streams without native per-message folder evidence
  remain unknown. Never infer a folder from prose, tool arguments or file layout.
- Shared Markdown consumers pass message cwd to the existing Inspector navigation
  provider. Relative paths require that evidence; absolute paths retain the
  admitted-root restriction. Host, runtime, pane/session and delayed-read guards
  remain unchanged. No new store or World command is needed for derived evidence.
- Existing exhaustive path/qualification tests and actual desktop/phone Inspector
  browser tests cover this deterministic projection and resolution change. No new
  ordering state or authority is introduced that would benefit from another model.

## Risks / Trade-offs

Harnesses that omit native folder evidence cannot safely open relative links.
They show an explicit explanation instead of using the launch/current folder.
A link in another checkout requires an explicit worktree selection. This preserves
existing worktree admission and does not select a host or checkout automatically.
