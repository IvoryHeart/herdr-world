import { expect, mock, test } from "bun:test";

test("Chat source links navigate through the admitted Inspector binding", async () => {
  if (process.env.SOURCE_FILE_DOM_TEST !== "1") {
    const child = Bun.spawn([process.execPath, "test", import.meta.path], {
      env: { ...process.env, SOURCE_FILE_DOM_TEST: "1" },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [out, err, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (code) throw new Error(`${out}\n${err}`);
    expect(code).toBe(0);
    return;
  }
  const { Window } = await import("happy-dom");
  const browser = new Window({ url: "https://world.example.test" });
  for (const key of [
    "document",
    "navigator",
    "HTMLElement",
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
    });
  Object.assign(globalThis, {
    window: browser,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const {
    createElement: h,
    act,
    useContext,
    forwardRef,
  } = await import("react");
  const { SourceFileLinkContext } = await import("./sourceFileLinks");
  const { createRoot } = await import("react-dom/client");
  const { MarkdownPreview } = await import("./components/markdown");
  const { InspectorSourceFiles } = await import(
    "./components/InspectorSourceFiles"
  );
  const { agentWorktreeClient } = await import("./agentWorktreeClient");
  type Selection =
    import("./components/FilePreviewContent").ActiveFilePreviewSelection;
  type View = import("./useAgentWorktree").AgentWorktreeView;
  const target = {
    subject: {
      connectionId: "alpha",
      generation: 7,
      paneId: "pane",
      sessionFingerprint: "session",
    },
    candidateId: "root",
    revision: "r1",
  };
  const selected = {
    candidateId: "root",
    canonicalRoot: "/project/demo",
    gitCommonDir: "/project/demo/.git",
    branch: "topic",
    source: "session_cwd" as const,
    evidence: {
      sourceRef: "Synthetic",
      observedAt: "2026-01-01T00:00:00Z",
      basis: "reported" as const,
    },
  };
  let online = true;
  let pending: ReturnType<
    typeof Promise.withResolvers<import("./types").FilePreview>
  > | null = null;
  const calls: Record<string, unknown>[] = [];
  // Existence checks (#1875) are recorded apart from the reads they choose.
  const resolves: Record<string, unknown>[] = [];
  let exists: (path: string) => boolean = () => true;
  const base: import("./api").ConnectionClient = {
    connectionId: "alpha",
    generation: 1,
    serverRuntimeGeneration: 7,
    isCurrent: () => online,
    acceptsServerGeneration: (value) => value === 7,
    async call(method, params) {
      if (method === "file.resolve") {
        resolves.push({ ...params });
        if (resolveFails) throw new Error("host busy");
        const paths = (params?.paths ?? []) as string[];
        return {
          workspace_id: "workspace",
          files: paths
            .filter((path) => exists(path))
            .map((path) => ({ candidate: path, path })),
        };
      }
      calls.push({ method, ...params });
      return pending
        ? pending.promise
        : {
            workspace_id: "workspace",
            path: params?.path,
            root: "/project/demo",
            text: "line one\nline two",
            size: 17,
            mtime_ms: 0,
            binary: false,
            truncated: false,
          };
    },
  };
  let view: View = {
    selected,
    target,
    observation: null,
    loading: false,
    refresh() {},
    select() {},
  };
  let client = agentWorktreeClient(base, target);
  let selection: Selection | null = null;
  let opens = 0;
  const previewRequestRef = { current: 0 };
  let messageCwd: string | undefined = "/project/demo";
  let resolveFails = false;
  let surface: import("react").ReactNode = null;
  let navigate: ((href: string, cwd?: string) => void) | null = null;
  function Probe() {
    navigate = useContext(SourceFileLinkContext);
    return null;
  }
  const node = document.createElement("div");
  document.body.append(node);
  const root = createRoot(node);
  const render = async () =>
    act(async () =>
      root.render(
        h(InspectorSourceFiles, {
          source: {
            client,
            worktree: view,
            paneId: "pane",
            sessionFingerprint: "session",
            workspaceId: "workspace",
            previewRequestRef,
            hostClient: base,
            onSelection: (value) => {
              selection = value;
            },
            onOpen: () => {
              opens++;
            },
          },
          children: surface ?? [
            h(Probe, { key: "probe" }),
            h(MarkdownPreview, {
              key: "markdown",
              sourceCwd: messageCwd,
              text: "[source](/project/demo/src/main.ts:12) [relative](src/other.ts#L2) [outside](/project/other/main.ts:8) [web](https://example.test/guide) [bare](main.ts:9) [drive](C:/project/demo/main.ts:9) [unsafe](javascript:alert(1)) [remote](file://other.example.test/project/demo/main.ts)\n\n`/project/demo/src/inline.ts:3`\n\n/project/demo/src/plain.ts:4\n\n`main.ts:12` and README.md, root.ts:9 and `/project/demo/src/a b.ts:12`. [escaped](src/C%23.ts#L12). [custom](schema.custom#L4). HTTP/1.1 and 3.12/3.13 stay prose. e.g. i.e. example.com Node.js Next.js v2.x stay prose too. `process.env` and `client.generation`.\n\n`bun test web/src/sourceFileLinks.test.ts`\n\n`bun run test web/src/foo.test.ts`\n\n`rg -n foo web/src/a.ts`\n\n`src/a.ts:12 src/b.ts:24`\n\n`web/src/my file.ts:3`\n\n`web/src/my.test file.ts:3`\n\n`./my file.ts:3`\n\n`src/a.ts src/b.ts`\n\n`src/a.ts:12, src/b.ts:24`\n\n`src/a.ts main.ts:24`\n\n`web/src/a.ts, web/src/b.ts`\n\n`web/src/a.ts:3, web/src/b.ts:9`\n\n`src/a.ts:12,src/b.ts:24`\n\n`src/a.ts,src/b.ts`\n\n`src/a.ts:12; src/b.ts:24`\n\n`src/a.ts and main.ts:24`\n\n`./node_modules/.bin/tsc main.ts`\n\n`./.venv/bin/python main.py`\n\n`/usr/bin/tsc main.ts`\n\n`./scripts/check.sh main.ts`\n\n`./bin/tsc main.ts`\n\n`/opt/toolchain/bin/tsc main.ts`\n\n`/opt/homebrew/bin/node main.ts`\n\n`~/.local/bin/tool main.ts`\n\n`~/.cargo/bin/tool src/main.rs`\n\n`./bin/dev main.ts`\n\n`bin/dev main.ts`\n\n`./sbin/tool main.ts`\n\n`./.venv/Scripts/python.exe main.py`\n\n`bin/source/my file.ts:3`\n\n[bin filename](<bin/my file.ts:3>)\n\n[src comma](<src/my, file.ts:3>)\n\n`src/my file.ts:3, src/b.ts:9`\n\n`bun test src/a.ts:12,src/b.ts:24`\n\n`src/my, file.ts:3`\n\n`/project/demo/src/a,b.ts:3`\n\n[ambiguous comma](<src/my.ts, file.ts:3>)\n\n```\n/project/demo/do-not-link.ts:5\n```",
            }),
          ],
        }),
      ),
    );
  const click = async (text: string) => {
    const anchor = [...node.querySelectorAll("a")].find(
      (item) => item.textContent === text,
    )!;
    expect(anchor).toBeDefined();
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    await act(async () => {
      anchor.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
  };
  // A link that cannot open says why in Files; Chat itself shows no notice.
  const failed = (reason: string) => {
    expect(selection).toMatchObject({ unopened: true, loading: false });
    expect(selection?.error).toContain(reason);
    expect(node.querySelector("[role=alert]")).toBeNull();
  };
  try {
    await render();
    await click("source");
    expect(opens).toBe(1);
    expect(selection).toMatchObject({
      entry: { path: "src/main.ts" },
      line: 12,
      loading: false,
    });
    expect(calls[0]).toMatchObject({
      method: "file.read",
      workspace_id: "workspace",
      path: "src/main.ts",
      agent_worktree: target,
    });
    await click("relative");
    expect(selection).toMatchObject({
      line: 2,
      entry: { path: "src/other.ts" },
    });
    messageCwd = "/project/demo/older";
    await render();
    await click("bare");
    expect(selection).toMatchObject({
      entry: { path: "older/main.ts" },
      line: 9,
    });
    messageCwd = "/project/another-worktree";
    await render();
    await click("bare");
    expect(selection).toMatchObject({
      entry: { path: "/project/another-worktree/main.ts" },
      line: 9,
    });
    expect(calls.at(-1)).toMatchObject({
      path: "/project/another-worktree/main.ts",
      agent_worktree: target,
    });
    expect(node.querySelector("[role=alert]")).toBeNull();
    const beforeUnresolved = calls.length;
    messageCwd = undefined;
    await render();
    // #1981: with no recorded folder a relative path is plain text with the
    // reason on hover; the provider still refuses one if asked directly.
    const bare = [...node.querySelectorAll(".source-file-refused")].find(
      (item) => item.textContent === "bare",
    );
    expect(bare?.getAttribute("title")).toContain("published no folder");
    expect(
      [...node.querySelectorAll("a")].some(
        (item) => item.textContent === "bare",
      ),
    ).toBe(false);
    await act(async () => navigate?.("main.ts:9"));
    expect(calls.length).toBe(beforeUnresolved);
    failed("does not record");
    messageCwd = "/project/demo";
    await render();
    const { ChatBubble } = await import("./components/HistoryChatBubbles");
    const { AgentMessageContent } = await import(
      "./components/AgentMessageContent"
    );
    const { AgentLatestMessage } = await import("./world/AgentHoverCard");
    const entry = {
      id: "historical",
      role: "assistant" as const,
      kind: "message" as const,
      text: "[Historical source](main.ts:9)",
      sent_at: "2026-01-01T00:00:00Z",
      cwd: "/project/older/src",
    };
    const speech = { supported: false, state: null, toggle() {} };
    const bubbleProps = {
      entry,
      sequence: 1,
      highlighted: false,
      speech,
      onOpen() {},
    };
    const conversation = {
      conversation_version: 1 as const,
      pane_id: "pane",
      agent: "codex",
      agent_status: "idle",
      session_binding: "reported" as const,
      session_fingerprint: "session",
      session_label: "Synthetic",
      status: "ok" as const,
      unavailable: null,
      latest: entry,
    };
    // Desk/Board Chat, expanded history, and the common Town/Board peek body
    // must all forward exactly the same historical folder to navigation.
    for (const content of [
      h(ChatBubble, bubbleProps),
      h(AgentMessageContent, { message: entry, onClose() {} }),
      h(AgentLatestMessage, { conversation }),
    ]) {
      surface = content;
      await render();
      await click("Historical source");
      expect(selection).toMatchObject({
        entry: { path: "/project/older/src/main.ts" },
        line: 9,
      });
      expect(calls.at(-1)).toMatchObject({
        path: "/project/older/src/main.ts",
        agent_worktree: target,
      });
      expect(node.querySelector("[role=alert]")).toBeNull();
    }
    surface = h(ChatBubble, bubbleProps);
    await render();
    surface = h(ChatBubble, {
      ...bubbleProps,
      entry: { ...entry, cwd: "/project/demo/revised" },
    });
    await render();
    await click("Historical source");
    expect(selection).toMatchObject({
      entry: { path: "revised/main.ts" },
      line: 9,
    });
    // #1981: a relative path opens only under the folder recorded with the
    // message, the one its hover named; never the repository root or the
    // agent's starting folder, even when a same-named file exists there.
    const deep = "/project/demo/.agents/notes/cli-design";
    const design = ".agents/notes/cli-design/design.md";
    exists = (path) => path === ".git" || path === design;
    let checks = resolves.length;
    let reads = calls.length;
    await act(async () => navigate?.(design, deep));
    failed(`File not found: ${design}`);
    expect(calls.length).toBe(reads);
    // Bounded, read-only and on the bound connection: one batch holding the
    // one admitted target.
    const asked = resolves.slice(checks);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({
      workspace_id: "workspace",
      agent_worktree: target,
      paths: [`.agents/notes/cli-design/${design}`],
    });
    exists = (path) =>
      path === ".git" ||
      path === "notes.md" ||
      path === "/project/start/notes.md";
    await act(async () => navigate?.("notes.md:4", "/project/demo/src"));
    failed("File not found: notes.md");
    expect(calls.length).toBe(reads);
    // The recorded folder's own file opens at its line.
    exists = (path) => path === "src/notes.md";
    await act(async () => navigate?.("notes.md:4", "/project/demo/src"));
    expect(selection).toMatchObject({
      entry: { path: "src/notes.md" },
      line: 4,
      loading: false,
      error: null,
    });
    expect(calls.at(-1)).toMatchObject({ path: "src/notes.md" });
    // Nothing exists: a clear "not found", and no read of a missing file.
    exists = () => false;
    reads = calls.length;
    await act(async () => navigate?.("missing.md", "/project/demo/src"));
    failed("File not found: missing.md");
    // Only the first line names the path that Files shows and Copy writes.
    expect((selection as Selection | null)?.error?.split("\n")[0]).toBe(
      "File not found: missing.md",
    );
    expect((selection as Selection | null)?.error).toContain("src/missing.md");
    expect((selection as Selection | null)?.error).not.toContain(
      "/project/start/missing.md",
    );
    expect(calls.length).toBe(reads);
    // An existence check that cannot run opens the recorded folder's file.
    resolveFails = true;
    checks = resolves.length;
    await act(async () => navigate?.("main.ts", "/project/demo/src"));
    expect(resolves.length).toBeGreaterThan(checks);
    expect(selection).toMatchObject({ entry: { path: "src/main.ts" } });
    expect(calls.at(-1)).toMatchObject({ path: "src/main.ts" });
    resolveFails = false;
    exists = () => true;
    surface = null;
    await render();
    await click("/project/demo/src/inline.ts:3");
    expect(selection).toMatchObject({
      line: 3,
      entry: { path: "src/inline.ts" },
    });
    await click("/project/demo/src/plain.ts:4");
    expect(selection).toMatchObject({
      line: 4,
      entry: { path: "src/plain.ts" },
    });
    expect(node.querySelector("pre a")).toBeNull();
    await click("bare");
    expect(selection).toMatchObject({ line: 9, entry: { path: "main.ts" } });
    for (const [label, path, line] of [
      ["main.ts:12", "main.ts", 12],
      ["README.md", "README.md", undefined],
      ["root.ts:9", "root.ts", 9],
      ["/project/demo/src/a b.ts:12", "src/a b.ts", 12],
      ["escaped", "src/C#.ts", 12],
    ] as const) {
      await click(label);
      expect(selection).toMatchObject({ entry: { path }, line });
    }
    for (const prose of ["HTTP/1.1", "3.12/3.13"]) {
      expect(
        [...node.querySelectorAll("[data-source-file]")].some(
          (a) => a.textContent === prose,
        ),
      ).toBe(false);
    }
    for (const [label, path, line] of [
      [
        "web/src/sourceFileLinks.test.ts",
        "web/src/sourceFileLinks.test.ts",
        undefined,
      ],
      ["web/src/foo.test.ts", "web/src/foo.test.ts", undefined],
      ["web/src/a.ts", "web/src/a.ts", undefined],
      ["src/a.ts:12", "src/a.ts", 12],
      ["src/b.ts:24", "src/b.ts", 24],
      ["web/src/my file.ts:3", "web/src/my file.ts", 3],
      ["web/src/my.test file.ts:3", "web/src/my.test file.ts", 3],
      ["./my file.ts:3", "my file.ts", 3],
      ["custom", "schema.custom", 4],
      ["src/a.ts", "src/a.ts", undefined],
      ["src/b.ts", "src/b.ts", undefined],
    ] as const) {
      await click(label);
      expect(selection).toMatchObject({ entry: { path }, line });
    }
    for (const prose of [
      "e.g",
      "i.e",
      "example.com",
      "Node.js",
      "Next.js",
      "v2.x",
      "process.env",
      "client.generation",
      "bun test web/src/sourceFileLinks.test.ts",
      "bun run test web/src/foo.test.ts",
      "rg -n foo web/src/a.ts",
      "src/a.ts:12 src/b.ts:24",
      "src/a.ts src/b.ts",
    ]) {
      expect(
        [...node.querySelectorAll("[data-source-file]")].some(
          (a) => a.textContent === prose,
        ),
      ).toBe(false);
    }
    const listAndCommandCases = [
      {
        input: "src/a.ts:12, src/b.ts:24",
        targets: [
          ["src/a.ts:12", "src/a.ts", 12],
          ["src/b.ts:24", "src/b.ts", 24],
        ],
      },
      {
        input: "src/a.ts main.ts:24",
        targets: [
          ["src/a.ts", "src/a.ts", null],
          ["main.ts:24", "main.ts", 24],
        ],
      },
      {
        input: "web/src/a.ts, web/src/b.ts",
        targets: [
          ["web/src/a.ts", "web/src/a.ts", null],
          ["web/src/b.ts", "web/src/b.ts", null],
        ],
      },
      {
        input: "web/src/a.ts:3, web/src/b.ts:9",
        targets: [
          ["web/src/a.ts:3", "web/src/a.ts", 3],
          ["web/src/b.ts:9", "web/src/b.ts", 9],
        ],
      },
      {
        input: "src/a.ts:12,src/b.ts:24",
        targets: [
          ["src/a.ts:12", "src/a.ts", 12],
          ["src/b.ts:24", "src/b.ts", 24],
        ],
      },
      {
        input: "src/a.ts,src/b.ts",
        targets: [
          ["src/a.ts", "src/a.ts", null],
          ["src/b.ts", "src/b.ts", null],
        ],
      },
      {
        input: "src/a.ts:12; src/b.ts:24",
        targets: [
          ["src/a.ts:12", "src/a.ts", 12],
          ["src/b.ts:24", "src/b.ts", 24],
        ],
      },
      {
        input: "src/a.ts and main.ts:24",
        targets: [
          ["src/a.ts", "src/a.ts", null],
          ["main.ts:24", "main.ts", 24],
        ],
      },
      {
        input: "./node_modules/.bin/tsc main.ts",
        targets: [["main.ts", "main.ts", null]],
        command: true,
      },
      {
        input: "./.venv/bin/python main.py",
        targets: [["main.py", "main.py", null]],
        command: true,
      },
      {
        input: "/usr/bin/tsc main.ts",
        targets: [["main.ts", "main.ts", null]],
        command: true,
      },
      {
        input: "./scripts/check.sh main.ts",
        targets: [
          ["./scripts/check.sh", "scripts/check.sh", null],
          ["main.ts", "main.ts", null],
        ],
        command: true,
      },
      {
        input: "src/my file.ts:3, src/b.ts:9",
        targets: [
          ["src/my file.ts:3", "src/my file.ts", 3],
          ["src/b.ts:9", "src/b.ts", 9],
        ],
      },
      {
        input: "bun test src/a.ts:12,src/b.ts:24",
        targets: [
          ["src/a.ts:12", "src/a.ts", 12],
          ["src/b.ts:24", "src/b.ts", 24],
        ],
        command: true,
      },
      {
        input: "./bin/tsc main.ts",
        targets: [["main.ts", "main.ts", null]],
        command: true,
      },
      {
        input: "/opt/toolchain/bin/tsc main.ts",
        targets: [["main.ts", "main.ts", null]],
        command: true,
      },
      {
        input: "/opt/homebrew/bin/node main.ts",
        targets: [["main.ts", "main.ts", null]],
        command: true,
      },
      {
        input: "~/.local/bin/tool main.ts",
        targets: [["main.ts", "main.ts", null]],
        command: true,
      },
      {
        input: "~/.cargo/bin/tool src/main.rs",
        targets: [["src/main.rs", "src/main.rs", null]],
        command: true,
      },
      {
        input: "./bin/dev main.ts",
        targets: [["main.ts", "main.ts", null]],
        command: true,
      },
      {
        input: "bin/dev main.ts",
        targets: [["main.ts", "main.ts", null]],
        command: true,
      },
      {
        input: "./sbin/tool main.ts",
        targets: [["main.ts", "main.ts", null]],
        command: true,
      },
      {
        input: "./.venv/Scripts/python.exe main.py",
        targets: [["main.py", "main.py", null]],
        command: true,
      },
    ] as const;
    for (const scenario of listAndCommandCases) {
      const code = [...node.querySelectorAll("code")].find(
        (item) => item.textContent === scenario.input,
      );
      expect(code).toBeDefined();
      const links = [
        ...code!.querySelectorAll<HTMLAnchorElement>("a[data-source-file]"),
      ];
      expect(
        links.some(
          (anchor) =>
            anchor.getAttribute("data-source-file") === scenario.input,
        ),
      ).toBe(false);
      if (!("command" in scenario))
        expect(links.length).toBe(scenario.targets.length);
      for (const [label, path, line] of scenario.targets) {
        const anchor = links.find((item) => item.textContent === label);
        expect(anchor).toBeDefined();
        const event = new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
        });
        await act(async () => {
          anchor!.dispatchEvent(event);
        });
        expect(event.defaultPrevented).toBe(true);
        expect(selection).toMatchObject({
          entry: { path },
          line: line ?? undefined,
        });
      }
    }
    for (const [label, path] of [
      ["src/my, file.ts:3", "src/my, file.ts"],
      ["/project/demo/src/a,b.ts:3", "src/a,b.ts"],
      ["ambiguous comma", "src/my.ts, file.ts"],
      ["bin/source/my file.ts:3", "bin/source/my file.ts"],
      ["bin filename", "bin/my file.ts"],
    ] as const) {
      await click(label);
      expect(selection).toMatchObject({ entry: { path }, line: 3 });
    }
    await click("src comma");
    expect(selection).toMatchObject({
      entry: { path: "src/my, file.ts" },
      line: 3,
    });
    for (const label of ["unsafe", "remote"]) {
      expect(
        [...node.querySelectorAll("a")]
          .find((a) => a.textContent === label)
          ?.hasAttribute("href"),
      ).toBe(false);
    }
    const web = [...node.querySelectorAll("a")].find(
      (a) => a.textContent === "web",
    )!;
    expect(web.getAttribute("href")).toBe("https://example.test/guide");
    expect(web.getAttribute("target")).toBe("_blank");
    await click("outside");
    expect(selection).toMatchObject({
      entry: { path: "/project/other/main.ts" },
      line: 8,
      loading: false,
    });
    expect(calls[calls.length - 1]).toMatchObject({
      method: "file.read",
      path: "/project/other/main.ts",
      agent_worktree: target,
    });
    const before = calls.length;
    const opensBefore = opens;
    await act(async () => navigate?.("../../../escape.ts:3", messageCwd));
    failed("relative root");
    expect(opens).toBe(opensBefore + 1);
    expect(calls.length).toBe(before);
    view = { ...view, target: null };
    await render();
    await click("source");
    failed("being read again");
    expect(calls.length).toBe(before);
    // Evidence read, no worktree: the link opens on the host's Files rules,
    // through the same connection without a binding (#1790).
    const bound = view;
    view = {
      ...view,
      selected: null,
      target: null,
      observation: {
        subject: target.subject,
        revision: "r2",
        state: "unavailable",
        candidates: [],
        selectedCandidateId: null,
        observedAt: "2026-01-01T00:00:00Z",
      } as unknown as View["observation"],
    };
    await render();
    await click("source");
    expect(selection).toMatchObject({
      entry: { path: "/project/demo/src/main.ts" },
      line: 12,
      host: true,
      loading: false,
      error: null,
    });
    expect(calls.at(-1)).toMatchObject({
      method: "file.read",
      path: "/project/demo/src/main.ts",
    });
    expect(calls.at(-1)).not.toHaveProperty("agent_worktree");
    view = bound;
    await render();
    const afterHost = calls.length;
    for (const mismatch of [
      { connectionId: "beta" },
      { generation: 8 },
      { paneId: "other" },
      { sessionFingerprint: "other" },
    ]) {
      view = {
        ...view,
        target: { ...target, subject: { ...target.subject, ...mismatch } },
      };
      await render();
      await click("source");
      failed("unavailable for the current agent");
      expect(calls.length).toBe(afterHost);
    }
    view = { ...view, target };
    await render();
    online = false;
    await click("source");
    expect(calls.length).toBe(afterHost);
    failed("host or worktree changed");
    online = true;
    client = agentWorktreeClient({ ...base, generation: 2 }, target);
    await render();
    expect(node.querySelector("[role=alert]")).toBeNull();
    pending = Promise.withResolvers();
    await click("source");
    const equivalentRead = pending;
    view = {
      ...view,
      target: structuredClone(view.target),
      selected: structuredClone(view.selected),
      observation: structuredClone(view.observation),
    };
    client = agentWorktreeClient(
      { ...base, generation: 2 },
      structuredClone(target),
    );
    await render();
    await act(async () =>
      equivalentRead.resolve({
        workspace_id: "workspace",
        root: "/project/demo",
        checkout_path: "/project/demo",
        path: "src/main.ts",
        text: "CURRENT ROOT CONTENT",
        size: 20,
        mtime_ms: 0,
        binary: false,
        truncated: false,
      }),
    );
    expect(selection).toMatchObject({
      loading: false,
      line: 12,
      preview: { text: "CURRENT ROOT CONTENT" },
    });
    pending = Promise.withResolvers();
    await click("source");
    expect(selection).toMatchObject({ loading: true });
    const retired = navigate as ((href: string) => void) | null;
    const replacement = {
      ...target,
      revision: "r2",
      candidateId: "replacement",
    };
    view = {
      ...view,
      target: replacement,
      selected: { ...selected, candidateId: "replacement" },
    };
    client = agentWorktreeClient(base, replacement);
    await render();
    await act(async () =>
      pending!.resolve({
        workspace_id: "workspace",
        path: "src/main.ts",
        root: "/project/demo",
        checkout_path: "/project/demo",
        text: "OLD ROOT CONTENT",
        size: 16,
        mtime_ms: 0,
        binary: false,
        truncated: false,
      }),
    );
    expect((selection as Selection | null)?.preview?.text).not.toBe(
      "OLD ROOT CONTENT",
    );
    const afterReplacement = calls.length;
    await act(async () => retired?.("/project/demo/src/main.ts:12"));
    expect(calls.length).toBe(afterReplacement);
    const { RangerAnswer } = await import("./components/RangerSourceFiles");
    const rangerOpens: unknown[] = [];
    const source = {
      id: "first",
      title: "First source",
      kind: "history" as const,
      connection_id: "alpha",
      runtime_generation: 7,
      workspace_id: "workspace",
      read_at: "2026-01-01T00:00:00Z",
    };
    const renderRanger = async (
      sources: import("../../shared/assistant").AssistantSource[],
    ) =>
      act(async () =>
        root.render(
          h(RangerAnswer, {
            message: {
              text: "[source](/project/reference/main.ts:12)",
              sources,
            },
            onOpen: (origin, file) => rangerOpens.push({ origin, file }),
          }),
        ),
      );
    await renderRanger([source]);
    await click("source");
    expect(rangerOpens).toEqual([
      {
        origin: source,
        file: { path: "/project/reference/main.ts", line: 12 },
      },
    ]);
    await renderRanger([]);
    await click("source");
    expect(node.textContent).toContain("did not attach a file source");
    expect(rangerOpens.length).toBe(1);
    const other = {
      ...source,
      id: "second",
      title: "Second source",
      connection_id: "beta",
      runtime_generation: 9,
    };
    await renderRanger([source, other]);
    await click("source");
    expect(node.textContent).toContain("Choose the source");
    expect(rangerOpens.length).toBe(1);
    await act(async () =>
      [...node.querySelectorAll("button")]
        .find((button) => button.textContent?.includes("Second source"))!
        .click(),
    );
    expect(rangerOpens[1]).toEqual({
      origin: other,
      file: { path: "/project/reference/main.ts", line: 12 },
    });
    // #1981: a Ranger source names a workspace, not a folder the agent
    // published, so a relative path stays plain text and never opens there.
    await act(async () =>
      root.render(
        h(RangerAnswer, {
          message: { text: "[relative](notes.md:4)", sources: [source] },
          onOpen: (origin, file) => rangerOpens.push({ origin, file }),
        }),
      ),
    );
    expect(
      [...node.querySelectorAll("a")].some(
        (item) => item.textContent === "relative",
      ),
    ).toBe(false);
    expect(
      node.querySelector(".source-file-refused")?.getAttribute("title"),
    ).toContain("published no folder");
    expect(rangerOpens.length).toBe(2);
    mock.module("./components/AgentChat", () => ({
      AgentChat: () =>
        h(
          "div",
          null,
          h(Probe),
          h(MarkdownPreview, {
            text: "[source](/project/demo/src/main.ts:12)",
          }),
        ),
    }));
    const { InspectorChat } = await import("./components/InspectorChat");
    await act(async () =>
      root.render(
        h(InspectorChat, {
          pane: {
            pane_id: "pane",
            terminal_id: "terminal",
            workspace_id: "workspace",
            tab_id: "tab",
            focused: true,
            agent: "claude",
            agent_status: "idle",
            revision: 1,
          },
          active: false,
          onClose() {},
          sourceFiles: {
            client,
            worktree: undefined,
            paneId: "pane",
            workspaceId: "workspace",
            previewRequestRef,
            onOpen() {
              opens++;
            },
            onSelection(value) {
              selection = value;
            },
          },
        }),
      ),
    );
    expect(navigate).not.toBeNull();
    expect(node.querySelector("[data-source-file]")).not.toBeNull();
    expect(node.querySelector("[role=alert]")).toBeNull();
    pending = null;
    await click("source");
    expect(selection).toMatchObject({
      entry: { path: "/project/demo/src/main.ts" },
      line: 12,
      loading: false,
    });
    mock.module("./components/AgentIcon", () => ({ AgentIcon: () => null }));
    mock.module("./components/FileExplorerDialog", () => ({
      FileExplorerPanel: () => null,
    }));
    mock.module("./components/DiffViewerPanel", () => ({
      DiffViewerPanel: forwardRef(() => null),
    }));
    const { WorkspaceInspectorHost } = await import(
      "./components/WorkspaceInspectorHost"
    );
    const empty = { entry: null, preview: null, loading: false, error: null };
    const noop = () => {};
    await act(async () =>
      root.render(
        h(WorkspaceInspectorHost, {
          state: {
            scope: {
              kind: "workspace",
              connectionId: "alpha",
              workspaceId: "workspace",
            },
            open: true,
            view: "history",
            dock: "right",
            size: 520,
            expanded: false,
          },
          visible: true,
          workspace: {
            workspace_id: "workspace",
            number: 1,
            label: "Example",
            focused: true,
            pane_count: 1,
            tab_count: 1,
            agent_status: "idle",
          },
          historyPane: {
            pane_id: "pane",
            terminal_id: "terminal",
            workspace_id: "workspace",
            tab_id: "tab",
            focused: true,
            agent: "claude",
            agent_status: "idle",
            revision: 1,
          },
          fileSelection: empty,
          previewRequestRef,
          diffSelection: {
            entry: null,
            file: null,
            loading: false,
            error: null,
            entries: [],
            files: {},
            fileErrors: {},
            summaryLoading: false,
          },
          connectionClient: { ...base, isCurrent: () => false },
          annotations: [],
          onSelectFileTab: noop,
          onFileSelectionChange: noop,
          onDiffSelectionChange: noop,
          onOpenDocument: noop,
          onRefreshFile: noop,
          onOpenDiffFile: noop,
          onCreateAnnotation: noop,
          onReanchorFileAnnotations: noop,
          onReanchorDiffAnnotations: noop,
          onEditAnnotation: noop,
          onViewChange: noop,
          onDockChange: noop,
          onExpandedChange: noop,
          onClose: noop,
          onBack: noop,
        }),
      ),
    );
    expect(
      node.querySelector(".inspector-history-resource [data-source-file]"),
    ).not.toBeNull();
    expect(navigate).not.toBeNull();
    const staleCalls = calls.length;
    await click("source");
    expect(calls.length).toBe(staleCalls);
    expect(
      node.querySelector(".inspector-history-resource [role=alert]"),
    ).toBeNull();
    expect(node.querySelector(".agent-worktree-picker")).toBeNull();
  } finally {
    await act(async () => root.unmount());
    await browser.happyDOM.close();
  }
}, 15000);
