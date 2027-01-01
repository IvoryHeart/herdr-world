## 1. Browser

- [x] 1.1 One path rule with its hover words: full paths exact, relative only from the published folder, refusals as plain text with a reason (`web/src/sourceFileLinks.ts`, `web/src/sourceFileMarkdown.ts`, `web/src/sourceFileLinks.test.ts`, `web/src/components/markdown.test.ts`).
- [x] 1.2 A full path asked from another view opens exactly as written in the file viewer (`web/src/world/useInspectorFileIntent.ts`).
- [x] 1.3 Needs you and Library open links in the file viewer beside the agent, at the line; agent text with no way to open a file keeps paths as plain text (`web/src/world/AgentFileLinks.tsx`, `web/src/world/memory/libraryArtefactReader.dom.test.tsx`).
- [x] 1.4 A relative link in agent text opens only the admitted target under its recorded folder; no repository-root or starting-folder fallback in Chat, and a Ranger answer's relative path stays plain text (`web/src/components/InspectorSourceFiles.tsx`, `web/src/components/RangerSourceFiles.tsx`, `web/src/sourceFileNavigation.test.ts`).
