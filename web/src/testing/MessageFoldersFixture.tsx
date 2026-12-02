import { useMemo, useRef, useState } from "react";
import type { ConnectionClient } from "../api";
import { agentWorktreeClient } from "../agentWorktreeClient";
import type { AgentWorktreeView } from "../useAgentWorktree";
import { InspectorSourceFiles } from "../components/InspectorSourceFiles";
import { AgentHistoryChat } from "../components/AgentHistoryChat";
import { groupHistoryChatItems } from "../components/agentHistoryView";
import type { HistoryEntry } from "../components/agentHistory";
import type { ActiveFilePreviewSelection } from "../components/FilePreviewContent";
import "../world/world-inspector.css";

const messages: HistoryEntry[] = [
  {
    id: "start",
    role: "assistant",
    kind: "message",
    cwd: "/project/start",
    text: "At launch: [Starting file](main.ts:2)",
    sent_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "older",
    role: "assistant",
    kind: "message",
    cwd: "/project/topic/src",
    text: "Older Codex chat — recorded turn folder: [Older Codex file](main.ts:12)",
    sent_at: "2026-01-01T00:01:00Z",
  },
  {
    id: "older-claude",
    role: "assistant",
    kind: "message",
    cwd: "/project/previous/src",
    text: "Older Claude chat — recorded message folder: [Older Claude file](main.ts:9)",
    sent_at: "2026-01-01T00:01:30Z",
  },
  {
    id: "newer",
    role: "assistant",
    kind: "message",
    cwd: "/project/later",
    text: "After another change: [Newer file](main.ts:7)",
    sent_at: "2026-01-01T00:02:00Z",
  },
  {
    id: "unknown",
    role: "assistant",
    kind: "message",
    text: "No recorded folder: [Unknown file](main.ts:4)",
    sent_at: "2026-01-01T00:03:00Z",
  },
];

/** Testing-only preview; every read terminates at this synthetic connection. */
export default function MessageFoldersFixture() {
  const [folder, setFolder] = useState("later");
  const [selection, setSelection] = useState<ActiveFilePreviewSelection | null>(
    null,
  );
  const listRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const previewRequestRef = useRef(0);
  const items = useMemo(() => groupHistoryChatItems(messages), []);
  const selected = useMemo(
    () => ({
      candidateId: folder,
      canonicalRoot: `/project/${folder}`,
      gitCommonDir: "/project/start/.git",
      branch: folder,
      source: "session_cwd" as const,
      evidence: {
        sourceRef: "Synthetic transcript",
        observedAt: "2026-01-01T00:03:00Z",
        basis: "reported" as const,
      },
    }),
    [folder],
  );
  const target = useMemo(
    () => ({
      subject: {
        connectionId: "message-folders-fixture",
        generation: 1,
        paneId: "pane",
        sessionFingerprint: "synthetic-session",
      },
      candidateId: folder,
      revision: "synthetic-revision",
    }),
    [folder],
  );
  const base = useMemo<ConnectionClient>(
    () => ({
      connectionId: "message-folders-fixture",
      generation: 1,
      serverRuntimeGeneration: 1,
      isCurrent: () => true,
      acceptsServerGeneration: (value) => value === 1,
      async call(method, params) {
        if (method !== "file.read")
          throw new Error(`Unexpected fixture read: ${method}`);
        return {
          workspace_id: "workspace",
          root: selected.canonicalRoot,
          path: params?.path,
          text: `Synthetic file: ${String(params?.path).startsWith("/") ? params?.path : `${selected.canonicalRoot}/${params?.path}`}`,
          size: 100,
          mtime_ms: 0,
          binary: false,
          truncated: false,
        };
      },
    }),
    [selected],
  );
  const client = useMemo(
    () => agentWorktreeClient(base, target),
    [base, target],
  );
  const worktree: AgentWorktreeView = {
    selected,
    target,
    observation: null,
    loading: false,
    refresh() {},
    select: setFolder,
  };
  return (
    <main style={{ padding: 20, maxWidth: 850, margin: "auto" }}>
      <h1>Message folder preview</h1>
      <p>
        Synthetic agent: started in one worktree, then changed folder twice.
        Keep Current worktree selected. Older Codex file opens
        /project/topic/src/main.ts:12; Older Claude file opens
        /project/previous/src/main.ts:9 from their recorded folders.
      </p>
      <nav aria-label="Admitted worktree">
        {[
          ["start", "Starting worktree"],
          ["topic", "Older worktree"],
          ["later", "Current worktree"],
        ].map(([value, label]) => (
          <button
            type="button"
            key={value}
            aria-pressed={folder === value}
            onClick={() => {
              setFolder(value!);
              setSelection(null);
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      <InspectorSourceFiles
        source={{
          client,
          worktree,
          paneId: "pane",
          sessionFingerprint: "synthetic-session",
          workspaceId: "workspace",
          previewRequestRef,
          onSelection: setSelection,
          onOpen() {},
          onChoose() {},
        }}
      >
        <div style={{ height: 380 }}>
          <AgentHistoryChat
            items={items}
            listRef={listRef}
            contentRef={contentRef}
            speechActive={false}
            onOpen={() => {}}
          />
        </div>
      </InspectorSourceFiles>
      {selection?.entry ? (
        <section aria-label="Opened file">
          <h2>
            {selection.entry.path}:{selection.line}
          </h2>
          <pre>{selection.error ?? selection.preview?.text ?? "Loading…"}</pre>
        </section>
      ) : null}
    </main>
  );
}
