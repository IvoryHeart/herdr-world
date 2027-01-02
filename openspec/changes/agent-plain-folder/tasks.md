## 1. Service

- [x] 1.1 The folder lookup inspects a plain folder as itself, locally and over SSH; a missing one is null (`server/src/workspace/agent-worktree-files.test.ts`).
- [x] 1.2 A plain folder is the agent's folder and never seeds Git discovery; a missing folder is reported plainly (`server/src/agent/worktree.test.ts`).
- [x] 1.3 herdr-core: plain, Git and removed folders through the host runtime (`server/src/herdr-core/agent-folder.test.ts`).

## 2. Browser

- [x] 2.1 Header, chooser and gate wording for a plain and a removed folder (`web/src/components/AgentWorktreePicker.test.ts`).
- [x] 2.2 Town's agent window at 1280px and 390px: Files shows the plain folder, no Changes or Commits, Chat links read through its binding; the removed folder is reported as unavailable (`server/src/herdr-core/source-links-host.quick.browser.test.ts`).
