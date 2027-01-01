import type { WorldObjectNode } from "../worldObject";

/**
 * What the Code view should show next: a project (a room or agent chosen
 * while Code is in front) or a file in it at a line (Open in Code, and
 * `herdr-world open file --code`). The connection and runtime generation
 * come from World's published object; the Code view refuses a request
 * whose connection changed since, never using another. The Code view loads
 * only once shown, so a request waits here until it takes it.
 */
export type CodeOpenRequest = {
  connectionId: string;
  generation: number;
  /** The room whose project to show. */
  workspaceId?: string;
  /** The agent or terminal whose folder's project to show. */
  paneId?: string;
  /**
   * Open the project's IDE if it isn't (Open in Code). Without it, and
   * without a file, Code only switches to the project (the navigator):
   * World starts an IDE server only when asked.
   */
  open?: boolean;
  /** The project World's search found the file in (codeProjectKey). */
  projectKey?: string;
  /** A file to open, absolute on that connection's host; it opens the IDE. */
  path?: string;
  line?: number;
  label: string;
};

let pending: CodeOpenRequest | null = null;
const listeners = new Set<() => void>();

export function requestCodeOpen(request: CodeOpenRequest) {
  pending = request;
  for (const listener of listeners) listener();
}

/** The waiting request, once: the Code view takes it. */
export function takeCodeOpen() {
  const request = pending;
  pending = null;
  return request;
}

export function onCodeOpenRequest(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The Code request for a room or agent World published. */
export function codeOpenOf(node: WorldObjectNode): CodeOpenRequest {
  return {
    connectionId: node.connectionId,
    generation: node.generation,
    label: node.label,
    ...(node.kind === "space" ? { workspaceId: node.nativeId } : {}),
    ...(node.kind === "agent" || node.kind === "terminal"
      ? {
          label: node.name,
          workspaceId: node.workspaceId,
          paneId: node.nativeId,
        }
      : {}),
  };
}
