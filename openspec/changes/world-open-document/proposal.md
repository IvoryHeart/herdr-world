## Why

An agent that wrote a document (a plan, a report, a page with pictures) could
only say where the file is. The owner then had to find it and open it
somewhere else. Agents need to show the owner the document itself, rendered,
next to the work (#1975, part of #1971).

## What Changes

- New kind `doc` for `herdr-world open`: `herdr-world open doc <path>`. Like
  every kind, it opens in the page the owner used last (`--all`: every page),
  prints a link that does the same, and `--print` prints only the link. An
  unverified caller gets the link only.
- A relative path is taken from the caller's folder.
- World shows only documents inside a folder it already shows on that host: a
  room's folder or an agent's working folder, as published in the World
  snapshot. A disk's root and a home folder never count. Anything else is
  refused with a clear message (exit 3). The check is shared
  (`shared/worldDocument.ts`) and runs on the service and again in the page,
  so a link made by hand cannot name another file.
- The page opens the document in a window beside Town, Board or Desk; on a
  phone it is full screen. It is rendered by the Files preview: Markdown with
  its pictures, HTML, images and PDF; other text as it is.
- The window reads the file through its host's connection, reads it again
  every few seconds while the page is shown, and shows the new version when
  the file changes. World never writes the file.
- The herdr-world skill mentions `open doc` (skill version 17), so agents in
  every supported harness learn it.

No new stored data.

## Capabilities

### Modified Capabilities

- `world-surfaces/shell-navigation`: a document kind for `open`.

## Impact

`world_open` targets and links gain kind `doc` (`connection_id`,
`generation`, `workspace_id`, `path`, `label`). The document is read with the
existing connection `file.read`.
