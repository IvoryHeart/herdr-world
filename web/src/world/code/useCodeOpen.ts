import { useEffect, useState } from "react";
import {
  type CodeProject,
  type CodeProjectFound,
  codeProjectFor,
} from "./codeProjects";
import {
  type CodeOpenRequest,
  onCodeOpenRequest,
  takeCodeOpen,
} from "./codeOpenRequest";
import type { IdeClient, IdeInstance } from "./ideClient";
import { workbenchPage } from "./keptWorkbenches";

/** A project (and file) waiting for its workbench to be ready. */
type Reveal = {
  key: string;
  path?: string;
  line?: number;
  /** Whether Code already asked to open the project for it. */
  opened: boolean;
};

/**
 * A file or project Open in Code sent to this device's desktop editor
 * (DesktopEditor.tsx): when the browser editor can't run here, or this
 * device opens files there first. `request` is new for each Open in Code.
 */
export type DesktopRequest = {
  key: string;
  /** The project's generation when it was sent; another revokes it. */
  generation: number;
  path?: string;
  line?: number;
  request: number;
  /** Sent while the device opens files there first: it opens at once. */
  auto: boolean;
};

let desktopRequests = 0;

const REFUSED: Record<
  Extract<CodeProjectFound, { refused: string }>["refused"],
  (label: string) => string
> = {
  gone: (label) => `Can't show ${label}: it is no longer where World saw it.`,
  stale: (label) =>
    `Can't show ${label}: its connection changed or went stale since. Open it again once it's connected.`,
  "no-folder": (label) =>
    `Can't open ${label}: no project on its host holds that folder.`,
};

/** What Code shows now, as CodeView.tsx works it out. */
export type CodeOpenState = {
  ready: boolean;
  projects: readonly CodeProject[];
  project: CodeProject | null;
  /** An IDE this address can run is enabled. */
  canOpen: boolean;
  showingFrame: boolean;
  instance: IdeInstance | undefined;
  opening: boolean;
  /** This device opens files in its desktop editor first (desktopEditorLinks.ts). */
  desktopFirst: boolean;
  /** Opening was refused or failed, and the panel says why. */
  failed: boolean;
  client: Pick<IdeClient, "reveal">;
  choose(key: string): void;
  open(project: CodeProject): Promise<void>;
};

/**
 * Open in Code and the navigator (codeOpenRequest.ts) in the Code view: a
 * request shows its project, on its own connection and generation only, and
 * a file opens once its workbench is ready, in place when this page has it
 * loaded (its editors and unsaved edits stay), else after Code opens the
 * project. No IDE, or one this address can't run, leaves the panel to
 * explain, beside Open in desktop VS Code for the same file; a device that
 * opens files in its desktop editor first sends them there. Returns the
 * note to show, the desktop request and a way to drop what is waiting.
 */
export function useCodeOpen(state: CodeOpenState) {
  const { ready, projects, project, instance, client } = state;
  const [wanted, setWanted] = useState<CodeOpenRequest | null>(null);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [desktop, setDesktop] = useState<DesktopRequest | null>(null);

  useEffect(() => {
    const take = () => {
      const request = takeCodeOpen();
      if (request) setWanted(request);
    };
    take();
    return onCodeOpenRequest(take);
  }, []);

  useEffect(() => {
    if (!wanted || !ready) return;
    setWanted(null);
    const found = codeProjectFor(projects, wanted);
    if ("refused" in found) {
      setReveal(null);
      setNote(REFUSED[found.refused](wanted.label));
      return;
    }
    setNote(null);
    state.choose(found.project.key);
    setReveal(
      wanted.path || wanted.open
        ? {
            key: found.project.key,
            ...(wanted.path ? { path: wanted.path } : {}),
            ...(wanted.line ? { line: wanted.line } : {}),
            opened: false,
          }
        : null,
    );
  }, [wanted, ready, projects]);

  const target = reveal && project?.key === reveal.key ? project : null;
  useEffect(() => {
    if (!reveal || !target) return;
    if (target.stale) {
      setReveal(null);
      return;
    }
    if (!state.canOpen || state.desktopFirst) {
      setReveal(null);
      setDesktop({
        key: target.key,
        generation: target.generation,
        ...(reveal.path ? { path: reveal.path } : {}),
        ...(reveal.line ? { line: reveal.line } : {}),
        request: ++desktopRequests,
        auto: state.desktopFirst,
      });
      return;
    }
    if (state.showingFrame && instance) {
      setReveal(null);
      if (!reveal.path) return;
      const pending = `Opening ${reveal.path.slice(reveal.path.lastIndexOf("/") + 1)}…`;
      setNote(pending);
      client
        .reveal({
          instanceId: instance.id,
          connectionId: target.connectionId,
          generation: target.generation,
          page: workbenchPage(instance.id),
          path: reveal.path,
          ...(reveal.line ? { line: reveal.line } : {}),
        })
        .then(
          (result) =>
            setNote((current) =>
              current === pending
                ? result.ok
                  ? null
                  : result.refusal.message
                : current,
            ),
          (cause: unknown) =>
            setNote(cause instanceof Error ? cause.message : String(cause)),
        );
      return;
    }
    if (reveal.opened) {
      if (!state.opening && state.failed) setReveal(null);
      return;
    }
    if (state.opening || instance?.state === "starting") return;
    setReveal({ ...reveal, opened: true });
    void state.open(target);
  }, [
    reveal,
    target,
    state.canOpen,
    state.desktopFirst,
    state.showingFrame,
    instance,
    state.opening,
    state.failed,
  ]);

  // A desktop request is revoked once its project's evidence goes stale,
  // disappears or moves to another generation: never opened later.
  const desktopProject = desktop
    ? projects.find((entry) => entry.key === desktop.key)
    : undefined;
  const desktopLive =
    desktop !== null &&
    desktopProject !== undefined &&
    !desktopProject.stale &&
    desktopProject.generation === desktop.generation;
  useEffect(() => {
    if (desktop && !desktopLive) setDesktop(null);
  }, [desktop, desktopLive]);

  return {
    note,
    closeNote: () => setNote(null),
    desktop: desktopLive ? desktop : null,
    closeDesktop: () => setDesktop(null),
    drop() {
      setReveal(null);
      setNote(null);
      setDesktop(null);
    },
  };
}
