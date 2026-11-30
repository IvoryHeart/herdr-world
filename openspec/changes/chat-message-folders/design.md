## Context

Native cwd evidence is discarded during transcript projection. History and
conversation.latest consequently carry only text, and the shared source resolver
interprets relative paths from the selected worktree root.

## Decisions

- Attach native cwd to each record's emitted ATIF steps and retain it on History
  and conversation messages. Older pages derive from the same trajectory.
- Codex uses ordered session_meta/turn_context; Claude uses each visible record's
  cwd; Pi/OMP retain native session cwd; Grok uses summary.json info.cwd;
  Antigravity uses its trajectory metadata workspace URI; Muse retains
  workspace_root metadata. Recorded session folders are the fallback when
  individual messages have no folder. Kimi remains unknown because its message
  store has no native working folder. Never infer a folder from prose, tool
  arguments or file layout.
- Carry Grok and Antigravity's native session folders in the transcript descriptor
  and include that evidence in the projection cache signature, so metadata
  corrections refresh messages even when transcript text is unchanged.
- Shared Markdown consumers pass message cwd to the existing Inspector navigation
  provider and host resolver. Relative paths require that evidence within the
  admitted root; absolute paths retain the host Files policy from
  `inspector-host-file-links`. Host, runtime, pane/session and delayed-read guards
  remain unchanged. No new store or World command is needed for derived evidence.
- Existing exhaustive path/qualification tests and actual desktop/phone Inspector
  browser tests cover this deterministic projection and resolution change. No new
  ordering state or authority is introduced that would benefit from another model.

## Risks / Trade-offs

Harnesses that omit native folder evidence cannot safely open relative links.
They show an explicit explanation instead of using the launch/current folder.
A relative link from another checkout requires an explicit worktree selection.
Explicit absolute links preserve the originating host's existing Files read
authority without selecting another host or checkout automatically.
