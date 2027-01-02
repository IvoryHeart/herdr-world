/**
 * The Code view's project in front, for World's search (#1943), and how a
 * file the search found opens there. The project in front is this browser's
 * presentation, like the Code view's own project choice: nothing here is a
 * World fact or stored.
 */
import { useEffect } from "react";
import { requestCodeOpen } from "./codeOpenRequest";

let shown: string | null = null;

/** Called by the Code view with the project it displays, fallback included. */
function showCodeProject(key: string | null) {
  shown = key;
}

/** The project the Code view displays, while it is mounted. */
export function shownCodeProject() {
  return shown;
}

/**
 * Opens a file World's search found in Code at its line, as Open in Code
 * does (codeOpenRequest.ts, useCodeOpen.ts): on the connection and runtime
 * generation the search ran on, in the deepest project holding `path`. Code
 * shows that project, opens its IDE when none runs and reveals the file in
 * place; a connection that changed since is refused, never another used.
 */
export function openInCode(
  target: { connectionId: string; generation: number },
  path: string,
  line?: number,
) {
  const name = path.slice(path.lastIndexOf("/") + 1) || path;
  requestCodeOpen({
    connectionId: target.connectionId,
    generation: target.generation,
    path,
    ...(line ? { line } : {}),
    label: line ? `${name}:${line}` : name,
  });
}

/** Tells World's search which project the Code view displays. */
export function useShownCodeProject(key: string | null) {
  useEffect(() => {
    showCodeProject(key);
  }, [key]);
  useEffect(() => () => showCodeProject(null), []);
}
