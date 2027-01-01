## Why

World is meant to be the place to work, but it does not know a project's own
commands, that a run is going, or whether it passed (#1944).

## What Changes

- World lists a project's tasks from files it already has: `package.json`
  scripts and `.vscode/tasks.json` (shell and process tasks, run in their
  `options.cwd`). World adds no task file; a file it cannot read is named,
  not fatal, and a task it cannot run as VS Code would (`options.env`,
  `options.shell`, `dependsOn`, per-platform overrides, `${workspaceFolder}`
  in the command of a task run in another folder) is named, not offered.
- Run a task from a room's menu (Town plaque, Board's room bar), Code's bar or
  search ("run test"). A dialog shows the exact command first; nothing runs
  until Run is pressed.
- A run is a normal new terminal in that room, on that project's host, on the
  room's connection and generation, in either runtime. A small wrapper reports
  its start, exit code and seconds onto its own terminal: Herdr metadata
  tokens on a Herdr pane, `herdr-world.task-*` labels on a herdr-core
  terminal. World stores nothing new.
- The service publishes each terminal's `task_run` in `world.snapshot`; Town's
  desk, Board's card, Desk and `herdr-world ls --json` show running, passed or
  failed with exit code and time, and unknown on a host World lost.
- A failed run joins the finished set (no review mark) until it runs again or
  its terminal closes; Desk lists it under To review. Run again reuses the
  terminal when its shell is free and the project folder is unchanged, and
  always runs in that folder;
  Ask agent to fix prefills the command and last lines into a chosen agent's
  Chat and never sends.

## Capabilities

### Modified Capabilities

- `world-model`: project task runs as a published terminal fact.

## Impact

Shared: `shared/projectTasks.ts`, `shared/worldTaskRuns.ts`,
`shared/worldFacts.ts`, `shared/worldFinished.ts`. Service:
`server/src/world/project-tasks.ts`, `server/src/rpc/world-tasks.ts`
(`world.task.list|run|fix`), core labels in
`server/src/herdr-core/topology.ts` and `operations.ts`. Browser:
`web/src/world/ProjectTasks.tsx` and the Town, Board, Desk, Code and search
entry points.
