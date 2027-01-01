import { worldLocalStorage } from "../../browserStorage";
import type {
  WorldLeafObject,
  WorldObject,
  WorldSpaceObject,
} from "../worldObject";

/**
 * One project the Code view can open: a folder on one connection, as World's
 * rooms and agents report it. A room's folder is its checkout (or its working
 * directory); an agent working in another folder of the same host adds that
 * folder as its own project. Nothing here guesses a folder a runtime did not
 * report.
 */
export type CodeProject = {
  key: string;
  connectionId: string;
  generation: number;
  hostLabel: string;
  folder: string;
  label: string;
  /** Rooms whose folder this is. */
  spaces: WorldSpaceObject[];
  /** Agents and terminals working in this folder or below it. */
  leaves: WorldLeafObject[];
  stale: boolean;
};

/** This browser's chosen Code project (a codeProjectKey), a presentation choice. */
export const CODE_PROJECT_KEY = "code.project";

export function readCodeProjectKey() {
  try {
    return worldLocalStorage.getItem(CODE_PROJECT_KEY);
  } catch {
    return null;
  }
}

export function codeProjectKey(connectionId: string, folder: string) {
  return `${connectionId}\u0000${folder}`;
}

/** An absolute POSIX folder without a trailing slash; anything else is not a project. */
export function projectFolder(value: string | undefined | null) {
  if (typeof value !== "string" || !value.startsWith("/")) return null;
  if (/[\u0000-\u001f\u007f]/.test(value)) return null;
  const trimmed = value.replace(/\/+$/, "");
  return trimmed || "/";
}

function leafFolder(leaf: WorldLeafObject) {
  return projectFolder(leaf.pane.foreground_cwd ?? leaf.pane.cwd);
}

function spaceFolder(space: WorldSpaceObject) {
  return projectFolder(
    space.workspace.worktree?.checkout_path ?? space.workspace.cwd,
  );
}

function within(path: string, folder: string) {
  return folder === "/" || path === folder || path.startsWith(`${folder}/`);
}

/** Whether a leaf reports working in `folder` or below it. */
export function leafWorksIn(leaf: WorldLeafObject, folder: string) {
  const own = leafFolder(leaf);
  return own !== null && within(own, folder);
}

function basename(folder: string) {
  if (folder === "/") return "/";
  return folder.slice(folder.lastIndexOf("/") + 1);
}

export function codeProjects(world: WorldObject): CodeProject[] {
  const projects = new Map<string, CodeProject>();
  const add = (
    connectionId: string,
    generation: number,
    hostLabel: string,
    folder: string,
    label: string,
    stale: boolean,
  ) => {
    const key = codeProjectKey(connectionId, folder);
    let project = projects.get(key);
    if (!project) {
      project = {
        key,
        connectionId,
        generation,
        hostLabel,
        folder,
        label,
        spaces: [],
        leaves: [],
        stale,
      };
      projects.set(key, project);
    } else if (!stale) project.stale = false;
    return project;
  };
  for (const space of world.spaces) {
    // A room without its own folder takes its first agent's or terminal's.
    const folder =
      spaceFolder(space) ??
      space.children.map(leafFolder).find((value) => value !== null) ??
      null;
    if (!folder) continue;
    const label =
      space.workspace.worktree?.repo_name &&
      space.workspace.worktree.is_linked_worktree
        ? `${space.label} · ${basename(folder)}`
        : space.label || basename(folder);
    add(
      space.connectionId,
      space.generation,
      space.hostLabel,
      folder,
      label,
      space.stale,
    ).spaces.push(space);
  }
  // Agents in a folder no room names (a linked checkout, say) get their own.
  for (const leaf of world.leaves) {
    const folder = leafFolder(leaf);
    if (!folder) continue;
    const covered = [...projects.values()].some(
      (project) =>
        project.connectionId === leaf.connectionId &&
        within(folder, project.folder),
    );
    if (!covered && leaf.kind === "agent")
      add(
        leaf.connectionId,
        leaf.generation,
        leaf.hostLabel,
        folder,
        basename(folder),
        leaf.stale,
      );
  }
  for (const project of projects.values()) {
    const seen = new Set<string>();
    for (const leaf of world.leaves) {
      if (leaf.connectionId !== project.connectionId) continue;
      const folder = leafFolder(leaf);
      const inRoom = project.spaces.some((space) => space.id === leaf.parentId);
      if (!(inRoom || (folder && within(folder, project.folder)))) continue;
      if (seen.has(leaf.id)) continue;
      seen.add(leaf.id);
      project.leaves.push(leaf);
    }
    // Agents first, then terminals; each by name.
    project.leaves.sort(
      (a, b) =>
        Number(a.kind !== "agent") - Number(b.kind !== "agent") ||
        a.name.localeCompare(b.name),
    );
  }
  return [...projects.values()].sort(
    (a, b) =>
      Number(a.stale) - Number(b.stale) ||
      a.hostLabel.localeCompare(b.hostLabel) ||
      a.label.localeCompare(b.label) ||
      a.folder.localeCompare(b.folder),
  );
}

/** A folder with the home part shortened, for display only. */
export function displayFolder(folder: string) {
  return folder.replace(/^\/(?:home|Users)\/[^/]+(?=\/|$)/, "~");
}

/** What a Code open request names: a file, an agent's folder or a room. */
export type CodeProjectTarget = {
  connectionId: string;
  generation: number;
  workspaceId?: string;
  paneId?: string;
  /** The project itself, when the request knows it (World's search). */
  projectKey?: string;
  path?: string;
};

export type CodeProjectFound =
  { project: CodeProject } | { refused: "gone" | "stale" | "no-folder" };

/**
 * The project a request opens, on its own connection only: the deepest
 * project folder holding the file (or the agent's folder), else the room's
 * project. A request that names its project gets that one. A connection that
 * changed since (another generation) or went stale is refused, never
 * replaced by another connection's project.
 */
export function codeProjectFor(
  projects: readonly CodeProject[],
  target: CodeProjectTarget,
): CodeProjectFound {
  const on = projects.filter(
    (project) => project.connectionId === target.connectionId,
  );
  if (!on.length) return { refused: "gone" };
  const deepest = (path: string) =>
    on
      .filter((project) => within(path, project.folder))
      .sort((a, b) => b.folder.length - a.folder.length)[0];
  let found: CodeProject | undefined;
  if (target.projectKey)
    found = on.find((project) => project.key === target.projectKey);
  else if (target.path) found = deepest(target.path);
  else if (target.paneId) {
    const leaf = on
      .flatMap((project) => project.leaves)
      .find((entry) => entry.nativeId === target.paneId);
    const folder = leaf ? leafFolder(leaf) : null;
    found =
      (folder ? deepest(folder) : undefined) ??
      on.find((project) => leaf && project.leaves.includes(leaf));
  }
  if (!found && target.workspaceId && !target.path)
    found = on.find((project) =>
      project.spaces.some((space) => space.nativeId === target.workspaceId),
    );
  if (!found)
    return {
      refused: target.path && !target.projectKey ? "no-folder" : "gone",
    };
  if (found.stale || found.generation !== target.generation)
    return { refused: "stale" };
  return { project: found };
}
