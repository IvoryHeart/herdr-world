## Why

An agent that makes a screenshot, report or export can only print its path, and
a path is text the owner often cannot open, least of all on a phone. A
harness's own send-file tool (Claude Code's SendUserFile) reaches only that
harness's client, so World showed nothing (#1837).

## What Changes

- `herdr-world share FILE… [--caption TEXT]` copies up to 10 named regular
  files into World's existing upload store (the answer attachments' store, same
  size limit and expiry) and shows them in that agent's Chat. Only a verified
  agent terminal on World's own computer can share; anything else is refused
  in one plain line. Folders, symbolic links, missing and too-large files are
  refused; the source file is never changed or removed.
- `herdr-world share ls` lists the caller's shared files, newest first, shared
  or expired.
- World saves each share on the sharing World agent (item facts in the existing
  `facts` table, at most 50 per agent, dropped with the agent) and publishes
  them once as `shares` in `world.snapshot`; Chat in every view reads them.
- Chat shows pictures inline (tap opens full size), PDFs and HTML in a viewer
  on the World origin, other files as a download card, and the caption. An
  expired copy shows **Expired** and is never fetched.
- A harness's native send-file call becomes artefact evidence `native_send`;
  its Chat card says it was sent in that harness and offers **Share to Chat**,
  which copies the file only after World checks it against the host's Library
  record of that call.
- Chat shows a shared Markdown file rendered, a text or code file as text and
  a PDF in place, through Files' own viewers, with Download as a secondary
  action; what Chat showed stays readable after the copy expires (#1983).
- Settings → Agents → **Files your agents send** chooses whether a verified
  agent's own send lands in Chat right away or waits for Share to Chat
  (the default). An unverified send always waits.

## Capabilities

### Modified Capabilities

- `world-surfaces/chat`: shared-file cards and the share command.
- `world-artefacts`: native send-file evidence and its Share to Chat card.

## Impact

- Service: `server/src/features/shares/`, `server/src/storage/agent-shares.ts`,
  `server/src/storage/agent-store.ts`, `server/src/http/terminal-upload.ts`,
  `server/src/service/listener.ts`, `server/src/service/world-commands.ts`,
  `server/src/agent/artefacts.ts`, `shared/worldShares.ts`,
  `shared/agentArtefacts.ts`.
- Browser: `web/src/components/chat/ChatShares.tsx`,
  `web/src/components/chat/ChatMade.tsx`, `web/src/world/agentShares.ts`,
  `web/src/world/runtimeDecode.ts`.
- Storage: no new table or data file. Share records are `facts` items; copies
  live in the existing upload store, now listed in the storage catalog.
- The agent skill guide (version 15) tells agents to use `share`.
