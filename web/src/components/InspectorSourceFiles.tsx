import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import type { FileExplorerOpenFile } from "./FileExplorerDialog";
import type { ConnectionClient } from "../api";
import {
  agentHasNoWorktree,
  type AgentWorktreeView,
} from "../useAgentWorktree";
import {
  SourceFileLinkContext,
  existingFromResolve,
  parseSourceFileLink,
  resolveSourceFileLink,
  sourceFileFromMessage,
  type SourceFileLink,
} from "../sourceFileLinks";
import { requestFilePreview } from "./fileExplorerResources";
import type { ActiveFilePreviewSelection } from "./FilePreviewContent";
import { inspectorFileEntry } from "./inspectorCheckout";

export type InspectorSourceFilesProps = {
  client: ConnectionClient;
  /**
   * The same connection without a worktree binding. An agent with no
   * selected worktree reads an absolute (or message-folder) link through it,
   * under the host's existing Files read rules (#1790).
   */
  hostClient?: ConnectionClient;
  worktree?: AgentWorktreeView;
  paneId: string;
  sessionFingerprint?: string;
  /**
   * The agent's starting folder. A relative link that is not under the
   * message's folder or its repository root may be relative to it (#1875).
   */
  startCwd?: string;
  workspaceId: string;
  previewRequestRef: React.MutableRefObject<number>;
  onSelection?: (selection: ActiveFilePreviewSelection) => void;
  onOpen(): void;
  /**
   * Open the resolved file elsewhere (World's file viewer beside the agent)
   * instead of this Inspector's Files. A link that cannot open arrives with
   * its reason as `error`.
   */
  onOpenFile?: FileExplorerOpenFile;
};

/**
 * A Chat link opens in World's file viewer when `onOpenFile` is given, or
 * else in this Inspector's Files: through its admitted worktree
 * binding, or, when the agent has no worktree, on the host. A relative link
 * opens the first file that exists under the message's folder, its repository
 * root or the agent's starting folder (`resolveSourceFileLink`). A link that
 * cannot open says why in Files; Chat itself never shows the notice.
 */
export function InspectorSourceFiles({
  source,
  children,
}: {
  source: InspectorSourceFilesProps;
  children: ReactNode;
}) {
  const { client, worktree } = source;
  const identity = JSON.stringify([
    client.connectionId,
    client.generation,
    client.serverRuntimeGeneration,
    source.workspaceId,
    source.paneId,
    source.sessionFingerprint,
    worktree?.target,
    worktree?.selected?.canonicalRoot,
  ]);
  const binding = useMemo(() => Symbol(identity), [identity]);
  const current = useRef<typeof binding | null>(binding);
  current.current = binding;
  useLayoutEffect(() => {
    current.current = binding;
    return () => {
      if (current.current === binding) current.current = null;
    };
  }, [binding]);
  const navigate = (href: string, cwd?: string) => {
    const onSelection = source.onSelection;
    const onOpenFile = source.onOpenFile;
    if (!onSelection && !onOpenFile) return;
    const parsed = parseSourceFileLink(href);
    // No worktree to bind: the host's Files rules decide what may be read.
    const host = Boolean(agentHasNoWorktree(worktree) && source.hostClient);
    const reader = host ? source.hostClient! : client;
    const show = (selection: ActiveFilePreviewSelection) => {
      onSelection?.(host ? { ...selection, host: true } : selection);
      source.onOpen();
    };
    const fail = (message: string) => {
      ++source.previewRequestRef.current;
      if (onOpenFile)
        return onOpenFile(parsed?.path || href, { error: message });
      show({
        entry: inspectorFileEntry(parsed?.path || href),
        preview: null,
        loading: false,
        error: message,
        unopened: true,
      });
    };
    const target = worktree?.target;
    if (!reader.isCurrent() || current.current !== binding)
      return fail(
        "This link is unavailable because its host or worktree changed. Refresh and try again.",
      );
    if (worktree && !host && (!target || !worktree.selected))
      return fail(
        "This link needs the agent's worktree, which is being read again. Refresh or choose a worktree.",
      );
    if (
      worktree &&
      !host &&
      target &&
      worktree.selected &&
      (target.subject.connectionId !== client.connectionId ||
        target.subject.generation !== client.serverRuntimeGeneration ||
        target.subject.paneId !== source.paneId ||
        target.subject.sessionFingerprint !==
          (source.sessionFingerprint ?? null) ||
        target.candidateId !== worktree.selected.candidateId ||
        JSON.stringify(client.agentWorktree) !== JSON.stringify(target))
    )
      return fail(
        "This link is unavailable for the current agent. Refresh or choose a worktree.",
      );
    if (parsed && !cwd && !/^(?:\/|[a-z]:[\\/])/i.test(parsed.path))
      return fail(
        "This link is unavailable because the transcript does not record the message's working folder. Use an absolute file link.",
      );
    const link =
      parsed &&
      sourceFileFromMessage(worktree?.selected?.canonicalRoot, parsed, cwd);
    if (!parsed || !link)
      return fail(
        "This link is unavailable because its recorded folder or file location is unsupported, or it attempts to leave its relative root. Use an absolute file link.",
      );
    const request = ++source.previewRequestRef.current;
    const admitted = () =>
      reader.isCurrent() &&
      current.current === binding &&
      source.previewRequestRef.current === request;
    const pendingSelection = (file: SourceFileLink) =>
      ({
        entry: inspectorFileEntry(file.path),
        preview: null,
        loading: true,
        error: null,
        line: file.line,
        fragment: file.fragment,
      }) satisfies ActiveFilePreviewSelection;
    if (!onOpenFile) show(pendingSelection(link));
    const update = (next: ActiveFilePreviewSelection) => {
      if (admitted())
        source.onSelection?.(host ? { ...next, host: true } : next);
    };
    const open = (file: SourceFileLink) => {
      const selection = pendingSelection(file);
      if (file.path !== link.path) update(selection);
      const settle = (change: Partial<ActiveFilePreviewSelection>) =>
        update({ ...selection, ...change, loading: false });
      void requestFilePreview(source.workspaceId, file.path, {
        client: reader,
        refresh: true,
      })
        .then((preview) => settle({ preview }))
        .catch((error: unknown) =>
          settle({
            error: error instanceof Error ? error.message : String(error),
          }),
        );
    };
    void resolveSourceFileLink(
      worktree?.selected?.canonicalRoot,
      parsed,
      { cwd, startCwd: source.startCwd },
      async (paths) =>
        existingFromResolve(
          await reader.call("file.resolve", {
            workspace_id: source.workspaceId,
            paths,
          }),
        ),
    )
      // An existence check that cannot run leaves the recorded folder's file.
      .catch(() => ({ kind: "found" as const, link }))
      .then((result) => {
        if (!admitted()) return;
        if (result.kind === "found") {
          if (!onOpenFile) return open(result.link);
          // The viewer reads the file itself, by its own path.
          const { path, line, fragment } = result.link;
          return onOpenFile(path, { line, fragment });
        }
        const tried =
          result.kind === "missing"
            ? result.tried.map((file) => file.path)
            : [link.path];
        const error = `File not found: ${parsed.path}\nLooked for ${tried.join(", ")}.`;
        if (onOpenFile) return onOpenFile(link.path, { error });
        update({
          ...pendingSelection(link),
          loading: false,
          unopened: true,
          error,
        });
      });
  };
  return (
    <SourceFileLinkContext.Provider value={navigate}>
      {children}
    </SourceFileLinkContext.Provider>
  );
}
