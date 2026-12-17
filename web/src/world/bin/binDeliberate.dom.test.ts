import { expect, test } from "bun:test";

/*
 * Putting an agent in the bin on purpose, and seeing where it went (owner
 * try 6, item 16): the Town master and an agent whose chat is open go in
 * only once confirmed, any other at once; each held one is announced by a
 * toast with Take out, and Needs you lists it with its countdown; once the
 * bus has closed it, Needs you says where it was, when and who put it there.
 */
if (process.env.BIN_DELIBERATE_DOM !== "1") {
  test("a deliberate bin and where an agent went, in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, BIN_DELIBERATE_DOM: "1" },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const [out, err, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (code !== 0) throw new Error(`${out}\n${err}`);
    expect(code).toBe(0);
  }, 20_000);
} else {
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { bridge } = await import("../../api");
  const { store } = await import("../../store");
  const { putAllInBin, putInBin } = await import("./putInBin");
  const { BinConfirmHost, noteOpenChats } = await import("./binConfirm");
  const { NeedsYouBin } = await import("./NeedsYouBin");
  const { BinToastWhen } = await import("./BinToastWhen");
  const { publishProfilesForFixture } = await import("../useWorldProfiles");
  const { clockTime } = await import("../pullRequestAttention");
  type BinState = import("../../../../shared/bin").BinState;
  type BinEntry = import("../../../../shared/bin").BinEntry;
  type BinOutcome = import("../../../../shared/bin").BinOutcome;
  type Leaf = import("../worldObject").WorldLeafObject;

  const CLOSED_AT = Date.UTC(2026, 11, 13, 4, 21);
  const leaf = (pane: string) =>
    ({
      id: `leaf-${pane}`,
      kind: "agent",
      connectionId: "host",
      generation: 1,
      workspaceId: "w",
      tabId: `t-${pane}`,
      nativeId: pane,
      terminalId: `term-${pane}`,
      label: `Agent ${pane}`,
      actionable: true,
      stale: false,
    }) as unknown as Leaf;
  let entries: BinEntry[] = [];
  let outcomes: BinOutcome[] = [];
  let revision = 1;
  const calls: string[] = [];
  const state = (): BinState => ({
    epoch: "run",
    revision,
    entries,
    closing: [],
    outcomes,
    bus: {
      speed_kmh: 36,
      route_m: 300,
      trip_ms: 45_000,
      elapsed_ms: null,
      stopped: false,
      trip: null,
      next_ms: 30_000,
      next_route_m: 300,
      next_trip_ms: 45_000,
      next_measured: true,
    },
  });
  bridge.call = (async (method: string, params?: Record<string, unknown>) => {
    calls.push(`${method} ${String(params?.pane_id ?? params?.id ?? "")}`);
    revision += 1;
    if (method === "world.bin.add")
      entries = [
        ...entries,
        {
          ...(params as unknown as BinEntry),
          id: `bin-${String(params?.pane_id)}`,
          riding: false,
          preserve_tab: false,
          by: { client: "c7", device: "Mac, Safari" },
          room: "Crew",
        },
      ];
    if (method === "world.bin.restore")
      entries = entries.filter((entry) => entry.id !== params?.id);
    return state();
  }) as typeof bridge.call;
  bridge.onControl = (() => () => {}) as unknown as typeof bridge.onControl;
  bridge.onStatus = (() => () => {}) as typeof bridge.onStatus;

  const settle = async () => {
    for (let turn = 0; turn < 10; turn += 1)
      await act(async () => {
        await Promise.resolve();
      });
  };
  const mount = async (element: ReturnType<typeof createElement>) => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(element));
    await settle();
    return {
      host,
      text: () => host.textContent ?? "",
      unmount: async () => {
        await act(async () => root.unmount());
        host.remove();
      },
    };
  };
  const dialog = () => document.querySelector('[role="dialog"]');
  const press = async (label: string) => {
    const button = [...document.querySelectorAll("button")].find(
      (each) => each.textContent === label,
    );
    if (!button) throw new Error(`no ${label} button`);
    await act(async () => button.click());
    await settle();
  };

  test("an ordinary agent goes in at once, its toast saying so with Take out", async () => {
    const host = await mount(createElement(BinConfirmHost));
    let held = false;
    await act(async () => {
      held = await putInBin(leaf("a"), "town");
    });
    expect(held).toBe(true);
    expect(dialog()).toBeNull();
    expect(calls).toContain("world.bin.add a");
    expect(store.get().notice).toMatchObject({
      kind: "info",
      message: "Agent a is in the bin",
      actionLabel: "Take out",
      actionBinEntryId: "bin-a",
    });
    // The toast's live line: when it leaves and who put it in.
    const when = await mount(createElement(BinToastWhen, { entryId: "bin-a" }));
    expect(when.text()).toBe("Leaves in 1:15. Put in from Mac, Safari.");
    await when.unmount();
    await host.unmount();
  });

  test("the Town master and an agent whose chat is open go in only once confirmed", async () => {
    const host = await mount(createElement(BinConfirmHost));
    publishProfilesForFixture({
      town_master: { connection_id: "host", terminal_id: "term-m" },
      agents: [],
    });
    let master: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      master = putInBin(leaf("m"), "town");
    });
    await settle();
    expect(dialog()?.textContent).toContain("Put Agent m in the bin?");
    expect(dialog()?.textContent).toContain("It is the Town master.");
    await press("Cancel");
    expect(await master).toBe(false);
    expect(calls).not.toContain("world.bin.add m");
    publishProfilesForFixture(null);

    noteOpenChats(["leaf-o"]);
    let open: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      open = putInBin(leaf("o"), "world");
    });
    await settle();
    expect(dialog()?.textContent).toContain("Its chat is open.");
    store.clearNotice();
    await press("Put in bin");
    expect(await open).toBe(true);
    expect(calls).toContain("world.bin.add o");
    // Its window's own banner says so: no toast over it (port-72, X35).
    expect(store.get().notice).toBeNull();
    noteOpenChats([]);
    await host.unmount();
  });

  test("a selection asks once for all those that need it, and none goes in on Cancel", async () => {
    const host = await mount(createElement(BinConfirmHost));
    noteOpenChats(["leaf-p", "leaf-q"]);
    let all: Promise<boolean> = Promise.resolve(true);
    await act(async () => {
      all = putAllInBin([leaf("p"), leaf("q"), leaf("r")], "board");
    });
    await settle();
    expect(document.querySelectorAll('[role="dialog"]').length).toBe(1);
    expect(dialog()?.textContent).toContain("Put 2 agents in the bin?");
    await press("Cancel");
    expect(await all).toBe(false);
    expect(calls.filter((call) => /add [pqr]$/.test(call))).toEqual([]);
    noteOpenChats([]);
    await host.unmount();
  });

  test("Needs you lists who waits in the bin with Take out, then where a closed one was and who put it there", async () => {
    outcomes = [
      {
        id: "bin-old",
        label: "FirstMate",
        view: "town",
        result: "closed",
        closed_tab: false,
        room: "Crew",
        at: CLOSED_AT,
        by: { client: "c3", device: "iPhone, Safari" },
      },
      {
        id: "bin-long-ago",
        label: "Long gone",
        view: "town",
        result: "closed",
        closed_tab: false,
        at: CLOSED_AT - 2 * 60 * 60 * 1000,
      },
    ];
    revision += 1;
    await bridge.call("world.bin.list", {});
    const view = await mount(
      createElement(NeedsYouBin, { now: CLOSED_AT + 60_000 }),
    );
    await settle();
    const row = view.host.querySelector('[data-bin-entry="bin-a"]');
    expect(row?.textContent).toContain(
      "Agent a is in the bin, leaves in 1:15. Put in from Mac, Safari.",
    );
    expect(view.text()).toContain(
      `FirstMate in Crew was closed by the bin at ${clockTime(CLOSED_AT)}, put there by iPhone, Safari.`,
    );
    // An hour on, Needs you lets it go; History keeps it.
    expect(view.text()).not.toContain("Long gone");
    const takeOut = row?.querySelector("button");
    if (!takeOut) throw new Error("its row has no Take out");
    await act(async () => takeOut.click());
    await settle();
    expect(calls).toContain("world.bin.restore bin-a");
    expect(view.host.querySelector('[data-bin-entry="bin-a"]')).toBeNull();
    await view.unmount();
  });
}
