## Why

World's one search found agents, rooms and commands but no files or code
(#1943). A phrase that matched nothing listed unrelated commands (one shared
word was enough), and the box said "No actions found." Desk's cards showed
Markdown links raw (`[cart.ts](src/cart.ts)`), and Files said "1 matches".

## What Changes

- The command box gains **Files** and **In files** groups in every view, at
  phone width too. They come after every other group once typing pauses, so
  agents and rooms stay first and the row under the pointer or selected stays.
- The project in front is searched alone: the project Code displays, the open
  window's agent worktree or room, or the selected agent or room (Spaces: the
  focused room). With none, up to five projects World shows are searched, each
  row labelled with project and host. An agent working in a worktree outside
  its room's folder is searched in that worktree, never its room's checkout.
- The service's existing `file.search` runs on each project's own connection
  and runtime generation, with a 4 s limit; at most 6 files and 10 lines show.
  A cut list, a skipped project, an offline host or one that didn't answer is
  said. A later keystroke drops the earlier search's answer. A folder is
  enough: outside git, `file.search` searches the plain folder (`find` for
  names, `git grep --no-index` for lines), for the box and Files alike.
- Choosing a row opens the file at that line in the file viewer (an agent's
  beside its own window). With Code in front it opens in Code: Code shows that project,
  opens its IDE as Open would, and the workbench opens the file at the line in
  place, through Open in Code's own request.
- Nothing found says **No matches**; a command is listed only when the phrase
  contains every word.
- Desk shows a Markdown link as its text; Files says "1 match".

## Capabilities

### Modified Capabilities

- `world-surfaces/shell-navigation`: One search finds files and code.

## Impact

- `web/src/components/commandCodeSearch.tsx`, `web/src/world/worldCodeSearch.ts`
  (loaded as the box opens by `web/src/world/lazyCodeSearch.ts`),
  `web/src/components/CommandCombobox.tsx`,
  `web/src/components/commandNumberShortcuts.ts`,
  `web/src/world/WorldFoundationApp.tsx`, `web/src/App.tsx`,
  `web/src/world/code/codeProjects.ts`, `web/src/world/code/codeFront.ts`,
  `web/src/world/code/codeOpenRequest.ts`, `web/src/world/code/CodeView.tsx`,
  `web/src/world/DeskScreen.tsx`,
  `web/src/world/DeskView.tsx`, `web/src/fileSearch.ts`,
  `web/src/components/FileExplorerDialog.tsx`, `server/src/workspace/search.ts`.
- No index and no new stored data; Code's existing `code.project` key is read
  where it was already written (`server/src/storage/catalog.ts` names the
  reader).
