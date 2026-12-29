## Why

Most open rooms had no repository in Shipyard. World read only a room's own
folder, so a parent folder holding repositories, and a room whose worktree was
deleted while its terminals work elsewhere, counted as having none. The Library
had its own idea of a project, the room, so its chips read `widgets 42` instead
of `widgets`.

## What Changes

- One project finder in World (`server/src/world/projects.ts`) says which
  project a folder belongs to. Shipyard and the Library read it, and usage
  names a project by the same rule.
- A plain folder contributes the repositories directly inside it; a room whose
  folder is gone is read where its terminals work.
- A project without a GitHub repository gets a small red mark with a one-line
  reason and **Retry** or **Open room**, in Work → Releases and on the harbour
  master's hut.
- The catalog says which open repositories have releases, from one batched
  GitHub request; only those pipelines are read by default.

No disk scan, no list of a GitHub account's repositories, no recent rooms and
no new stored data.

## Capabilities

### Modified Capabilities

- `world-shipyard`: lanes from open projects, bounded acquisition, default project.
- `world-memory`: Library projects.
- `world-artefacts`: a made thing's project.

## Impact

`GET /api/world/shipyard` gains `released`, `releasedPending`,
`releasedUnknown` and, per project,
`within` and `problem`; `POST /api/world/shipyard/refresh` without `repo` reads
unresolved folders again. The memory catalog's project IDs are no longer room
IDs; `room_projects` maps rooms to them and list/search accept `project_id`.
