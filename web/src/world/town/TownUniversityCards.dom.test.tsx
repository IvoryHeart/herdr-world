import { expect, test } from "bun:test";

/*
 * The University's cards (openspec agent-university D3, D12): the hire card
 * starts the saved agent through world.launch in the chosen room, a start
 * World refuses shows its reason with Log in / Open the college / Edit
 * agent, a start World already knows it would refuse reads Can't hire, and
 * teaching a skill asks first and then sends one world.command. Runs in its
 * own process with happy-dom, so its globals never reach other tests.
 */
if (process.env.HERDR_WORLD_UNIVERSITY_DOM_TEST !== "1") {
  test("the University's hire card and teaching go through World", async () => {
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
  const { STARTER_PROFILES } = await import("../../../../shared/agentProfile");
  const {
    WORLD_AGENT_PROFILES_EVENT,
    openProfileEditor,
    takeProfileEditorInTown,
  } = await import("../agentProfiles");
  const { TownUniversityHire, TownUniversityLibrary } = await import(
    "./TownUniversityCards"
  );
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
    skills: [],
    servers: [],
    ...extra,
  });
  const host = (colleges: Record<string, unknown>[]) =>
    ({
      connection_id: "conn-a",
      generation: 3,
      read_at: 1,
      colleges,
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
    expect(
      view.button("Change this agent in the College of Codex"),
    ).toBeDefined();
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

  test("a start World would refuse reads Can't hire with why and sends nothing", async () => {
    calls.length = 0;
    const view = await mount(
      <TownUniversityHire
        profile={profile}
        world={world}
        host={host([college("codex", { readiness: { installed: false } })])}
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
        host={host([college("codex", { readiness: { logged_in: false } })])}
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

  test("teaching a skill asks first, then sends one world.command", async () => {
    calls.length = 0;
    answer = () => ({ id: "x", state: "taught" });
    const skill = { name: "release-notes", source: "user" };
    const colleges = [
      college("claude", { skills: [skill] }),
      college("grok"),
      college("codex"),
    ];
    const view = await mount(
      <TownUniversityLibrary
        host={host(colleges)}
        college={colleges[0] as never}
      />,
    );
    await click(view.button("Teach at Grok Build"));
    expect(calls).toHaveLength(0);
    expect(
      view.element.querySelector('[role="alertdialog"]')?.textContent,
    ).toContain("Copy release-notes from Claude Code (user) into Grok Build's");
    await click(view.button(/^Teach at Grok Build$/));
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
    expect(view.element.querySelector('[role="status"]')?.textContent).toBe(
      "Grok Build now reads release-notes.",
    );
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
}
