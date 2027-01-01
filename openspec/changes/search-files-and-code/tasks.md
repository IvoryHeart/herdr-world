## 1. Browser

- [x] 1.1 Files and In files rows after every other group, selection kept, opened at the line, stale searches dropped, **No matches** (`web/src/commandBoxKey.dom.test.ts`).
- [x] 1.2 Projects in front or shown, each search on its own connection and generation, with limits and notes for a cut list, an offline host, a host not answering and too many projects (`web/src/world/worldCodeSearch.test.ts`).
- [x] 1.3 A phrase sharing one word with a command does not list it (`web/src/components/CommandCombobox.test.ts`).
- [x] 1.4 Desk shows Markdown links as their text (`web/src/world/DeskView.test.ts`); Files says "1 match" (`web/src/fileSearch.test.ts`).
- [x] 1.5 An agent's own worktree searched and opened beside it; Code's displayed project searched (`web/src/world/worldCodeSearch.test.ts`); a result opened at its line in Code's loaded workbench, in place (`web/src/world/code/codeFront.dom.test.ts`).
- [x] 1.6 A folder outside git is searched plainly (`find`, `git grep --no-index`) by the service's file search, so the box and Files find its files and lines (`server/src/workspace/search.test.ts`).
