import { useEffect, useRef } from "react";
import type { ConnectionClient } from "../api";
import { sourceFileAsAsked, type SourceFileLink } from "../sourceFileLinks";
import { inspectorFileEntry } from "../components/inspectorCheckout";
import type { FileExplorerEntry } from "../types";

/** A consumed navigation cannot replay when an Inspector remounts or its agent changes. */
export function useInspectorFileIntent(
  intent: SourceFileLink | undefined,
  client: ConnectionClient,
  options: {
    root?: string;
    /** The agent's selected worktree, where a full path inside it is read. */
    worktreeRoot?: string;
    ready: boolean;
    consume(): void;
    open(entry: FileExplorerEntry, fragment?: string, line?: number): void;
  },
) {
  const consumed = useRef<SourceFileLink | undefined>(undefined);
  useEffect(() => {
    if (
      !intent ||
      consumed.current === intent ||
      !options.ready ||
      !client.isCurrent() ||
      client.agentWorktree === null
    )
      return;
    const file = sourceFileAsAsked(options.root, intent, options.worktreeRoot);
    consumed.current = intent;
    options.consume();
    if (file)
      options.open(inspectorFileEntry(file.path), file.fragment, file.line);
  }, [intent, client, options]);
}
