## Why

A full file path in an agent's message could open the wrong file or nothing
(#1981). A path asked from another view (a terminal, a Ranger answer) was
rewritten against the workspace folder and then read under the agent's own
folder. In Needs you, the Library and the agent peek, where no Files view was
attached, a path such as `/srv/example/project/report.md` became a browser
address on World's own origin.

## What Changes

- One rule for a file path in agent text, in every view that renders it:
  a full path opens exactly the path written, at its line when `:LINE`
  follows, and is never rewritten against the agent's, workspace's or page's
  folder.
- A relative path opens only from the folder published with the text (the
  message's recorded folder, or a Library document's own folder), exactly the
  target its hover names. Agent text no longer falls back to the repository
  root or the starting folder (#1875 keeps those for terminal output only),
  and a Ranger reply, whose source names a workspace but no folder, keeps a
  relative path as plain text. With no such folder it stays plain text.
- A path World can't open (a `~` path, a full path with `..` steps, a relative
  path with no folder, or agent text shown where no Files view can open it)
  stays plain text with a short reason on hover. Every link says on hover
  what it opens.
- Needs you questions and reports and Library documents open their links in
  the file viewer beside that agent, at the line. So does a Markdown file an
  agent shares in Chat; its relative paths, which have no folder, stay text.

## Capabilities

### Modified Capabilities

- `world-surfaces/chat`: Chat source links.
- `world-surfaces/inspector`: agent file references; a relative reference in
  agent text opens only from its own folder, terminal output keeps #1875.

## Impact

- `web/src/components/chat/SharePreview.tsx`, `web/src/sourceFileLinks.ts`, `web/src/sourceFileMarkdown.ts`,
  `web/src/components/markdown.tsx`, `web/src/components/RangerSourceFiles.tsx`,
  `web/src/components/InspectorSourceFiles.tsx`,
  `web/src/world/AgentFileLinks.tsx`, `web/src/world/NeedsYouItem.tsx`,
  `web/src/world/memory/LibraryArtefacts.tsx`,
  `web/src/world/memory/MemoryLibraryHost.tsx`, `web/src/world/artefactOpen.ts`,
  `web/src/world/useInspectorFileIntent.ts`,
  `web/src/world/WorldInspectorConversation.tsx`.
- No new reads, server API or storage: files open through the existing Files
  reads on the agent's own connection and generation.
