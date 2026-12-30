/**
 * The files and lines World's search finds (#1943): the service's own
 * `file.search` (git ls-files / git grep in a room's checkout), asked on each
 * project's own connection and runtime generation, never another. Nothing is
 * indexed or stored. The project in front is searched alone: Code's project,
 * the open Inspector window's room or the selected room. With none, the
 * projects World shows are, each hit labelled with its project and host.
 * Projects, rows and time are bounded per search, and what a bound or a host
 * left out is said.
 */
import type { RefObject } from "react";
import { bridge } from "../api";
import type { WorkspaceSurfaceSelection } from "../appSurface";
import type {
  CodeSearch,
  CodeSearchFound,
  CodeSearchHit,
} from "../components/commandCodeSearch";
import { store } from "../store";
import type { FileSearchResponse } from "../types";
import { codeProjects, readCodeProjectKey } from "./code/codeProjects";
import { currentFoundationWorld } from "./foundationWorld";
import type { WorldObject } from "./worldObject";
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

/** @internal One project a search asks: a room on one connection and generation. */
export type CodeSearchTarget = {
  key: string;
  connectionId: string;
  generation: number;
  workspaceId: string;
  label: string;
  hostLabel: string;
  front: boolean;
  /** Why it is not searched (its host is offline, it has no files). */
  unavailable?: string;
};

/** The project in front: a room, or Code's chosen project. */
type CodeSearchFront =
  { connectionId: string; workspaceId: string } | { projectKey: string };

/** @internal */
export type FileSearchCall = (
  target: CodeSearchTarget,
  mode: "files" | "content",
  query: string,
) => Promise<FileSearchResponse>;

type FileOpener = (
  target: CodeSearchTarget,
  path: string,
  line?: number,
) => void;

/**
 * The projects a search asks: the one in front alone, else every project
 * World shows (only `connectionId`'s, when given), offline ones included so
 * the search can say it skipped them.
 * @internal
 */
export function codeSearchTargets(
  world: WorldObject,
  front: CodeSearchFront | null,
  connectionId?: string,
): CodeSearchTarget[] {
  const projects = codeProjects(world).filter(
    (project) =>
      project.spaces.length > 0 &&
      (connectionId === undefined || project.connectionId === connectionId),
  );
  const inFront = front
    ? projects.find((project) =>
        "projectKey" in front
          ? project.key === front.projectKey
          : project.connectionId === front.connectionId &&
            project.spaces.some(
              (space) => space.workspace.workspace_id === front.workspaceId,
            ),
      )
    : undefined;
  return (inFront ? [inFront] : projects).map((project) => {
    const space =
      (front &&
        "workspaceId" in front &&
        project.spaces.find(
          (candidate) => candidate.workspace.workspace_id === front.workspaceId,
        )) ||
      project.spaces.find((candidate) => !candidate.stale) ||
      project.spaces[0]!;
    const unavailable = project.stale
      ? `${project.hostLabel} is offline; ${project.label} was not searched.`
      : !space.capabilities.files
        ? `${project.label} on ${project.hostLabel} has no files to search.`
        : undefined;
    return {
      key: project.key,
      connectionId: project.connectionId,
      generation: space.generation,
      workspaceId: space.workspace.workspace_id,
      label: project.label,
      hostLabel: project.hostLabel,
      front: inFront !== undefined,
      ...(unavailable ? { unavailable } : {}),
    };
  });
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
      const ask = (mode: "files" | "content") =>
        call(target, mode, query).then(
          (response) => response,
          () => null,
        );
      const [files, content] = await Promise.all([
        ask("files"),
        ask("content"),
      ]);
      if (!files || !content)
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
          target.connectionId,
          target.workspaceId,
          result.path,
          mode === "content" ? (result.line ?? 0) : null,
        ]),
        path: result.path,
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

const fileSearch: FileSearchCall = (target, mode, query) =>
  bridge.connection(target.connectionId, target.generation).call(
    "file.search",
    {
      workspace_id: target.workspaceId,
      query,
      mode,
      show_hidden: false,
    },
    CODE_SEARCH_LIMITS.timeoutMs,
  ) as Promise<FileSearchResponse>;

/** The room the view has in front, when it has one. */
function roomInFront(
  world: WorldObject,
  window: { connectionId: string; workspaceId: string } | undefined,
  selected: string | undefined,
): CodeSearchFront | null {
  if (window)
    return {
      connectionId: window.connectionId,
      workspaceId: window.workspaceId,
    };
  const node = selected ? world.nodeById.get(selected) : undefined;
  if (node?.kind === "space")
    return {
      connectionId: node.connectionId,
      workspaceId: node.workspace.workspace_id,
    };
  if (node?.kind === "agent" || node?.kind === "terminal")
    return { connectionId: node.connectionId, workspaceId: node.workspaceId };
  return null;
}

/**
 * World's file search for the command box in `view`. Spaces shows one host:
 * its focused room is in front, only its projects are searched, and a hit
 * opens in Files there (the box's own opening). Every other view opens a
 * hit's Files window at its line, Code included: the embedded VS Code takes
 * no file to open.
 */
export function worldCodeSearch(
  view: WorldView,
  hostIds: readonly string[] | null,
  scope: {
    window?: { connectionId: string; workspaceId: string };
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
        codeSearchTargets(worlds.full, front, activeConnectionId),
        query,
        fileSearch,
      );
    }
    const projectKey = view === "code" ? readCodeProjectKey() : null;
    const front = projectKey
      ? { projectKey }
      : roomInFront(world, scope.window, scope.selected);
    return searchCode(
      codeSearchTargets(world, front),
      query,
      fileSearch,
      (target, path, line) =>
        void scope.open.current?.({
          connectionId: target.connectionId,
          runtimeGeneration: target.generation,
          workspaceId: target.workspaceId,
          view: "files",
          file: { path, ...(line ? { line } : {}) },
        }),
    );
  };
}
