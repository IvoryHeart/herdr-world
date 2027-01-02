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
 * explain. Returns the note to show and a way to drop what is waiting.
 */
export function useCodeOpen(state: CodeOpenState) {
  const { ready, projects, project, instance, client } = state;
  const [wanted, setWanted] = useState<CodeOpenRequest | null>(null);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [note, setNote] = useState<string | null>(null);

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
    if (!state.canOpen || target.stale) {
      setReveal(null);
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
    state.showingFrame,
    instance,
    state.opening,
    state.failed,
  ]);

  return {
    note,
    closeNote: () => setNote(null),
    drop() {
      setReveal(null);
      setNote(null);
    },
  };
}
