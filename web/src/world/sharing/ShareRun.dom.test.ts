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
    const opened: string[] = [];
    const ports: Ports = {
      commands: {
        start: async (_target, row, request) => {
          starts.push({ task: row.id, request });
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
    return { ports, starts, opened };
  }

  async function show(
    ports: Ports,
    list: View["published"],
    options: { terminals?: Map<string, () => void>; rooms?: typeof rooms } = {},
  ) {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => {
      root.render(
        h(ShareTaskListView, {
          published: list,
          connectionId: "box",
          pending: new Map(),
          commands: {
            create: async () => null,
            offer: async () => null,
            change: async () => null,
          },
          runs: {
            ports,
            rooms: options.rooms ?? rooms,
            terminals: options.terminals ?? new Map(),
          },
        }),
      );
    });
    return {
      host,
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
    expect(warning?.textContent).toContain("Open Integrations");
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
