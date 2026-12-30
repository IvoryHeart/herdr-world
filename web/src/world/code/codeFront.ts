/**
 * The Code view's project in front and the files World's search asks it to
 * open (#1943). Both are this browser's presentation, like the Code view's
 * own project choice: nothing here is a World fact or stored.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CodeProject } from "./codeProjects";
import type { IdeInstance } from "./ideClient";

let shown: string | null = null;

/** Called by the Code view with the project it displays, fallback included. */
export function showCodeProject(key: string | null) {
  shown = key;
}

/** The project the Code view displays, while it is mounted. */
export function shownCodeProject() {
  return shown;
}

/** A file World's search asked Code to open at a line. */
export type CodeFileRequest = {
  id: number;
  projectKey: string;
  path: string;
  line?: number;
};

let request: CodeFileRequest | null = null;
let nextId = 0;
const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};

/** Asks Code to show `projectKey` and open `path` there at `line`. */
export function openInCode(projectKey: string, path: string, line?: number) {
  request = { id: ++nextId, projectKey, path, ...(line ? { line } : {}) };
  notify();
}

function finish(id: number) {
  if (request?.id !== id) return;
  request = null;
  notify();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** @internal The request waiting for the Code view, for tests. */
export function pendingCodeFile() {
  return request;
}

/**
 * The workbench address that opens `path` at `line` in `folder`: VS Code's
 * own `folder` and `payload` query (`openFile`, with `gotoLineMode` reading
 * `:line`), which VS Code, code-server and openvscode-server all read. The
 * file is a `vscode-remote` resource of the page's host, the remote
 * authority those servers take from the Host header World's proxy passes
 * on. `open` makes each request a new address, so the same file chosen
 * again opens again. Loading it reloads the workbench; VS Code keeps
 * unsaved edits and terminals across a reload.
 * @internal
 */
export function workbenchFileUrl(
  url: string,
  folder: string,
  authority: string,
  file: CodeFileRequest,
) {
  const path = file.path
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  const resource = `vscode-remote://${authority}${path}${file.line ? `:${file.line}` : ""}`;
  const query = new URLSearchParams({
    folder,
    payload: JSON.stringify([
      ["openFile", resource],
      ...(file.line ? [["gotoLineMode", "true"]] : []),
    ]),
    open: String(file.id),
  });
  return `${url}?${query}`;
}

/**
 * Carries out World's search's file requests in the Code view: shows the
 * file's project, opens its IDE as Open would when none runs, then loads
 * the project's workbench at the file and line. A request the screen can't
 * carry out (the project is gone, its IDE refused or failed, or the page
 * can't show it) ends there; the screen says why. Returns each workbench's
 * address with its opened file.
 */
export function useSearchedFileOpening(state: {
  projects: readonly CodeProject[];
  project: CodeProject | null;
  instance: IdeInstance | undefined;
  showingFrame: boolean;
  /** The IDE can't show here: a refusal or a page it needs HTTPS for. */
  blocked: boolean;
  opening: boolean;
  canOpen: boolean;
  choose(key: string): void;
  open(project: CodeProject): void;
}) {
  const file = useSyncExternalStore(subscribe, () => request);
  const [addresses, setAddresses] = useState<Record<string, string>>({});
  const started = useRef<number | null>(null);
  const { projects, project, instance, showingFrame, blocked, opening } = state;
  const { canOpen, choose, open } = state;
  useEffect(() => {
    if (!file) return;
    const target = projects.find((entry) => entry.key === file.projectKey);
    if (!target) return finish(file.id);
    if (project?.key !== target.key) return choose(target.key);
    if (instance && showingFrame) {
      const address = workbenchFileUrl(
        instance.url,
        target.folder,
        window.location.host,
        file,
      );
      setAddresses((current) => ({ ...current, [instance.id]: address }));
      return finish(file.id);
    }
    if (blocked || instance?.state === "failed") return finish(file.id);
    if (instance || opening || started.current === file.id) return;
    if (!canOpen) return finish(file.id);
    started.current = file.id;
    open(target);
  }, [
    file,
    projects,
    project,
    instance,
    showingFrame,
    blocked,
    opening,
    canOpen,
    choose,
    open,
  ]);
  return addresses;
}

/** Tells World's search which project the Code view displays. */
export function useShownCodeProject(key: string | null) {
  useEffect(() => {
    showCodeProject(key);
  }, [key]);
  useEffect(() => () => showCodeProject(null), []);
}
