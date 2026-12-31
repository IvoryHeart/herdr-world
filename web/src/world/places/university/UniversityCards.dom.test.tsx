import { expect, test } from "bun:test";

/*
 * The University's cards (openspec agent-university D3, D12): the hire card
 * starts the saved agent through world.launch in the chosen room (Hire and
 * start), a start World refuses shows its reason with Log in / Open
 * <harness> / Edit agent, a start World already knows it would refuse reads
 * Can't hire; one harness's panel lists its skills and MCP servers with
 * where each comes from, one Copy to… per skill, Add server… with the
 * harness's own command, and its saved agents; + New agent chooses among
 * World's published harnesses. Runs in its own process with happy-dom, so
 * its globals never reach other tests.
 */
if (process.env.HERDR_WORLD_UNIVERSITY_DOM_TEST !== "1") {
  test("the University's hire card and shelves go through World", async () => {
    const child = Bun.spawn([process.execPath, "test", import.meta.path], {
      env: { ...process.env, HERDR_WORLD_UNIVERSITY_DOM_TEST: "1" },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (code !== 0) throw new Error(`${stdout}\n${stderr}`);
    expect(code).toBe(0);
  }, 20_000);
} else {
  const { Window } = await import("happy-dom");
  const browser = new Window({ url: "http://localhost/" });
  for (const [key, value] of Object.entries({
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    Element: browser.Element,
    Node: browser.Node,
    Event: browser.Event,
    MouseEvent: browser.MouseEvent,
    KeyboardEvent: browser.KeyboardEvent,
    CustomEvent: browser.CustomEvent,
    MutationObserver: browser.MutationObserver,
    localStorage: browser.localStorage,
    sessionStorage: browser.sessionStorage,
    IS_REACT_ACT_ENVIRONMENT: true,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true });

  const React = await import("react");
  const { act } = React;
  const { createRoot } = await import("react-dom/client");
  const { bridge } = await import("../../../api");
  const { store } = await import("../../../store");
  const { taskNotificationTargetFromNotice } = await import(
    "../../../store/notifications"
  );
  const { STARTER_PROFILES } = await import(
    "../../../../../shared/agentProfile"
  );
  const { harnessSupports } = await import(
    "../../../../../shared/hostHarnesses"
  );
  const {
    WORLD_AGENT_PROFILES_EVENT,
    openProfileEditor,
    takeProfileEditorInTown,
  } = await import("../../agentProfiles");
  const {
    UniversityHarness,
    UniversityHire,
    UniversityNewAgent,
    UniversityNotInstalled,
  } = await import("./UniversityCards");
  const { ProfileEditor } = await import("../../ProfileEditor");
  const { DEFAULT_CHIMES } = await import("../../../../../shared/chimes");
  type Props = Parameters<typeof UniversityHire>[0];

  const calls: { method: string; params: Record<string, unknown> }[] = [];
  let answer: (method: string) => unknown = () => ({});
  (bridge as { call: unknown }).call = async (
    method: string,
    params: Record<string, unknown>,
  ) => {
    calls.push({ method, params });
    return answer(method);
  };

  const room = (id: string, label: string) => ({
    id,
    kind: "space",
    connectionId: "conn-a",
    generation: 3,
    nativeId: `ws-${id}`,
    label,
    actionable: true,
    stale: false,
  });
  const world = {
    spaces: [room("one", "Alpha room"), room("two", "Beta room")],
    hosts: [],
  } as unknown as Props["world"];
  const profile = {
    ...structuredClone(STARTER_PROFILES[0]!),
    id: "reviewer",
    name: "Reviewer",
    harness: "codex",
    skills: [],
    mcp_servers: [],
    send_brief: false,
  };
  const college = (
    harness: string,
    extra: Record<string, unknown> = {},
  ): Record<string, unknown> => ({
    harness,
    readiness: { installed: true, logged_in: true },
    state: "ready",
    supports: harnessSupports(harness),
    skills: [],
    servers: [],
    ...extra,
  });
  const host = (colleges: Record<string, unknown>[]) =>
    ({
      connection_id: "conn-a",
      generation: 3,
      read_at: 1,
      harnesses: colleges,
    }) as unknown as NonNullable<Props["host"]>;

  const mount = async (node: React.ReactNode) => {
    const element = document.createElement("div");
    document.body.append(element);
    const root = createRoot(element as unknown as Element);
    await act(async () => root.render(node));
    return {
      element,
      root,
      button: (text: string | RegExp) =>
        [...element.querySelectorAll("button")].find((each) =>
          typeof text === "string"
            ? each.textContent === text
            : text.test(each.textContent ?? ""),
        ) as unknown as HTMLButtonElement | undefined,
    };
  };
  const click = (button: HTMLButtonElement | undefined) =>
    act(async () => {
      expect(button).toBeDefined();
      button!.click();
    });

  test("Hire starts the saved agent in the chosen room through world.launch", async () => {
    calls.length = 0;
    answer = () => ({ status: "started", terminal_id: "term-9" });
    const hired: unknown[] = [];
    const view = await mount(
      <UniversityHire
        profile={profile}
        world={world}
        host={host([college("codex")])}
        onHired={(each) => hired.push(each)}
        onCollege={() => {}}
      />,
    );
    // The label is a plain verb; the room is chosen just above it.
    expect(view.button("Hire and start")).toBeDefined();
    expect(view.element.textContent).not.toContain("Hire and start in");
    expect(view.button("Edit agent")).toBeDefined();
    const select = view.element.querySelector("select")!;
    await act(async () => {
      select.value = "two";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await click(view.button("Hire and start"));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe("world.launch");
    expect(calls[0]!.params).toMatchObject({
      connection_id: "conn-a",
      connection_generation: 3,
      workspace_id: "ws-two",
      profile_id: "reviewer",
      label: "Reviewer",
    });
    expect(hired).toEqual([
      { connectionId: "conn-a", generation: 3, terminalId: "term-9" },
    ]);
    await act(async () => view.root.unmount());
  });

  test("a refused start shows why with Log in, Open Codex and Edit agent", async () => {
    calls.length = 0;
    answer = () => ({ status: "failed", message: "Codex is not logged in." });
    const opened: string[] = [];
    const edited: (string | undefined)[] = [];
    const onEdit = (event: Event) =>
      edited.push((event as CustomEvent<string | undefined>).detail);
    window.addEventListener(WORLD_AGENT_PROFILES_EVENT, onEdit);
    const view = await mount(
      <UniversityHire
        profile={profile}
        world={world}
        host={host([college("codex")])}
        onHired={() => {
          throw new Error("a refused start hired nobody");
        }}
        onCollege={(harness) => opened.push(harness)}
      />,
    );
    await click(view.button("Hire and start"));
    const alert = view.element.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("Codex is not logged in.");
    expect(
      [...alert!.querySelectorAll("button")].map((each) => each.textContent),
    ).toEqual(["Log in", "Open Codex", "Edit agent"]);
    await click(view.button("Open Codex"));
    await click(view.button("Edit agent"));
    expect(opened).toEqual(["codex"]);
    expect(edited).toEqual(["reviewer"]);
    window.removeEventListener(WORLD_AGENT_PROFILES_EVENT, onEdit);
    await act(async () => view.root.unmount());
  });

  test("a hire that stops on a question says where it waits and links to it", async () => {
    calls.length = 0;
    answer = () => ({
      status: "uncertain",
      message:
        "The agent is waiting on a question before it is ready; open it to answer. Nothing was sent.",
      pane_id: "ws-one:p4",
      terminal_id: "term-4",
      agent_name: "reviewer-2",
    });
    const view = await mount(
      <UniversityHire
        profile={profile}
        world={world}
        host={host([college("codex")])}
        onHired={() => {
          throw new Error("an agent waiting on a question is not hired yet");
        }}
        onCollege={() => {}}
      />,
    );
    await click(view.button("Hire and start"));
    expect(store.get().notice).toMatchObject({
      kind: "info",
      message:
        "reviewer-2 started in Alpha room but is not ready yet. If it asks a question, its desk and Needs you show it.",
      detail:
        "The agent is waiting on a question before it is ready; open it to answer. Nothing was sent.",
      actionLabel: "Open reviewer-2",
      actionConnectionId: "conn-a",
      actionRuntimeGeneration: 3,
      actionWorkspaceId: "ws-one",
      actionPaneId: "ws-one:p4",
      actionTerminalId: "term-4",
    });
    // The toast's link opens that very agent.
    expect(taskNotificationTargetFromNotice(store.get().notice!)).toEqual({
      connectionId: "conn-a",
      runtimeGeneration: 3,
      workspaceId: "ws-one",
      paneId: "ws-one:p4",
      terminalId: "term-4",
    });
    store.clearNotice();
    await act(async () => view.root.unmount());
  });

  test("a start World would refuse reads Can't hire with why and sends nothing", async () => {
    calls.length = 0;
    const view = await mount(
      <UniversityHire
        profile={profile}
        world={world}
        host={host([
          college("codex", {
            readiness: { installed: false },
            state: "not-installed",
          }),
        ])}
        onHired={() => {}}
        onCollege={() => {}}
      />,
    );
    const hire = view.button("Can't hire");
    expect(hire?.disabled).toBe(true);
    expect(view.element.querySelector('[role="note"]')?.textContent).toBe(
      "Codex is not installed on this host.",
    );
    await click(hire);
    expect(calls).toHaveLength(0);
    await act(async () => view.root.unmount());
  });

  test("a harness World knows is signed out offers its next steps before any start", async () => {
    calls.length = 0;
    const view = await mount(
      <UniversityHire
        profile={profile}
        world={world}
        host={host([
          college("codex", {
            readiness: { logged_in: false },
            state: "logged-out",
          }),
        ])}
        onHired={() => {}}
        onCollege={() => {}}
      />,
    );
    expect(view.button("Can't hire")?.disabled).toBe(true);
    expect(view.button("Log in")).toBeTruthy();
    expect(view.button("Open Codex")).toBeTruthy();
    expect(view.button("Edit agent")).toBeTruthy();
    expect(calls).toHaveLength(0);
    await act(async () => view.root.unmount());
  });

  test("an item only the room's repository may hold is a note, not a block", async () => {
    calls.length = 0;
    answer = () => ({ status: "started", terminal_id: "term-9" });
    const view = await mount(
      <UniversityHire
        profile={{ ...profile, skills: ["repo-skill"] }}
        world={world}
        host={host([college("codex")])}
        onHired={() => {}}
        onCollege={() => {}}
      />,
    );
    expect(view.element.querySelector('[role="note"]')?.textContent).toContain(
      "skill repo-skill",
    );
    const hire = view.button("Hire and start");
    expect(hire?.disabled).toBe(false);
    await click(hire);
    expect(calls.map((call) => call.method)).toEqual(["world.launch"]);
    await act(async () => view.root.unmount());
  });

  const panel = (
    rows: Record<string, unknown>[],
    at: number,
    profiles: unknown[] = [],
  ) =>
    mount(
      <UniversityHarness
        host={host(rows)}
        row={rows[at] as never}
        profiles={profiles as never}
        world={world}
        onHired={() => {}}
        onCollege={() => {}}
      />,
    );
  const itemTexts = (view: { element: HTMLElement }, heading: string) => {
    const head = [...view.element.querySelectorAll("h4")].find((each) =>
      each.textContent?.startsWith(heading),
    )!;
    const list = head.nextElementSibling?.matches("ul")
      ? head.nextElementSibling
      : head.nextElementSibling?.nextElementSibling;
    return [...(list?.querySelectorAll(":scope > li") ?? [])].map(
      (each) => each.querySelector("span")?.textContent,
    );
  };

  test("a harness's panel lists its skills and MCP servers with where each comes from and who uses it", async () => {
    calls.length = 0;
    const builder = {
      ...profile,
      harness: "claude",
      id: "builder",
      name: "Builder",
      skills: ["lint"],
      mcp_servers: ["github"],
    };
    const rows = [
      college("claude", {
        skills: [
          { name: "release-notes", source: "user" },
          { name: "lint", source: "repository" },
          { name: "pdf", source: "plugin" },
        ],
        servers: [
          {
            name: "github",
            transport: "stdio",
            scope: "user",
            state: "enabled",
          },
          {
            name: "linear",
            transport: "http",
            scope: "project",
            state: "needs-sign-in",
          },
        ],
      }),
    ];
    const view = await panel(rows, 0, [
      builder,
      // Another harness's agent is not listed here.
      { ...profile, id: "other", name: "Other" },
    ]);
    expect(
      view.element.querySelector(".town-university-status")?.textContent,
    ).toBe("Installed · signed in");
    expect(itemTexts(view, "Skills")).toEqual([
      "release-notesYour skills folder · Not used by a saved agent",
      "lintThis project's skills folder · Used by Builder",
      "pdfFrom a plugin · Not used by a saved agent",
    ]);
    expect(itemTexts(view, "MCP servers")).toEqual([
      "githubYour settings · stdio · On · Used by Builder",
      "linearThis project · http · Needs sign-in · Not used by a saved agent",
    ]);
    expect(itemTexts(view, "Saved agents")).toEqual(["Builder"]);
    expect(view.element.textContent).not.toContain("Other");
    // No bare agent-name toggles: which agent gets what is chosen in its editor.
    expect(view.element.querySelectorAll("button[aria-pressed]")).toHaveLength(
      0,
    );
    expect(view.element.textContent).toContain("in its editor (Edit)");
    // A project's skill has no Copy to…; the others have one each.
    expect(
      [...view.element.querySelectorAll("button")].filter(
        (each) => each.textContent === "Copy to…",
      ),
    ).toHaveLength(2);
    // Edit opens the saved agent's editor; nothing was sent.
    const edited: (string | undefined)[] = [];
    const onEdit = (event: Event) =>
      edited.push((event as CustomEvent<string | undefined>).detail);
    window.addEventListener(WORLD_AGENT_PROFILES_EVENT, onEdit);
    await click(view.button("Edit"));
    expect(edited).toEqual(["builder"]);
    window.removeEventListener(WORLD_AGENT_PROFILES_EVENT, onEdit);
    // Hire opens the hire card with Hire and start.
    await click(view.button("Hire"));
    expect(view.button("Hire and start")).toBeDefined();
    expect(view.button("+ New agent with Claude Code")).toBeDefined();
    expect(calls).toHaveLength(0);
    await act(async () => view.root.unmount());
    // The World view's compact panel, as the prototype's college card: its
    // state and host on the bar, the rooms' names, one short fact a row
    // and the full line on hover.
    const compact = await mount(
      <UniversityHarness
        host={host(rows)}
        row={rows[0] as never}
        profiles={[builder] as never}
        world={world}
        compact
        hostName="studio"
        onHired={() => {}}
        onCollege={() => {}}
      />,
    );
    expect(
      compact.element.querySelector(".town-university-status")?.textContent,
    ).toBe("Installed · signed in · studio");
    expect(itemTexts(compact, "Library · skills")).toEqual([
      "release-notesunused",
      "lintBuilder",
      "pdfunused",
    ]);
    expect(itemTexts(compact, "Laboratory · MCP servers")).toEqual([
      "githubon",
      "linearneeds sign-in",
    ]);
    expect(
      compact.element
        .querySelector(".town-university-item small")
        ?.getAttribute("title"),
    ).toBe("Your skills folder · Not used by a saved agent");
    await act(async () => compact.root.unmount());
  });

  test("Add server… shows the harness's own command to copy and its docs, or why there is none", async () => {
    calls.length = 0;
    const copied: string[] = [];
    const execCommand = document.execCommand;
    document.execCommand = ((command: string) => {
      if (command === "copy")
        copied.push((document.activeElement as HTMLTextAreaElement).value);
      return command === "copy";
    }) as typeof document.execCommand;
    const rows = [college("claude"), college("codex"), college("zephyr")];
    const addOf = (view: { element: HTMLElement }) =>
      view.element.querySelector("details.town-university-add")!;
    const claude = await panel(rows, 0);
    expect(addOf(claude).querySelector("summary")?.textContent).toBe(
      "Add server…",
    );
    expect(addOf(claude).querySelector("code")?.textContent).toBe(
      "claude mcp add --scope user <name> -- <command> [args…]",
    );
    expect(addOf(claude).querySelector("a")?.getAttribute("href")).toBe(
      "https://code.claude.com/docs/en/mcp",
    );
    await click(
      claude.element.querySelector(
        'button[aria-label="Copy Claude Code\'s add server command"]',
      ) as unknown as HTMLButtonElement,
    );
    expect(copied).toEqual([
      "claude mcp add --scope user <name> -- <command> [args…]",
    ]);
    await act(async () => claude.root.unmount());
    const codex = await panel(rows, 1);
    expect(addOf(codex).querySelector("code")?.textContent).toBe(
      "codex mcp add <name> -- <command> [args…]",
    );
    await act(async () => codex.root.unmount());
    // A harness World knows only from its runtime: no command, a reason.
    const zephyr = await panel(rows, 2);
    expect(addOf(zephyr).querySelector("code")).toBeNull();
    expect(addOf(zephyr).textContent).toContain(
      "World knows no command that adds a server to Zephyr.",
    );
    // No documentation link known: it says so, and offers none.
    expect(addOf(zephyr).querySelector("a")).toBeNull();
    expect(addOf(zephyr).textContent).toContain(
      "World knows no link to Zephyr's documentation.",
    );
    expect(calls).toHaveLength(0);
    document.execCommand = execCommand;
    await act(async () => zephyr.root.unmount());
  });

  test("a skill's one Copy to… lists the installed harnesses, disables the ones World won't copy to with why, and hides the rest", async () => {
    calls.length = 0;
    answer = () => ({ id: "x", state: "taught" });
    const rows = [
      college("claude", {
        skills: [
          { name: "release-notes", source: "user" },
          { name: "lint", source: "repository" },
        ],
      }),
      college("grok", { state: "logged-out" }),
      college("codex", { skills: [{ name: "release-notes", source: "user" }] }),
      college("pi"),
      college("kimi", { state: "not-installed" }),
      college("omp"),
      college("zephyr"),
      college("gemini", { state: "unknown" }),
    ];
    const view = await panel(rows, 0);
    // One button per skill, never one per harness; a project's skill has none.
    expect(
      [...view.element.querySelectorAll("button")]
        .map((each) => each.textContent)
        .filter((text) => text?.startsWith("Copy to")),
    ).toEqual(["Copy to…"]);
    expect(view.element.textContent).toContain(
      "A project's skill stays with its project",
    );
    await click(view.button("Copy to…"));
    const menu = () => view.element.querySelector(".town-university-copy-menu");
    const choices = () =>
      [...menu()!.querySelectorAll(":scope > ul > li")].map((each) => ({
        text: each.textContent,
        enabled: !(each.querySelector("button") as unknown as HTMLButtonElement)
          .disabled,
      }));
    // The installed harnesses only, signed out included, in World's order.
    expect(choices()).toEqual([
      { text: "Grok", enabled: true },
      {
        text: "CodexCodex already has a skill named release-notes; World never overwrites one.",
        enabled: false,
      },
      { text: "Pi", enabled: true },
      {
        text: expect.stringMatching(
          /^Oh My PiWorld can't copy skills to Oh My Pi: /,
        ),
        enabled: false,
      },
      {
        text: expect.stringMatching(
          /^ZephyrWorld can't copy skills to Zephyr: /,
        ),
        enabled: false,
      },
    ]);
    // Not installed or not checked: behind one collapsed line.
    const more = menu()!.querySelector("details")!;
    expect(more.hasAttribute("open")).toBe(false);
    expect(more.querySelector("summary")?.textContent).toBe(
      "Not installed (2)",
    );
    expect(more.textContent).toContain("Kimi Code, Gemini");
    // A press on an enabled harness copies through World.
    expect(calls).toHaveLength(0);
    await click(view.button("Grok"));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe("world.command");
    expect(calls[0]!.params).toMatchObject({
      entity: {
        kind: "skill",
        connection_id: "conn-a",
        generation: 3,
        harness: "claude",
        source: "user",
        name: "release-notes",
      },
      field: "teach",
      value: "grok",
    });
    expect(store.get().notice).toMatchObject({
      kind: "info",
      message: "Copied release-notes to Grok, in ~/.grok/skills/release-notes.",
    });
    store.clearNotice();
    // The menu closed; Cancel closes it without sending anything.
    expect(menu()).toBeNull();
    await click(view.button("Copy to…"));
    await click(view.button("Cancel"));
    expect(menu()).toBeNull();
    // World's refusal is said.
    answer = () => ({
      id: "y",
      state: "refused",
      detail: "That harness already has a skill of this name.",
    });
    await click(view.button("Copy to…"));
    await click(view.button("Pi"));
    expect(store.get().notice).toMatchObject({
      kind: "error",
      message: "Did not copy release-notes to Pi.",
      detail: "That harness already has a skill of this name.",
    });
    store.clearNotice();
    await act(async () => view.root.unmount());
  });

  test("Copy to… with five installed harnesses, one made up, and a shared folder", async () => {
    const five = [
      college("claude", { skills: [{ name: "review", source: "user" }] }),
      college("codex"),
      college("kimi"),
      college("grok"),
      college("antigravity-cli"),
      college("zephyr"),
    ];
    const enabled = (view: { element: HTMLElement }) =>
      [...view.element.querySelectorAll(".town-university-copy-menu li button")]
        .filter((each) => !(each as unknown as HTMLButtonElement).disabled)
        .map((each) => each.textContent);
    const claude = await panel(five, 0);
    await click(claude.button("Copy to…"));
    expect(enabled(claude)).toEqual([
      "Codex",
      "Kimi Code",
      "Grok",
      "Antigravity",
    ]);
    // The made-up harness is listed, disabled with its reason.
    expect(claude.element.textContent).toContain(
      "ZephyrWorld can't copy skills to Zephyr: World does not know Zephyr's skill folder.",
    );
    await act(async () => claude.root.unmount());
    // Kimi Code's shared skill: Codex reads that folder too.
    const shared = [
      college("claude"),
      college("codex", { skills: [{ name: "review", source: "shared" }] }),
      college("kimi", { skills: [{ name: "review", source: "shared" }] }),
      college("grok"),
      college("antigravity-cli"),
    ];
    const kimi = await panel(shared, 2);
    await click(kimi.button("Copy to…"));
    expect(enabled(kimi)).toEqual(["Claude Code", "Grok", "Antigravity"]);
    expect(kimi.element.textContent).toContain(
      "Codex already reads this skill from the shared folder.",
    );
    await act(async () => kimi.root.unmount());
  });

  test("a harness that cannot take skills or servers per launch says why in plain words", async () => {
    calls.length = 0;
    const rows = [
      college("grok", { skills: [{ name: "review", source: "user" }] }),
    ];
    const view = await panel(rows, 0, [{ ...profile, harness: "grok" }]);
    const notes = [...view.element.querySelectorAll('[role="note"]')].map(
      (each) => each.textContent,
    );
    expect(notes[0]).toStartWith(
      "World can't give Grok a chosen set of skills per launch yet: ",
    );
    expect(itemTexts(view, "Skills")).toEqual([
      "reviewYour skills folder · Not used by a saved agent",
    ]);
    expect(view.element.querySelectorAll("button[aria-pressed]")).toHaveLength(
      0,
    );
    await act(async () => view.root.unmount());
  });

  test("+ New agent offers World's published harnesses, installed first, the rest collapsed", async () => {
    calls.length = 0;
    const rows = [
      college("claude"),
      college("codex", {
        readiness: { installed: true, logged_in: false },
        state: "logged-out",
      }),
      college("kimi", {
        readiness: { installed: false },
        state: "not-installed",
      }),
      college("pi", { readiness: { installed: true, logged_in: null } }),
      college("zephyr"),
    ];
    const view = await mount(
      <UniversityNewAgent profiles={[]} host={host(rows)} />,
    );
    const listed = [
      ...view.element.querySelectorAll(":scope .town-university-new > ul > li"),
    ].map((each) => each.textContent);
    expect(listed).toEqual([
      "Claude Code · Installed · signed in",
      "Codex · Installed · signed out",
      "Pi · Installed · sign-in not checked",
      "Zephyr · Installed · signed in",
    ]);
    const more = view.element.querySelector("details")!;
    expect(more.querySelector("summary")?.textContent).toBe(
      "Not installed (1)",
    );
    expect(more.textContent).toContain("Kimi Code");
    await act(async () => view.root.unmount());
  });

  test("in Town a diploma opens in the University; elsewhere the editor window", async () => {
    const windows: unknown[] = [];
    const onWindow = (event: Event) =>
      windows.push((event as CustomEvent).detail);
    window.addEventListener(WORLD_AGENT_PROFILES_EVENT, onWindow);
    const inTown: (string | undefined)[] = [];
    const undo = takeProfileEditorInTown((id) => {
      inTown.push(id);
      return true;
    });
    openProfileEditor("reviewer");
    openProfileEditor();
    expect(inTown).toEqual(["reviewer", undefined]);
    expect(windows).toEqual([]);
    // Town without its University laid out yet: the window.
    const undoClosed = takeProfileEditorInTown(() => false);
    openProfileEditor("reviewer");
    expect(windows).toEqual(["reviewer"]);
    undoClosed();
    undo();
    // Town gone: the window again.
    openProfileEditor("reviewer");
    expect(windows).toEqual(["reviewer", "reviewer"]);
    expect(inTown).toHaveLength(2);
    window.removeEventListener(WORLD_AGENT_PROFILES_EVENT, onWindow);
  });

  test("the diploma shows every setting on one certificate and removes in place", async () => {
    calls.length = 0;
    const document = (profiles: unknown[]) => ({
      version: 1,
      revision: 1,
      profiles,
      assignments: [],
      chimes: DEFAULT_CHIMES,
      town_master: null,
    });
    const reviewer = { ...profile, effort: "high", permission: "on-request" };
    let saved: unknown = null;
    answer = (method) =>
      method === "world.profiles.delete"
        ? document([])
        : method === "world.profiles.save"
          ? document([saved])
          : document([reviewer]);
    (bridge as { call: unknown }).call = async (
      method: string,
      params: Record<string, unknown>,
    ) => {
      calls.push({ method, params });
      if (method === "world.profiles.save") saved = params.profile;
      return answer(method);
    };
    const confirm = window.confirm;
    window.confirm = () => {
      throw new Error("the diploma never opens a browser dialog");
    };
    let closed = 0;
    const view = await mount(
      <ProfileEditor
        world={world}
        initialId="reviewer"
        inPlace
        onLaunch={() => {}}
        onClose={() => closed++}
      />,
    );
    await act(async () => {});
    const text = view.element.textContent ?? "";
    expect(text).toContain("Herdr World University");
    expect(text).toContain("Doctor of Review");
    // No tabs: harness, model, effort, permission and the rest at once.
    expect(view.element.querySelector('[role="tablist"]')).toBeNull();
    const sections = [
      ...view.element.querySelectorAll(".profile-diploma-section h5"),
    ].map((each) => each.textContent);
    expect(sections).toEqual([
      "Model",
      "Effort",
      "Permission",
      "Skills",
      "MCP servers",
      "Tools",
      "Charge",
      "Starting brief",
      "Home room",
      "Colour",
      "Look and sound",
    ]);
    expect(
      (
        view.element.querySelector(
          'select[aria-label="Harness"]',
        ) as unknown as HTMLSelectElement | null
      )?.value,
    ).toBe("codex");
    // The effort sets the rank, and Save sends it through World.
    await click(view.button("medium"));
    expect(view.element.textContent).toContain("Master of Review");
    await click(view.button(/^\s*Save$/));
    expect(
      calls.find((c) => c.method === "world.profiles.save")?.params,
    ).toMatchObject({ profile: { id: "reviewer", effort: "medium" } });
    // Remove asks in place of the actions row, Keep focused, then deletes
    // through World.
    const actions = () =>
      view.element.querySelector(".profile-diploma-actions")!;
    expect(actions().getAttribute("role")).toBeNull();
    await click(view.button(/Remove/));
    const ask = view.element.querySelector('[role="alertdialog"]')!;
    expect(ask).toBe(actions());
    expect(ask.textContent).toContain("Running agents keep running");
    expect(browser.document.activeElement?.textContent).toBe("Keep");
    expect(view.button(/Save and start/)).toBeUndefined();
    await click(view.button("Keep"));
    expect(view.element.querySelector('[role="alertdialog"]')).toBeNull();
    expect(view.button(/Save and start/)).toBeDefined();
    await click(view.button(/Remove/));
    expect(calls.some((c) => c.method === "world.profiles.delete")).toBe(false);
    await click(view.button("Remove"));
    expect(calls.at(-1)).toEqual({
      method: "world.profiles.delete",
      params: { id: "reviewer" },
    });
    expect(closed).toBe(1);
    window.confirm = confirm;
    await act(async () => view.root.unmount());
  });

  test("Other harnesses lists each with a command to copy, its install page or its documentation", async () => {
    calls.length = 0;
    const copied: string[] = [];
    const execCommand = document.execCommand;
    document.execCommand = ((command: string) => {
      if (command === "copy")
        copied.push((document.activeElement as HTMLTextAreaElement).value);
      return command === "copy";
    }) as typeof document.execCommand;
    const missing = { readiness: { installed: false }, state: "not-installed" };
    const view = await mount(
      <UniversityNotInstalled
        harnesses={
          [
            college("claude", missing),
            college("codex", missing),
            college("zephyr", missing),
          ] as never
        }
      />,
    );
    const rows = [...view.element.querySelectorAll("li")];
    expect(rows.map((row) => row.dataset.harness)).toEqual([
      "claude",
      "codex",
      "zephyr",
    ]);
    expect(rows.map((row) => row.querySelector("span")?.textContent)).toEqual([
      "Claude Code",
      "Codex",
      "Zephyr",
    ]);
    // Claude: its install page, opened outside World.
    const link = rows[0]!.querySelector("a")!;
    expect(link.getAttribute("href")).toBe("https://code.claude.com/docs");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    // Codex: its command, copied as is; World runs nothing.
    expect(rows[1]!.querySelector("code")?.textContent).toBe(
      "npm install -g @openai/codex",
    );
    await click(view.button("Copy"));
    expect(copied).toEqual(["npm install -g @openai/codex"]);
    // A harness the registry has no install entry for: its documentation.
    expect(rows[2]!.textContent).toContain("Install it from its documentation");
    expect(view.element.textContent).toContain("World never runs an installer");
    expect(calls).toHaveLength(0);
    document.execCommand = execCommand;
    await act(async () => view.root.unmount());
  });
}
