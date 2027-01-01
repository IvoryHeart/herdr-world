import { expect, mock, test } from "bun:test";

// #1975: the owner was reading a file in an agent window's Files when the
// agent's shell moved to another folder of the same repository; the preview
// was replaced by "Worktree changed" and "This file is no longer available
// to preview". An open file keeps showing, and refreshing, by its own path:
// the file viewer beside the agent window (#1988) holds it, while Changes
// follows the agent to its new folder.
if (process.env.INSPECTOR_KEPT_FILE_DOM_TEST !== "1") {
  test("a file opened from Files survives the agent moving to another folder", async () => {
    const child = Bun.spawn([process.execPath, "test", import.meta.path], {
      env: { ...process.env, INSPECTOR_KEPT_FILE_DOM_TEST: "1" },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (code) throw new Error(`${stdout}\n${stderr}`);
    expect(code).toBe(0);
  }, 20000);
} else {
  test("the file viewer keeps the open file by its own path when the agent's folder changes", async () => {
    const { Window } = await import("happy-dom");
    const browser = new Window({ url: "https://world.example.test" });
    for (const key of [
      "document",
      "navigator",
      "HTMLElement",
      "HTMLDivElement",
      "Element",
      "Node",
      "NodeFilter",
      "DOMParser",
      "MouseEvent",
      "localStorage",
      "sessionStorage",
      "ResizeObserver",
      "MutationObserver",
      "CustomEvent",
    ])
      Object.defineProperty(globalThis, key, {
        value: Reflect.get(browser, key),
        configurable: true,
        writable: true,
      });
    Object.assign(globalThis, {
      window: browser,
      IS_REACT_ACT_ENVIRONMENT: true,
    });
    const {
      act,
      createElement: h,
      forwardRef,
      Fragment,
      useContext,
      useEffect,
    } = await import("react");
    const { createRoot } = await import("react-dom/client");
    const realStore = await import("../store");
    const realClient = await import("../useConnectionClient");
    const { injectClock } = await import("../clock");
    const { FILE_VIEWER_REFRESH_MS } = await import(
      "./fileViewer/fileViewerRead"
    );
    type Observation =
      import("../../../shared/agentWorktree").AgentWorktreeObservation;
    type Client = import("../api").ConnectionClient;
    type Status = import("../api").ConnectionStatus;

    // The open file's re-read waits on this clock, run when the test says.
    let reread: (() => void) | undefined;
    const restoreClock = injectClock({
      setInterval: (callback, delay) => {
        if (delay === FILE_VIEWER_REFRESH_MS) {
          reread = callback;
          return -1;
        }
        return globalThis.setInterval(callback, delay) as unknown as number;
      },
    });

    const workspace = {
      workspace_id: "workspace",
      number: 1,
      cwd: "/project/root",
      label: "Example",
      focused: true,
      pane_count: 1,
      tab_count: 1,
      active_tab_id: "tab",
      agent_status: "working",
    };
    const pane = {
      pane_id: "pane",
      terminal_id: "terminal",
      workspace_id: "workspace",
      tab_id: "tab",
      agent: "claude",
      agent_status: "working",
      focused: true,
      revision: 1,
      foreground_cwd: "/project/root",
    };
    const snapshot = {
      ...realStore.store.get(),
      workspaces: [workspace],
      tabs: [
        {
          tab_id: "tab",
          workspace_id: "workspace",
          number: 1,
          label: "Example",
          focused: true,
          pane_count: 1,
          agent_status: "working",
        },
      ],
      panes: [pane],
      status: "connected" as Status,
      catalogueReady: true,
    };
    mock.module("../store", () => ({
      ...realStore,
      useStoreSelector: (selector: (value: typeof snapshot) => unknown) =>
        selector(snapshot),
    }));

    const subject = {
      connectionId: "alpha",
      generation: 7,
      paneId: "pane",
      terminalId: "terminal",
      sessionFingerprint: "a".repeat(64),
    };
    // Where the agent works: a test step moves it.
    let folder = "/project/root";
    const observation = (): Observation => ({
      subject,
      revision: `revision:${folder}`,
      observedAt: "2026-01-01T00:00:00Z",
      state: "resolved",
      selectedCandidateId: folder,
      candidates: [
        {
          candidateId: folder,
          canonicalRoot: folder,
          gitCommonDir: "/project/root/.git",
          gitIdentity: folder,
          branch: "main",
          source: "foreground_cwd",
          evidence: {
            sourceRef: "Synthetic observation",
            observedAt: "2026-01-01T00:00:00Z",
            basis: "reported",
          },
        },
      ],
    });
    let text = "# Notes\n";
    const preview = (path: string) => ({
      path,
      root: "/project/root",
      size: text.length,
      mtime_ms: text.length,
      text,
      binary: false,
      truncated: false,
    });
    const reads: Record<string, unknown>[] = [];
    const base: Client = {
      connectionId: "alpha",
      generation: 1,
      serverRuntimeGeneration: 7,
      isCurrent: () => true,
      acceptsServerGeneration: (value) => value === 7,
      async call(method, params) {
        if (method === "agent_worktree.get") return observation();
        if (method === "file.read") {
          reads.push(params ?? {});
          return preview(String(params?.path));
        }
        return {};
      },
    };
    mock.module("../useConnectionClient", () => ({
      ...realClient,
      useConnectionClient: () => base,
    }));
    mock.module("../components/AgentChat", () => ({
      AgentChat: () =>
        h("textarea", { "aria-label": "Message", className: "chat-message" }),
    }));
    mock.module("../components/AgentIcon", () => ({ AgentIcon: () => null }));
    // The owner opens notes.md from the Files tree once.
    let opened = false;
    mock.module("../components/FileExplorerDialog", () => ({
      FileExplorerPanel: ({
        onOpenFile,
      }: {
        onOpenFile(path: string, options: object): void;
      }) => {
        const client = useContext(realClient.ResourceConnectionClientContext);
        useEffect(() => {
          if (opened || !client?.agentWorktree) return;
          opened = true;
          onOpenFile("notes.md", {});
        }, [client, onOpenFile]);
        return h("div", { className: "files-listing" });
      },
    }));
    // The preview's own rendering is not under test: its text stands in.
    mock.module("../components/LazyFilePreviewContent", () => ({
      InspectorFilePreview: ({
        preview,
        error,
      }: {
        preview: { text?: string } | null;
        error: string | null;
      }) => h("pre", { className: "preview-text" }, preview?.text ?? error),
      FilePreviewLoading: () => null,
    }));
    // Changes records the worktree its reads are bound to.
    const changesWorktrees: (string | undefined)[] = [];
    mock.module("../components/DiffViewerPanel", () => ({
      DiffViewerPanel: forwardRef(() => {
        const client = useContext(realClient.ResourceConnectionClientContext);
        changesWorktrees.push(client?.agentWorktree?.candidateId);
        return null;
      }),
    }));

    const Inspector = (await import("./WorldInspectorConversation")).default;
    const { FileViewerPaneView } = await import(
      "./fileViewer/FileViewerWindows"
    );
    const { useFileViewerState, useFileViewerStore } = await import(
      "./fileViewer/fileViewerState"
    );
    // The agent window with its file viewer, as World shows them together.
    const spaces = [
      {
        connectionId: "alpha",
        nativeId: "workspace",
        generation: 7,
        label: "Example",
      },
    ];
    function View(props: Parameters<typeof Inspector>[0]) {
      const store = useFileViewerStore();
      const { panes } = useFileViewerState(store);
      return h(
        Fragment,
        null,
        h(Inspector, props),
        ...panes.map((pane) =>
          h(FileViewerPaneView, { key: pane.key, pane, spaces, store }),
        ),
      );
    }
    const host = document.createElement("div");
    const target = document.createElement("div");
    document.body.append(host, target);
    const root = createRoot(host);
    const props = {
      conversation: {
        nodeId: "node",
        resourceIdentity: "synthetic-resource",
        hostLabel: "Example host",
        spaceLabel: "Example space",
        connectionId: "alpha",
        runtimeGeneration: 7,
        workspaceId: "workspace",
        paneId: "pane",
        terminalId: "terminal",
        tabId: "tab",
        agentSessionFingerprint: subject.sessionFingerprint,
        view: "files" as const,
        availableViews: ["history", "files", "changes", "terminal"] as const,
        dock: "right" as const,
        size: 400,
        expanded: false,
        label: "Example",
        context: {
          kind: "agent" as const,
          label: "Example",
          agent: "claude",
          stateLabel: "Working",
          locationLabel: "Example",
        },
      },
      target,
      floating: true,
      terminalActive: false,
      onChange() {},
      onClose() {},
      onResourceFocus() {},
      onTerminalPortalChange() {},
    } as unknown as Parameters<typeof Inspector>[0];
    const shown = () =>
      document.querySelector(".preview-text")?.textContent ?? "";
    const tabs = () =>
      [...document.querySelectorAll('.file-viewer [role="tab"]')].map((tab) =>
        tab.getAttribute("aria-label"),
      );
    // Zero-delay yields until the page shows what the step expects.
    const until = async (ready: () => boolean) => {
      for (let turn = 0; turn < 200 && !ready(); turn += 1)
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 0));
        });
      expect(ready()).toBe(true);
    };
    try {
      await act(async () => root.render(h(View, props)));
      await until(() => shown() === "# Notes\n");
      expect(tabs()).toEqual(["/project/root/notes.md"]);
      expect(changesWorktrees.at(-1)).toBe("/project/root");

      // The agent's shell moves to another folder of the same repository.
      folder = "/project/other";
      pane.foreground_cwd = folder;
      await act(async () => root.render(h(View, { ...props })));
      // Changes reads the agent's new worktree.
      await until(() => changesWorktrees.at(-1) === "/project/other");
      // The file is still on screen, and nothing held it inert.
      expect(shown()).toBe("# Notes\n");
      expect(tabs()).toEqual(["/project/root/notes.md"]);
      expect(document.body.textContent).not.toContain(
        "no longer available to preview",
      );
      expect(
        document.querySelector(".preview-text")?.closest("[inert]"),
      ).toBeNull();

      // It refreshes by its own path: read in its folder, not the new one.
      text = "# Notes, updated\n";
      const before = reads.length;
      await act(async () => reread!());
      await until(() => shown() === "# Notes, updated\n");
      expect(reads.slice(before)).toEqual([
        { workspace_id: "workspace", path: "/project/root/notes.md" },
      ]);
    } finally {
      await act(async () => root.unmount());
      restoreClock();
      await browser.happyDOM.close();
    }
  }, 15000);
}
