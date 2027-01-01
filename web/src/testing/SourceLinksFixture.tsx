import { useLayoutEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { bridge, type ConnectionClient } from "../api";
import { __storeTesting, store } from "../store";
import WorldInspector from "../world/WorldInspectorConversation";
import type { WorldInspectorConversation } from "../world/worldTerminalPresentation";
import "../styles/tokens.css";
import "../styles/base.css";
import "../world/world-inspector.css";

import { RangerAnswer } from "../components/RangerSourceFiles";
import { INSPECTOR_TERMINAL_FILE_EVENT } from "../world/inspectorTerminalHandoff";
import { worldInspectorWindowId } from "../world/worldTerminalPresentation";
import type { SourceFileLink } from "../sourceFileLinks";
import { createFileViewerTestHost } from "../world/testing/fileViewerHost";

export type SourceLinksFixtureData = {
  main: string;
  paths: Record<string, string>;
  /** Replaces the default transcript: these messages, oldest first. */
  chat?: { cwd?: string; text: string }[];
  pane: {
    workspace_id: string;
    pane_id: string;
    terminal_id: string;
    tab_id: string;
  };
  observation: import("../../../shared/agentWorktree").AgentWorktreeObservation;
  generation: number;
};

export function mountSourceLinksFixture(
  data: SourceLinksFixtureData,
  callHost: (
    method: string,
    params: Record<string, unknown>,
  ) => Promise<unknown>,
  /** Mount as Town's agent window: a managed window with its own bar. */
  options: { window?: boolean } = {},
) {
  const fingerprint = "a".repeat(64);
  const observation = data.observation;
  const subject = observation.subject;
  const candidate = observation.candidates.find(
    (value: { candidateId: string }) =>
      value.candidateId === observation.selectedCandidateId,
  )!;
  const workspace = {
    workspace_id: data.pane.workspace_id,
    number: 1,
    label: "Example",
    focused: true,
    pane_count: 1,
    tab_count: 1,
    agent_status: "idle",
    cwd: data.main,
  };
  const pane = {
    pane_id: data.pane.pane_id,
    terminal_id: data.pane.terminal_id,
    workspace_id: data.pane.workspace_id,
    tab_id: data.pane.tab_id,
    focused: true,
    agent: "claude",
    agent_status: "idle",
    revision: 1,
  };
  const message = {
    id: "m1",
    role: "assistant",
    kind: "message",
    cwd: `${data.main}/src`,
    text: `[Open source](main.ts:12) and [guide](https://example.test/guide). Also \`${data.main}/src/main.ts:7\`. [Worktree](${data.paths.linked}:12) [Ignored](${data.paths.ignored}:12) [Sibling](${data.paths.sibling}:12) [Missing](${data.paths.missing}:12)`,
    sent_at: "2026-01-01T00:00:00Z",
  };
  const olderMessage = {
    ...message,
    id: "older",
    cwd: (data.paths.sibling ?? "").replace(/\/[^/]*$/, ""),
    text: "Older chat — recorded folder: [Older recorded file](main.ts:12)",
    sent_at: "2025-12-01T00:00:00Z",
  };
  const entries = data.chat
    ? data.chat.map((entry, index) => ({
        ...message,
        id: `chat-${index}`,
        cwd: entry.cwd,
        text: entry.text,
        sent_at: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
      }))
    : [olderMessage, message];
  const latest = entries[entries.length - 1]!;
  const reads: Record<string, unknown>[] = [];
  const resolves: Record<string, unknown>[] = [];
  const client: ConnectionClient = {
    connectionId: "box",
    generation: 1,
    serverRuntimeGeneration: data.generation,
    isCurrent: () => true,
    acceptsServerGeneration: (value) => value === data.generation,
    async call(method, params = {}) {
      if (method.startsWith("file.") || method === "agent_worktree.get") {
        if (method === "file.read") reads.push(params);
        if (method === "file.resolve") resolves.push(params);
        return callHost(method, params);
      }
      if (
        method === "agent_conversation.latest" ||
        method === "agent_conversation.get"
      )
        return {
          conversation_version: 1,
          pane_id: data.pane.pane_id,
          agent: "claude",
          agent_status: "idle",
          session_binding: "reported",
          session_fingerprint: fingerprint,
          session_label: "Example",
          status: "ok",
          unavailable: null,
          latest,
          deliveries: [],
          pending_prompt: null,
        };
      if (method === "agent_history.get")
        return {
          history_version: 2,
          mode: "snapshot",
          cursor: { epoch: "fixture", revision: 1 },
          window_limit: 200,
          agent: "claude",
          pane_id: data.pane.pane_id,
          workspace_id: data.pane.workspace_id,
          tab_id: data.pane.tab_id,
          updated_at: latest.sent_at,
          path: "",
          entries,
        };
      if (method === "git.diff_summary")
        return {
          workspace_id: data.pane.workspace_id,
          root: data.main,
          entries: [],
          counts: { staged: 0, unstaged: 0, untracked: 0 },
        };
      return { ok: true };
    },
  };
  bridge.connection = () => client;
  bridge.onControl = () => () => {};
  __storeTesting.replaceState({
    ...store.get(),
    activeConnectionId: "box",
    connectionGeneration: 1,
    serverRuntimeGeneration: data.generation,
    status: "connected",
    catalogueReady: true,
    workspaces: [workspace],
    panes: [pane],
    connections: [
      {
        id: "box",
        label: "Example",
        source: "test",
        is_default: true,
        state: "ready",
        generation: data.generation,
      },
    ],
  });
  const host = document.createElement("div");
  const target = document.createElement("div");
  target.style.cssText = "height:90vh;width:96vw;position:relative";
  document.body.append(host, target);
  // The file viewer window's body: files open here, beside the agent.
  const viewerSpace = {
    connectionId: "box",
    nativeId: data.pane.workspace_id,
    generation: data.generation,
    label: "Example",
  };
  const fileViewer = createFileViewerTestHost([viewerSpace]);
  const viewer = fileViewer.element;
  const viewerStore = fileViewer.store;
  const initial: WorldInspectorConversation = {
    nodeId: "node",
    resourceIdentity: "resource",
    connectionId: "box",
    runtimeGeneration: data.generation,
    workspaceId: data.pane.workspace_id,
    tabId: data.pane.tab_id,
    paneId: data.pane.pane_id,
    terminalId: data.pane.terminal_id,
    label: "Example",
    hostLabel: "Example host",
    spaceLabel: "Example space",
    context: {
      kind: "agent",
      label: "Example",
      stateLabel: "Idle",
      locationLabel: "Example",
    },
    view: "history",
    availableViews: ["history", "files", "changes"],
    dock: "right",
    size: 500,
    expanded: false,
  };
  let changeView: (view: "history" | "files" | "changes") => void = () => {};
  let openRanger: (file: SourceFileLink) => void = () => {};
  const terminalFile = (path: string, line = 12) =>
    window.dispatchEvent(
      new CustomEvent(INSPECTOR_TERMINAL_FILE_EVENT, {
        detail: {
          connectionId: "box",
          connectionGeneration: data.generation,
          runtimeGeneration: data.generation,
          windowId: worldInspectorWindowId(initial),
          workspaceId: data.pane.workspace_id,
          paneId: data.pane.pane_id,
          path,
          line,
        },
      }),
    );
  function Fixture() {
    const [conversation, setConversation] = useState(initial);
    changeView = (view) => setConversation((current) => ({ ...current, view }));
    openRanger = (file) =>
      // As World's controller: the file opens in the viewer, the window
      // keeps its view.
      setConversation((current) => ({ ...current, fileIntent: { ...file } }));
    return (
      <fileViewer.Provider>
        <p>
          Synthetic file links. No live runtime or files are used by this
          preview.
        </p>
        <button type="button" onClick={() => changeView("history")}>
          Chat
        </button>
        <div data-testid="ranger-links">
          <strong>Ranger answer</strong>
          <RangerAnswer
            message={{
              text: message.text,
              sources: [
                {
                  id: "fixture",
                  title: "Example repo",
                  kind: "history",
                  connection_id: "box",
                  runtime_generation: data.generation,
                  workspace_id: data.pane.workspace_id,
                  pane_id: data.pane.pane_id,
                  read_at: message.sent_at,
                },
              ],
            }}
            onOpen={(_source, file) => openRanger(file)}
          />
        </div>
        <details>
          <summary>Terminal links</summary>
          {Object.entries(data.paths).map(([kind, path]) => (
            <button type="button" key={kind} onClick={() => terminalFile(path)}>
              {kind}:12
            </button>
          ))}
        </details>
        <WorldInspector
          conversation={conversation}
          target={target}
          floating
          terminalActive={false}
          onChange={(change) =>
            setConversation((current) => ({ ...current, ...change }))
          }
          onClose={() => {}}
          onTerminalPortalChange={() => {}}
          windowControls={
            options.window
              ? {
                  compact: innerWidth < 640,
                  maximized: true,
                  onMinimize() {},
                  onMaximize() {},
                  onClose() {},
                  onSnap() {},
                  onFit() {},
                  onFloat() {},
                }
              : undefined
          }
        />
      </fileViewer.Provider>
    );
  }
  const root = createRoot(host);
  root.render(<Fixture />);
  return {
    target,
    host,
    viewer,
    viewerStore,
    /** The room's host goes stale (true) or is current again (false). */
    setViewerHostStale: (stale: boolean) =>
      fileViewer.setSpaces([{ ...viewerSpace, stale }]),
    reads,
    resolves,
    initial,
    candidate,
    subject,
    observation,
    changeView: (view: "history" | "files" | "changes") => changeView(view),
    terminalFile,
    dispose: () => {
      root.unmount();
      host.remove();
      target.remove();
      fileViewer.dispose();
    },
  };
}

/** Testing-only preview: all calls terminate in synthetic data in this tab. */
export default function SourceLinksFixture() {
  useLayoutEffect(() => {
    const main = "/synthetic/demo";
    const paths = {
      linked: `${main}/.agents/worktrees/topic/main.ts`,
      ignored: `${main}/.agents/notes.ts`,
      sibling: "/synthetic/reference/main.ts",
      missing: "/synthetic/reference/missing.ts",
    };
    const pane = {
      workspace_id: "workspace",
      pane_id: "pane",
      terminal_id: "terminal",
      tab_id: "tab",
    };
    const observation: SourceLinksFixtureData["observation"] = {
      subject: {
        connectionId: "box",
        generation: 1,
        paneId: "pane",
        terminalId: "terminal",
        sessionFingerprint: null,
      },
      revision: "r1",
      state: "resolved",
      candidates: [
        {
          candidateId: "tree",
          canonicalRoot: main,
          gitCommonDir: `${main}/.git`,
          branch: "main",
          source: "foreground_cwd",
          evidence: {
            sourceRef: "Synthetic",
            observedAt: "2026-01-01T00:00:00Z",
            basis: "reported",
          },
        },
      ],
      selectedCandidateId: "tree",
      observedAt: "2026-01-01T00:00:00Z",
    };
    const fixture = mountSourceLinksFixture(
      { main, paths, pane, observation, generation: 1 },
      async (method, params) => {
        if (method === "agent_worktree.get") return observation;
        if (method === "file.list")
          return {
            workspace_id: "workspace",
            root: main,
            checkout_path: main,
            path: "",
            entries: [],
          };
        if (method !== "file.read")
          throw new Error("Unsupported synthetic operation");
        const path = String(params.path);
        const absolute = path.startsWith("/") ? path : `${main}/${path}`;
        if (absolute === paths.missing)
          throw new Error(`File not found: ${absolute}`);
        const kind = Object.entries(paths).find(
          ([, value]) => value === absolute,
        )?.[0];
        const fileRoot =
          kind === "linked"
            ? `${main}/.agents/worktrees/topic`
            : kind === "sibling"
              ? "/synthetic/reference"
              : main;
        return {
          workspace_id: "workspace",
          root: main,
          checkout_path: main,
          path,
          size: 900,
          mtime_ms: 0,
          binary: false,
          truncated: false,
          file_location: {
            root: fileRoot,
            label:
              kind === "linked"
                ? "topic"
                : kind === "sibling"
                  ? "reference"
                  : "demo",
            branch: kind === "linked" ? "topic" : "main",
          },
          text: Array.from({ length: 40 }, (_, i) =>
            kind
              ? `// ${kind} line ${i + 1}`
              : `const line${i + 1} = ${i + 1};`,
          ).join("\n"),
        };
      },
    );
    return fixture.dispose;
  }, []);
  return null;
}
