/**
 * The files and lines World's search finds (#1943): the service's own
 * `file.search` (git ls-files / git grep in a room's checkout, or in an
 * agent's own worktree), asked on each project's own connection and runtime
 * generation, never another. Nothing is indexed or stored. The project in
 * front is searched alone: the project Code displays, the open window's
 * agent worktree or room, or the selected agent or room. With none, the
 * projects World shows are, each hit labelled with its project and host.
 * Projects, rows and time are bounded per search, and what a bound or a host
 * left out is said.
 */
import type { RefObject } from "react";
import { bridge, type ConnectionClient } from "../api";
import type { WorkspaceSurfaceSelection } from "../appSurface";
import type {
  CodeSearch,
  CodeSearchFound,
  CodeSearchHit,
} from "../components/commandCodeSearch";
import { store } from "../store";
import type { FileSearchResponse } from "../types";
import type {
  AgentWorktreeObservation,
  AgentWorktreeTarget,
} from "../../../shared/agentWorktree";
import { openFoundInCode, shownCodeProject } from "./code/codeFront";
import {
  type CodeProject,
  codeProjects,
  leafWorksIn,
  readCodeProjectKey,
} from "./code/codeProjects";
import { currentFoundationWorld } from "./foundationWorld";
import type { WorldLeafObject, WorldObject } from "./worldObject";
import type { WorldView } from "./worldViewRouting";

/** @internal */
export const CODE_SEARCH_LIMITS = {
  /** Projects one search asks. */
  projects: 5,
  /** Files and lines it shows. */
  files: 6,
  lines: 10,
  /** How long a host has to answer. */
  timeoutMs: 4000,
};

/** @internal An agent whose own worktree a search asks, as its Files does. */
export type CodeSearchAgent = {
  paneId: string;
  terminalId?: string;
  sessionFingerprint: string | null;
  name: string;
  /**
   * Its reported folder lies in its project's room checkout: with its
   * worktree unread, that checkout is searched instead. Otherwise (a folder
   * outside it, even one another room covers, or none reported) nothing
   * stands in for it.
   */
  roomFallback: boolean;
};

/**
 * @internal One project a search asks, on one connection and generation: a
 * room's checkout, or an agent's own worktree (`agent`).
 */
export type CodeSearchTarget = {
  /** The Code project it is (codeProjectKey). */
  key: string;
  connectionId: string;
  generation: number;
  workspaceId: string;
  label: string;
  hostLabel: string;
  front: boolean;
  agent?: CodeSearchAgent;
  /** Why it is not searched (its host is offline, it has no files). */
  unavailable?: string;
};

/** The project in front: a room, an agent (`paneId`), or Code's project. */
type CodeSearchFront =
  | { connectionId: string; workspaceId: string; paneId?: string }
  | { projectKey: string };

/** @internal */
export type FileSearchCall = (
  target: CodeSearchTarget,
  mode: "files" | "content",
  query: string,
) => Promise<FileSearchResponse>;

/** @internal A target a search could not ask; its message says why. */
export class CodeSearchSkipped extends Error {}

type FileOpener = (
  target: CodeSearchTarget,
  path: string,
  line?: number,
) => void;

/** A project's agent: a live one first. */
function projectAgent(project: CodeProject) {
  const agents = project.leaves.filter((leaf) => leaf.kind === "agent");
  return agents.find((leaf) => !leaf.stale) ?? agents[0];
}

function unavailableReason(
  project: CodeProject,
  stale: boolean,
  files: boolean,
) {
  return stale
    ? `${project.hostLabel} is offline; ${project.label} was not searched.`
    : !files
      ? `${project.label} on ${project.hostLabel} has no files to search.`
      : undefined;
}

function roomTarget(
  project: CodeProject,
  front: boolean,
  workspaceId?: string,
): CodeSearchTarget {
  const space =
    (workspaceId &&
      project.spaces.find(
        (candidate) => candidate.workspace.workspace_id === workspaceId,
      )) ||
    project.spaces.find((candidate) => !candidate.stale) ||
    project.spaces[0]!;
  const unavailable = unavailableReason(
    project,
    project.stale,
    space.capabilities.files,
  );
  return {
    key: project.key,
    connectionId: project.connectionId,
    generation: space.generation,
    workspaceId: space.workspace.workspace_id,
    label: project.label,
    hostLabel: project.hostLabel,
    front,
    ...(unavailable ? { unavailable } : {}),
  };
}

function agentTarget(
  world: WorldObject,
  project: CodeProject,
  leaf: WorldLeafObject,
  front: boolean,
): CodeSearchTarget {
  const room = world.nodeById.get(leaf.parentId);
  const unavailable = unavailableReason(
    project,
    leaf.stale,
    room?.kind !== "space" || room.capabilities.files,
  );
  return {
    key: project.key,
    connectionId: leaf.connectionId,
    generation: leaf.generation,
    workspaceId: leaf.workspaceId,
    label: project.label,
    hostLabel: project.hostLabel,
    front,
    agent: {
      paneId: leaf.nativeId,
      ...(leaf.pane.terminal_id ? { terminalId: leaf.pane.terminal_id } : {}),
      sessionFingerprint: leaf.agentSessionFingerprint ?? null,
      name: leaf.name,
      roomFallback:
        project.spaces.length > 0 && leafWorksIn(leaf, project.folder),
    },
    ...(unavailable ? { unavailable } : {}),
  };
}

/** A project's target: its room's checkout, else its agent's worktree. */
function projectTarget(
  world: WorldObject,
  project: CodeProject,
  front: boolean,
): CodeSearchTarget | null {
  if (project.spaces.length) return roomTarget(project, front);
  const agent = projectAgent(project);
  return agent ? agentTarget(world, project, agent, front) : null;
}

/**
 * The projects a search asks: the one in front alone, else every project
 * World shows (only `connectionId`'s, when given), offline ones included so
 * the search can say it skipped them. A project only an agent works in (a
 * worktree outside its room's folder) is that agent's worktree, and an
 * agent in front is searched in its own worktree. `roomsOnly` leaves agents
 * out: Spaces opens a file in its room's Files.
 * @internal
 */
export function codeSearchTargets(
  world: WorldObject,
  front: CodeSearchFront | null,
  options: { connectionId?: string; roomsOnly?: boolean } = {},
): CodeSearchTarget[] {
  const { connectionId, roomsOnly = false } = options;
  const projects = codeProjects(world).filter(
    (project) =>
      (project.spaces.length > 0 || !roomsOnly) &&
      (connectionId === undefined || project.connectionId === connectionId),
  );
  if (front && "projectKey" in front) {
    const project = projects.find((entry) => entry.key === front.projectKey);
    const target = project && projectTarget(world, project, true);
    if (target) return [target];
  } else if (front) {
    const agent =
      !roomsOnly && front.paneId
        ? world.leaves.find(
            (leaf) =>
              leaf.kind === "agent" &&
              leaf.connectionId === front.connectionId &&
              leaf.workspaceId === front.workspaceId &&
              leaf.nativeId === front.paneId,
          )
        : undefined;
    // The agent's own project: the folder only it works in, else its room's.
    const agentProject = agent
      ? (projects.find(
          (project) =>
            !project.spaces.length &&
            project.leaves.some((leaf) => leaf.id === agent.id),
        ) ??
        projects.find((project) =>
          project.spaces.some((space) => space.id === agent.parentId),
        ))
      : undefined;
    if (agent && agentProject)
      return [agentTarget(world, agentProject, agent, true)];
    const room = projects.find(
      (project) =>
        project.connectionId === front.connectionId &&
        project.spaces.some(
          (space) => space.workspace.workspace_id === front.workspaceId,
        ),
    );
    if (room) return [roomTarget(room, true, front.workspaceId)];
  }
  return projects.flatMap(
    (project) => projectTarget(world, project, false) ?? [],
  );
}

function cutNote(shown: number, total: number, more: boolean, what: string) {
  return shown < total || more
    ? `Showing ${shown} of ${total}${more ? "+" : ""} ${what}. Type more to narrow.`
    : null;
}

/** @internal Asks each target for files and lines, within the limits. */
export async function searchCode(
  targets: readonly CodeSearchTarget[],
  query: string,
  call: FileSearchCall,
  open?: FileOpener,
): Promise<CodeSearchFound> {
  const notes = new Set<string>();
  for (const target of targets)
    if (target.unavailable) notes.add(target.unavailable);
  const live = targets.filter((target) => !target.unavailable);
  const asked = live.slice(0, CODE_SEARCH_LIMITS.projects);
  if (asked.length < live.length)
    notes.add(
      `Searched ${asked.length} of ${live.length} projects. Select a room to search its project.`,
    );
  const answers = await Promise.all(
    asked.map(async (target) => {
      let skipped = false;
      const ask = (mode: "files" | "content") =>
        call(target, mode, query).then(
          (response) => response,
          (error: unknown) => {
            if (error instanceof CodeSearchSkipped) {
              skipped = true;
              notes.add(error.message);
            }
            return null;
          },
        );
      const [files, content] = await Promise.all([
        ask("files"),
        ask("content"),
      ]);
      if ((!files || !content) && !skipped)
        notes.add(
          `${target.hostLabel} didn't answer; ${target.label} was not fully searched.`,
        );
      return { target, files, content };
    }),
  );
  const hits = (
    mode: "files" | "content",
  ): { all: CodeSearchHit[]; more: boolean } => {
    let more = false;
    const all = answers.flatMap(({ target, ...answer }) => {
      const response = answer[mode];
      if (!response) return [];
      if (response.truncated) more = true;
      const root = response.root.replace(/\/+$/, "");
      return response.results.map((result) => ({
        key: JSON.stringify([
          target.key,
          target.agent?.paneId ?? null,
          result.path,
          mode === "content" ? (result.line ?? 0) : null,
        ]),
        path: result.path,
        file: `${root}/${result.path}`,
        ...(mode === "content" && result.line ? { line: result.line } : {}),
        ...(mode === "content" && result.snippet
          ? { snippet: result.snippet }
          : {}),
        ...(target.front
          ? {}
          : { where: `${target.label} · ${target.hostLabel}` }),
        workspaceId: target.workspaceId,
        ...(open
          ? {
              open: () =>
                open(
                  target,
                  `${root}/${result.path}`,
                  mode === "content" ? result.line : undefined,
                ),
            }
          : {}),
      }));
    });
    return { all, more };
  };
  const files = hits("files");
  const content = hits("content");
  const shownFiles = files.all.slice(0, CODE_SEARCH_LIMITS.files);
  const shownLines = content.all.slice(0, CODE_SEARCH_LIMITS.lines);
  for (const note of [
    cutNote(shownFiles.length, files.all.length, files.more, "files"),
    cutNote(shownLines.length, content.all.length, content.more, "lines"),
  ])
    if (note) notes.add(note);
  return { files: shownFiles, content: shownLines, notes: [...notes] };
}

/** The agent's selected worktree, as its Files reads it, or null. */
async function agentWorktree(
  client: ConnectionClient,
  target: CodeSearchTarget,
  agent: CodeSearchAgent,
): Promise<AgentWorktreeTarget | null> {
  try {
    const read = (await client.call(
      "agent_worktree.get",
      {
        subject: {
          connectionId: target.connectionId,
          generation: target.generation,
          paneId: agent.paneId,
          ...(agent.terminalId ? { terminalId: agent.terminalId } : {}),
          sessionFingerprint: agent.sessionFingerprint,
        },
        refresh: false,
      },
      CODE_SEARCH_LIMITS.timeoutMs,
    )) as AgentWorktreeObservation | null;
    const id = read?.selectedCandidateId;
    if (
      !read ||
      !id ||
      read.state === "stale" ||
      read.state === "unavailable" ||
      !read.candidates.some((candidate) => candidate.candidateId === id)
    )
      return null;
    return { subject: read.subject, revision: read.revision, candidateId: id };
  } catch {
    return null;
  }
}

/**
 * The service's `file.search` on a target's own connection and generation:
 * a room's checkout, or an agent's own worktree (`agent_worktree`, read once
 * per search), as their Files search does.
 * @internal
 */
export function serviceFileSearch(
  connection: (target: CodeSearchTarget) => ConnectionClient = (target) =>
    bridge.connection(target.connectionId, target.generation),
): FileSearchCall {
  const worktrees = new Map<string, Promise<AgentWorktreeTarget | null>>();
  return async (target, mode, query) => {
    const client = connection(target);
    const ask = (scope: Record<string, unknown>) =>
      client.call(
        "file.search",
        {
          workspace_id: target.workspaceId,
          query,
          mode,
          show_hidden: false,
          ...scope,
        },
        CODE_SEARCH_LIMITS.timeoutMs,
      ) as Promise<FileSearchResponse>;
    const agent = target.agent;
    if (!agent) return ask({});
    const key = JSON.stringify([target.connectionId, agent.paneId]);
    let worktree = worktrees.get(key);
    if (!worktree) {
      worktree = agentWorktree(client, target, agent);
      worktrees.set(key, worktree);
    }
    const selected = await worktree;
    if (selected) return ask({ agent_worktree: selected });
    if (agent.roomFallback) return ask({});
    throw new CodeSearchSkipped(
      `${agent.name}'s worktree couldn't be read; ${target.label} was not searched.`,
    );
  };
}

/** What the view has in front: the open window or the selected node. */
function inFront(
  world: WorldObject,
  window: CodeSearchWindow | undefined,
  selected: string | undefined,
): CodeSearchFront | null {
  if (window)
    return {
      connectionId: window.connectionId,
      workspaceId: window.workspaceId,
      ...(window.paneId ? { paneId: window.paneId } : {}),
    };
  const node = selected ? world.nodeById.get(selected) : undefined;
  if (node?.kind === "space")
    return {
      connectionId: node.connectionId,
      workspaceId: node.workspace.workspace_id,
    };
  if (node?.kind === "agent")
    return {
      connectionId: node.connectionId,
      workspaceId: node.workspaceId,
      paneId: node.nativeId,
    };
  if (node?.kind === "terminal")
    return { connectionId: node.connectionId, workspaceId: node.workspaceId };
  return null;
}

type CodeSearchWindow = {
  connectionId: string;
  workspaceId: string;
  paneId?: string;
};

/**
 * World's file search for the command box in `view`. Spaces shows one host:
 * its focused room is in front, only its rooms are searched, and a hit
 * opens in its file viewer (the box's own opening). Code searches the project
 * it displays and opens a hit in that project's workbench at the line
 * (codeFront.ts). Every other view opens a hit in the file viewer at its
 * line, beside the agent's own window for its worktree, else its room's.
 */
export function worldCodeSearch(
  view: WorldView,
  hostIds: readonly string[] | null,
  scope: {
    window?: CodeSearchWindow;
    selected?: string;
    open: RefObject<
      ((selection: WorkspaceSurfaceSelection) => Promise<boolean>) | null
    >;
  },
): CodeSearch {
  return (query) => {
    const worlds = currentFoundationWorld(hostIds);
    const world = worlds.shown;
    if (view === "spaces") {
      const { activeConnectionId, workspaces } = store.get();
      const focused = workspaces.find((workspace) => workspace.focused);
      const front = focused
        ? {
            connectionId: activeConnectionId,
            workspaceId: focused.workspace_id,
          }
        : null;
      return searchCode(
        codeSearchTargets(worlds.full, front, {
          connectionId: activeConnectionId,
          roomsOnly: true,
        }),
        query,
        serviceFileSearch(),
      );
    }
    if (view === "code") {
      const projectKey = shownCodeProject() ?? readCodeProjectKey();
      return searchCode(
        codeSearchTargets(world, projectKey ? { projectKey } : null),
        query,
        serviceFileSearch(),
        openFoundInCode,
      );
    }
    return searchCode(
      codeSearchTargets(world, inFront(world, scope.window, scope.selected)),
      query,
      serviceFileSearch(),
      (target, path, line) =>
        void scope.open.current?.({
          connectionId: target.connectionId,
          runtimeGeneration: target.generation,
          workspaceId: target.workspaceId,
          ...(target.agent ? { paneId: target.agent.paneId } : {}),
          view: "files",
          file: { path, ...(line ? { line } : {}) },
        }),
    );
  };
}
