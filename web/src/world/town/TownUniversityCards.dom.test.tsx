import { expect, test } from "bun:test";

/*
 * The University's cards (openspec agent-university D3, D12): the hire card
 * starts the saved agent through world.launch in the chosen room, a start
 * World refuses shows its reason with Log in / Open the college / Edit
 * agent, a start World already knows it would refuse reads Can't hire, and
 * the Library and Laboratory turn a skill or server on per agent through the
 * profile write path. Runs in its
 * own process with happy-dom, so its globals never reach other tests.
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
  const { bridge } = await import("../../api");
  const { store } = await import("../../store");
  const { taskNotificationTargetFromNotice } = await import(
    "../../store/notifications"
  );
  const { STARTER_PROFILES } = await import("../../../../shared/agentProfile");
  const {
    WORLD_AGENT_PROFILES_EVENT,
    openProfileEditor,
    takeProfileEditorInTown,
  } = await import("../agentProfiles");
  const {
    TownUniversityHire,
    TownUniversityLaboratory,
    TownUniversityLibrary,
    TownUniversityOtherHarnesses,
  } = await import("./TownUniversityCards");
  const { ProfileEditor } = await import("../ProfileEditor");
  const { DEFAULT_CHIMES } = await import("../../../../shared/chimes");
  type Props = Parameters<typeof TownUniversityHire>[0];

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
      <TownUniversityHire
        profile={profile}
        world={world}
        host={host([college("codex")])}
        onHired={(each) => hired.push(each)}
        onCollege={() => {}}
      />,
    );
    expect(view.button("Hire and start in Alpha room")).toBeDefined();
    expect(view.button("Change this agent in Codex")).toBeDefined();
    const select = view.element.querySelector("select")!;
    await act(async () => {
      select.value = "two";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await click(view.button("Hire and start in Beta room"));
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

  test("a refused start shows why with Log in, Open the college and Edit agent", async () => {
    calls.length = 0;
    answer = () => ({ status: "failed", message: "Codex is not logged in." });
    const opened: string[] = [];
    const edited: (string | undefined)[] = [];
    const onEdit = (event: Event) =>
      edited.push((event as CustomEvent<string | undefined>).detail);
    window.addEventListener(WORLD_AGENT_PROFILES_EVENT, onEdit);
    const view = await mount(
      <TownUniversityHire
        profile={profile}
        world={world}
        host={host([college("codex")])}
        onHired={() => {
          throw new Error("a refused start hired nobody");
        }}
        onCollege={(harness) => opened.push(harness)}
      />,
    );
    await click(view.button("Hire and start in Alpha room"));
    const alert = view.element.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("Codex is not logged in.");
    expect(
      [...alert!.querySelectorAll("button")].map((each) => each.textContent),
    ).toEqual(["Log in", "Open the college", "Edit agent"]);
    await click(view.button("Open the college"));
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
      <TownUniversityHire
        profile={profile}
        world={world}
        host={host([college("codex")])}
        onHired={() => {
          throw new Error("an agent waiting on a question is not hired yet");
        }}
        onCollege={() => {}}
      />,
    );
    await click(view.button("Hire and start in Alpha room"));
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
      <TownUniversityHire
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

  test("a harness World knows is logged out offers its next steps before any start", async () => {
    calls.length = 0;
    const view = await mount(
      <TownUniversityHire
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
    expect(view.button("Open the college")).toBeTruthy();
    expect(view.button("Edit agent")).toBeTruthy();
    expect(calls).toHaveLength(0);
    await act(async () => view.root.unmount());
  });

  test("an item only the room's repository may hold is a note, not a block", async () => {
    calls.length = 0;
    answer = () => ({ status: "started", terminal_id: "term-9" });
    const view = await mount(
      <TownUniversityHire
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
    const hire = view.button("Hire and start in Alpha room");
    expect(hire?.disabled).toBe(false);
    await click(hire);
    expect(calls.map((call) => call.method)).toEqual(["world.launch"]);
    await act(async () => view.root.unmount());
  });

  test("the Library lists the harness's skills with where each is defined and turns one on per agent", async () => {
    calls.length = 0;
    const saved = {
      ...profile,
      harness: "claude",
      id: "builder",
      name: "Builder",
    };
    answer = () => ({ revision: 2, profiles: [] });
    const colleges = [
      college("claude", {
        skills: [
          { name: "release-notes", source: "user" },
          { name: "lint", source: "repository" },
          { name: "pdf", source: "plugin" },
        ],
      }),
    ];
    const view = await mount(
      <TownUniversityLibrary
        host={host(colleges)}
        college={colleges[0] as never}
        profiles={[
          { ...saved, skills: ["lint"] },
          // Another college's student is not offered here.
          { ...profile, id: "other", name: "Other" },
        ]}
      />,
    );
    const rows = [...view.element.querySelectorAll("li")].map(
      (each) => each.querySelector("span")?.textContent,
    );
    expect(rows).toEqual([
      "release-notes · user",
      "lint · project",
      "pdf · plugin",
    ]);
    expect(view.element.textContent).not.toContain("Teach");
    expect(view.element.textContent).not.toContain("Other");
    const toggle = (name: string) =>
      view.element.querySelector(
        `button[aria-label="${name} for Builder"]`,
      ) as unknown as HTMLButtonElement;
    expect(toggle("lint").getAttribute("aria-pressed")).toBe("true");
    expect(toggle("release-notes").getAttribute("aria-pressed")).toBe("false");
    await click(toggle("release-notes"));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe("world.profiles.save");
    expect(
      calls[0]!.params.profile as { id: string; skills: string[] },
    ).toMatchObject({ id: "builder", skills: ["lint", "release-notes"] });
    await click(toggle("lint"));
    expect((calls[1]!.params.profile as { skills: string[] }).skills).toEqual(
      [],
    );
    await act(async () => view.root.unmount());
  });

  test("a Library skill's one Copy to… opens a chooser of every other harness, choosable where World would copy it, and names where it went", async () => {
    calls.length = 0;
    answer = () => ({ id: "x", state: "taught" });
    const colleges = [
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
    ];
    const view = await mount(
      <TownUniversityLibrary
        host={host(colleges)}
        college={colleges[0] as never}
        profiles={[]}
      />,
    );
    const buttons = () =>
      [...view.element.querySelectorAll("button")].map(
        (each) => each.textContent,
      );
    // One button per skill, never one per harness; a project's skill has none.
    expect(buttons().filter((text) => text?.startsWith("Copy"))).toEqual([
      "Copy to…",
    ]);
    expect(view.element.textContent).not.toContain("Teach");
    await click(view.button("Copy to…"));
    const choices = () =>
      [...view.element.querySelectorAll(".town-university-copy li")].map(
        (each) => ({
          text: each.textContent,
          choosable: Boolean(each.querySelector("input[type=radio]")),
        }),
      );
    // Every other published harness, by its name; Grok and Pi can take it.
    expect(choices()).toEqual([
      { text: " Grok", choosable: true },
      {
        text: "Codex · Codex already has a skill named release-notes; World never overwrites one.",
        choosable: false,
      },
      { text: " Pi", choosable: true },
      {
        text: "Kimi Code · Kimi Code is not installed on this host.",
        choosable: false,
      },
      {
        text: "Oh My Pi · Copying skills to Oh My Pi is planned: omp has no documented user skill folder.",
        choosable: false,
      },
    ]);
    // Nothing is sent until a harness is chosen and confirmed.
    expect(view.button("Copy")?.disabled).toBe(true);
    const grok = [
      ...view.element.querySelectorAll(".town-university-copy label"),
    ].find((each) => each.textContent?.includes("Grok"));
    await act(async () => {
      (grok!.querySelector("input") as unknown as HTMLInputElement).click();
    });
    expect(calls).toHaveLength(0);
    await click(view.button("Copy to Grok"));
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
    // The chooser closed; Cancel closes it without sending anything.
    expect(view.element.querySelector(".town-university-copy")).toBeNull();
    await click(view.button("Copy to…"));
    await click(view.button("Cancel"));
    expect(view.element.querySelector(".town-university-copy")).toBeNull();
    // World's refusal is said.
    answer = () => ({
      id: "y",
      state: "refused",
      detail: "That harness already has a skill of this name.",
    });
    await click(view.button("Copy to…"));
    const pi = [
      ...view.element.querySelectorAll(".town-university-copy label"),
    ].find((each) => each.textContent?.includes("Pi"));
    await act(async () => {
      (pi!.querySelector("input") as unknown as HTMLInputElement).click();
    });
    await click(view.button("Copy to Pi"));
    expect(store.get().notice).toMatchObject({
      kind: "error",
      message: "Did not copy release-notes to Pi.",
      detail: "That harness already has a skill of this name.",
    });
    store.clearNotice();
    await act(async () => view.root.unmount());
  });

  test("Copy to… lists all four harnesses that can take a skill, and leaves out one reading the same folder with its reason", async () => {
    const four = [
      college("claude", { skills: [{ name: "review", source: "user" }] }),
      college("codex"),
      college("kimi"),
      college("grok"),
      college("agy"),
    ];
    const library = await mount(
      <TownUniversityLibrary
        host={host(four)}
        college={four[0] as never}
        profiles={[]}
      />,
    );
    await click(library.button("Copy to…"));
    const chosen = (view: typeof library) =>
      [...view.element.querySelectorAll(".town-university-copy label")].map(
        (each) => each.textContent?.trim(),
      );
    expect(chosen(library)).toEqual([
      "Codex",
      "Kimi Code",
      "Grok",
      "Antigravity",
    ]);
    await act(async () => library.root.unmount());
    // Kimi Code's shared skill: Codex reads that folder too.
    const shared = [
      college("claude"),
      college("codex", { skills: [{ name: "review", source: "shared" }] }),
      college("kimi", { skills: [{ name: "review", source: "shared" }] }),
      college("grok"),
      college("agy"),
    ];
    const kimi = await mount(
      <TownUniversityLibrary
        host={host(shared)}
        college={shared[2] as never}
        profiles={[]}
      />,
    );
    await click(kimi.button("Copy to…"));
    expect(chosen(kimi)).toEqual(["Claude Code", "Grok", "Antigravity"]);
    expect(kimi.element.textContent).toContain(
      "Codex · Kimi Code and Codex read the same shared skill folder.",
    );
    await act(async () => kimi.root.unmount());
  });

  test("the Laboratory shows where each server is defined and never offers one no agent can have", async () => {
    calls.length = 0;
    const colleges = [
      college("codex", {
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
    const view = await mount(
      <TownUniversityLaboratory
        host={host(colleges)}
        college={colleges[0] as never}
        profiles={[profile]}
      />,
    );
    expect(
      [...view.element.querySelectorAll("li")].map(
        (each) => each.querySelector("span")?.textContent,
      ),
    ).toEqual([
      "github · user · stdio",
      "linear · project · http · needs sign in",
    ]);
    const linear = view.element.querySelector(
      'button[aria-label="linear for Reviewer"]',
    ) as unknown as HTMLButtonElement;
    expect(linear.disabled).toBe(true);
    await click(
      view.element.querySelector(
        'button[aria-label="github for Reviewer"]',
      ) as unknown as HTMLButtonElement,
    );
    expect(calls.map((call) => call.method)).toEqual(["world.profiles.save"]);
    expect(
      (calls[0]!.params.profile as { mcp_servers: string[] }).mcp_servers,
    ).toEqual(["github"]);
    await act(async () => view.root.unmount());
  });

  test("a harness that cannot take skills per launch lists them with why, and no toggles", async () => {
    calls.length = 0;
    const colleges = [
      college("grok", { skills: [{ name: "review", source: "user" }] }),
    ];
    const view = await mount(
      <TownUniversityLibrary
        host={host(colleges)}
        college={colleges[0] as never}
        profiles={[{ ...profile, harness: "grok" }]}
      />,
    );
    expect(view.element.querySelector('[role="note"]')?.textContent).toContain(
      "Turning skills on per agent is planned for Grok",
    );
    expect(view.element.querySelector("li")?.textContent).toBe("review · user");
    expect(view.element.querySelectorAll("button")).toHaveLength(0);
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
      "Skills from the library",
      "MCP servers from the laboratory",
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
          'select[aria-label="College"]',
        ) as unknown as HTMLSelectElement | null
      )?.value,
    ).toBe("codex");
    // The effort sets the rank, and Save sends it through World.
    await click(view.button("medium"));
    expect(view.element.textContent).toContain("Master of Review");
    await click(view.button(/Save/));
    expect(
      calls.find((c) => c.method === "world.profiles.save")?.params,
    ).toMatchObject({ profile: { id: "reviewer", effort: "medium" } });
    // Remove asks on the certificate, then deletes through World.
    await click(view.button(/Remove/));
    expect(view.element.querySelector('[role="alert"]')?.textContent).toContain(
      "Running agents keep running",
    );
    await click(view.button("Keep"));
    expect(view.element.querySelector('[role="alert"]')).toBeNull();
    await click(view.button(/Remove/));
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
    const view = await mount(
      <TownUniversityOtherHarnesses harnesses={["claude", "codex", "kimi"]} />,
    );
    const rows = [...view.element.querySelectorAll("li")];
    expect(rows.map((row) => row.dataset.harness)).toEqual([
      "claude",
      "codex",
      "kimi",
    ]);
    expect(rows.map((row) => row.querySelector("span")?.textContent)).toEqual([
      "Claude Code",
      "Codex",
      "Kimi Code",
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
    // Kimi: neither, so its documentation.
    expect(rows[2]!.textContent).toContain("Install it from its documentation");
    expect(view.element.textContent).toContain("World never runs an installer");
    expect(calls).toHaveLength(0);
    document.execCommand = execCommand;
    await act(async () => view.root.unmount());
  });
}
