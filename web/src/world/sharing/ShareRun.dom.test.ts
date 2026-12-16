import { expect, test } from "bun:test";
import { insideIsolatedDom, pageTools } from "./shareDom.fixture";

if (
  insideIsolatedDom(
    import.meta,
    "SHARE_RUN_DOM",
    "share runs in an isolated React DOM",
  )
) {
  const { act, createElement: h } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { ShareTaskListView } = await import("./ShareTaskList");
  const { me, other, published, task } = await import("./shareTask.fixture");
  const { fakeClient, listing, running } = await import("./sharing.fixture");
  type View = Parameters<typeof ShareTaskListView>[0];
  type Ports = NonNullable<View["runs"]>["ports"];

  const tools = pageTools(act);
  const rooms = [{ id: "room-1", name: "main" }];

  /** Run ports that record each start and answer from `outcome`. */
  function fakePorts(
    outcome: Awaited<ReturnType<Ports["commands"]["start"]>> = {
      outcome: { status: "started", terminalId: "term-3" },
    },
    options: { token?: boolean; supported?: boolean } = {},
  ) {
    const starts: { task: string; request: unknown }[] = [];
    const targets: unknown[] = [];
    const opened: string[] = [];
    const ports: Ports = {
      commands: {
        start: async (target, row, request) => {
          starts.push({ task: row.id, request });
          targets.push(target);
          return outcome;
        },
      },
      client: fakeClient({
        list: async () =>
          options.supported === false
            ? { ...listing([running]), harnesses: [] }
            : listing([running]),
      }).client,
      readToken: async () => ({ set: options.token ?? true }),
    };
    return { ports, starts, targets, opened };
  }

  async function show(
    ports: Ports,
    list: View["published"],
    options: { terminals?: Map<string, () => void>; rooms?: typeof rooms } = {},
  ) {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const draw = (
      shown: View["published"],
      shownRooms: typeof rooms = options.rooms ?? rooms,
    ) =>
      act(async () => {
        root.render(
          h(ShareTaskListView, {
            published: shown,
            connectionId: "box",
            pending: new Map(),
            commands: {
              create: async () => null,
              offer: async () => null,
              change: async () => null,
            },
            runs: {
              ports,
              rooms: shownRooms,
              terminals: options.terminals ?? new Map(),
            },
          }),
        );
      });
    await draw(list);
    return {
      host,
      /** World publishes again while the dialog stays open. */
      rerender: draw,
      close: () => {
        act(() => root.unmount());
        host.remove();
      },
    };
  }

  const dialogText = () =>
    document.body.querySelector('[role="dialog"]')?.textContent ?? "";
  const mine = task("t-aaaa1111", {
    title: "Fix the form",
    body: "It loses input.",
  });

  test("the owner is offered Start agent; a helper Help with this; a stranger neither", async () => {
    const { ports } = fakePorts();
    const view = await show(
      ports,
      published([
        mine,
        task("t-bbbb2222", { owner: other, helpers: [me] }),
        task("t-cccc3333", { owner: other }),
      ]),
    );
    const rows = view.host.querySelectorAll("li");
    expect(rows[0]?.textContent).toContain("Start agent");
    expect(rows[1]?.textContent).toContain("Help with this");
    expect(rows[2]?.textContent).not.toContain("Start agent");
    expect(rows[2]?.textContent).not.toContain("Help with this");
    view.close();
  });

  test("Start agent opens a prompt made from the title and description and sends the chosen harness", async () => {
    const { ports, starts } = fakePorts();
    const view = await show(ports, published([mine]));
    await tools.click("Start agent on “Fix the form”");
    expect(dialogText()).toContain("Agent: Claude Code");
    expect(dialogText()).not.toContain("Codex");
    expect(tools.field("Prompt")?.value).toBe(
      "Fix the form\n\nIt loses input.",
    );
    await tools.type(tools.field("Prompt"), "Fix the form and add a test.");
    await tools.click("Start agent");
    expect(starts).toEqual([
      {
        task: "t-aaaa1111",
        request: {
          workspaceId: "room-1",
          kind: "claude",
          label: "Fix the form",
          prompt: "Fix the form and add a test.",
          help: false,
        },
      },
    ]);
    expect(dialogText()).toContain(
      "The agent is running in the task's worktree.",
    );
    view.close();
  });

  test("a helper's run is sent as help", async () => {
    const { ports, starts } = fakePorts();
    const view = await show(
      ports,
      published([task("t-bbbb2222", { owner: other, helpers: [me] })]),
    );
    await tools.click("Help with “Task t-bbbb2222”");
    expect(dialogText()).toContain("recorded as help");
    await tools.click("Help with this");
    expect(starts[0]?.request).toMatchObject({ help: true });
    view.close();
  });

  test("a refusal is shown in the service's words and the dialog stays open to try again", async () => {
    const why = "Alex is running this task; one run at a time.";
    const { ports } = fakePorts({ why });
    const view = await show(ports, published([mine]));
    await tools.click("Start agent on “Fix the form”");
    await tools.click("Start agent");
    expect(document.body.querySelector('[role="alert"]')?.textContent).toBe(
      why,
    );
    expect(tools.field("Prompt")?.value).toContain("Fix the form");
    expect(tools.button("Start agent")?.hasAttribute("disabled")).toBe(false);
    view.close();
  });

  test("a failed start says so, and an uncertain one says to look before starting again", async () => {
    const failed = fakePorts({
      outcome: { status: "failed", message: "herdr-core could not start it." },
    });
    const first = await show(failed.ports, published([mine]));
    await tools.click("Start agent on “Fix the form”");
    await tools.click("Start agent");
    expect(dialogText()).toContain("herdr-core could not start it.");
    first.close();
    const unsure = fakePorts({ outcome: { status: "uncertain" } });
    const second = await show(unsure.ports, published([mine]));
    await tools.click("Start agent on “Fix the form”");
    await tools.click("Start agent");
    expect(dialogText()).toContain("Look at the task before starting another.");
    second.close();
  });

  test("with no token in the Vault, Start is off and the way to fix it is offered", async () => {
    const { ports, starts } = fakePorts(undefined, { token: false });
    const view = await show(ports, published([mine]));
    await tools.click("Start agent on “Fix the form”");
    const warning = document.body.querySelector('[data-field="token"]');
    expect(warning?.textContent).toContain(
      "no Claude Code token in your Vault",
    );
    // Its action opens the Vault itself, not Integrations' first tab.
    const asked: (string | undefined)[] = [];
    const { SETTINGS_OPEN_EVENT } = await import("../../settings/host");
    const listen = (event: Event) =>
      asked.push((event as CustomEvent<string | undefined>).detail);
    window.addEventListener(SETTINGS_OPEN_EVENT, listen);
    await tools.click("Open Vault");
    window.removeEventListener(SETTINGS_OPEN_EVENT, listen);
    expect(asked).toEqual(["integrations.vault"]);
    expect(tools.button("Start agent")?.hasAttribute("disabled")).toBe(true);
    expect(starts).toEqual([]);
    view.close();
  });

  test("with no supported agent or no room, it says so and sends nothing", async () => {
    const none = fakePorts(undefined, { supported: false });
    const first = await show(none.ports, published([mine]));
    await tools.click("Start agent on “Fix the form”");
    expect(dialogText()).toContain(
      "No agent can run in a shared container yet.",
    );
    expect(tools.button("Start agent")?.hasAttribute("disabled")).toBe(true);
    first.close();
    const roomless = fakePorts();
    const second = await show(roomless.ports, published([mine]), { rooms: [] });
    await tools.click("Start agent on “Fix the form”");
    expect(dialogText()).toContain("no room yet");
    expect(tools.button("Start agent")?.hasAttribute("disabled")).toBe(true);
    second.close();
  });

  test("while the start is on its way the dialog cannot be dismissed, and an uncertain reply stays to be read", async () => {
    let answer: (() => void) | null = null;
    const { ports } = fakePorts();
    ports.commands.start = async () => {
      await new Promise<void>((resolve) => {
        answer = resolve;
      });
      return { outcome: { status: "uncertain" } };
    };
    const view = await show(ports, published([mine]));
    await tools.click("Start agent on “Fix the form”");
    await tools.click("Start agent");
    expect(dialogText()).toContain("This stays open until World answers.");
    // Escape, the backdrop, Cancel and the close button all wait.
    await act(async () => {
      window.dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    await act(async () => {
      document.body
        .querySelector(".modal-backdrop")
        ?.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true }));
    });
    expect(tools.button("Cancel")?.hasAttribute("disabled")).toBe(true);
    await tools.click("Close");
    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();
    await act(async () => answer?.());
    expect(dialogText()).toContain("Look at the task before starting another.");
    view.close();
  });

  test("a run goes only to the room and container generation reviewed; a change asks again and keeps the prompt", async () => {
    const { ports, starts, targets } = fakePorts();
    const two = [
      { id: "room-1", name: "main" },
      { id: "room-2", name: "review" },
    ];
    const view = await show(ports, published([mine]), { rooms: two });
    await tools.click("Start agent on “Fix the form”");
    const room = () =>
      document.body.querySelector<HTMLSelectElement>('[aria-label="Room"]');
    await tools.choose(room(), "room-2");
    await tools.type(tools.field("Prompt"), "Keep this prompt.");
    // Room B goes in another window: nothing falls back to room A.
    await view.rerender(published([mine]), [two[0]!]);
    expect(dialogText()).toContain("The room you chose is gone");
    expect(tools.button("Start agent")?.hasAttribute("disabled")).toBe(true);
    expect(room()?.value).toBe("");
    expect(tools.field("Prompt")?.value).toBe("Keep this prompt.");
    await tools.choose(room(), "room-1");
    // The container restarts: the run waits for a fresh confirmation.
    const restarted = published([mine]);
    restarted.hosts[0]!.generation = 5;
    await view.rerender(restarted, [two[0]!]);
    expect(dialogText()).toContain("The container restarted");
    expect(tools.button("Start agent")?.hasAttribute("disabled")).toBe(true);
    await tools.click("Start agent");
    expect(starts).toEqual([]);
    await tools.click("Use the restarted container");
    expect(tools.field("Prompt")?.value).toBe("Keep this prompt.");
    await tools.click("Start agent");
    expect(targets).toEqual([{ connection_id: "box", generation: 5 }]);
    expect(starts[0]?.request).toMatchObject({
      workspaceId: "room-1",
      prompt: "Keep this prompt.",
    });
    view.close();
  });

  test("an empty prompt cannot be sent", async () => {
    const { ports, starts } = fakePorts();
    const view = await show(ports, published([mine]));
    await tools.click("Start agent on “Fix the form”");
    await tools.type(tools.field("Prompt"), "   ");
    expect(tools.button("Start agent")?.hasAttribute("disabled")).toBe(true);
    expect(starts).toEqual([]);
    view.close();
  });

  test("a run going shows who runs it and opens its terminal when the navigator has it", async () => {
    const { ports } = fakePorts();
    const opened: string[] = [];
    const going = task("t-aaaa1111", {
      run: { by: me, help: false, startedAt: 1, terminal: "term-3" },
    });
    const view = await show(ports, published([going]), {
      terminals: new Map([["term-3", () => opened.push("term-3")]]),
    });
    const row = view.host.querySelector("li");
    expect(row?.textContent).toContain("running: Dev A");
    expect(row?.textContent).not.toContain("Start agent");
    await tools.click("Open the terminal of “Task t-aaaa1111”");
    expect(opened).toEqual(["term-3"]);
    view.close();
    const unknown = await show(ports, published([going]));
    expect(unknown.host.textContent).not.toContain("Open terminal");
    unknown.close();
  });

  test("nothing can be started from a list that is not ready", async () => {
    const { ports } = fakePorts();
    const view = await show(ports, published([mine], "unavailable"));
    expect(view.host.textContent).not.toContain("Start agent");
    view.close();
  });
}
