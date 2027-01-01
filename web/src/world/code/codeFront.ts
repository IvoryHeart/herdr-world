/**
 * The Code view's project in front, for World's search (#1943), and a file
 * it found opened there. The project is this browser's presentation, like
 * the Code view's own choice: nothing here is a World fact or stored.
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
 * Asks Code to open a file World's search found at its line, as Open in Code
 * does (useCodeOpen.ts): on the searched connection and generation, in place
 * in a loaded workbench. The search names the project it asked, so a file in
 * a project nested in it stays in the one searched.
 */
export function openFoundInCode(
  found: { key: string; connectionId: string; generation: number },
  path: string,
  line?: number,
) {
  const name = path.slice(path.lastIndexOf("/") + 1);
  requestCodeOpen({
    connectionId: found.connectionId,
    generation: found.generation,
    projectKey: found.key,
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
