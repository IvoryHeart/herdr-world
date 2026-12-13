import { expect, test } from "bun:test";

/*
 * An agent's window while it is in the bin (owner try 6, item 15): when it
 * leaves, who put it in, and one press to take it out again; nothing for an
 * agent the bin does not hold; once its close is under way, no button.
 */
if (process.env.AGENT_BIN_NOTICE_DOM !== "1") {
  test("an agent's window shows its bin countdown in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, AGENT_BIN_NOTICE_DOM: "1" },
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
  const { AgentBinNotice } = await import("./AgentBinNotice");
  type BinState = import("../../../../shared/bin").BinState;
  type BinEntry = import("../../../../shared/bin").BinEntry;

  const agent = (pane: string, extra: Partial<BinEntry> = {}): BinEntry => ({
    id: `bin-${pane}`,
    connection_id: "host",
    connection_generation: 1,
    workspace_id: "w",
    tab_id: "t",
    pane_id: pane,
    terminal_id: `term-${pane}`,
    label: `Agent ${pane}`,
    view: "town",
    riding: false,
    preserve_tab: false,
    by: { client: "c7", device: "Android phone, Chrome" },
    ...extra,
  });
  // The service's bin: a waits for the bus, b rides it, c is closing.
  let entries = [agent("a"), agent("b", { riding: true })];
  let revision = 1;
  const calls: [string, unknown][] = [];
  const state = (): BinState => ({
    epoch: "run",
    revision,
    entries,
    closing: [agent("c")],
    outcomes: [],
    bus: {
      speed_kmh: 36,
      route_m: 300,
      trip_ms: 45_000,
      elapsed_ms: 12_000,
      stopped: false,
      trip: 1,
      next_ms: 30_000,
      next_route_m: 300,
      next_trip_ms: 45_000,
      next_measured: true,
    },
  });
  bridge.call = (async (method: string, params?: { id?: string }) => {
    calls.push([method, params]);
    if (method === "world.bin.restore") {
      entries = entries.filter((entry) => entry.id !== params?.id);
      revision += 1;
    }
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
  const mount = async (pane: string, generation = 1) => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(
        createElement(AgentBinNotice, {
          connectionId: "host",
          generation,
          terminalId: `term-${pane}`,
        }),
      ),
    );
    await settle();
    return {
      host,
      text: () => host.textContent ?? "",
      button: () => host.querySelector("button"),
      unmount: async () => {
        await act(async () => root.unmount());
        host.remove();
      },
    };
  };

  test("an agent waiting for the bus says when it leaves, who put it in, and can be taken out", async () => {
    const view = await mount("a");
    // The next bus sets off in 30 s and is back 45 s later.
    expect(view.text()).toContain("In the bin.");
    expect(view.text()).toContain("Leaves in 1:15.");
    expect(view.text()).toContain("Put in from Android phone, Chrome (c7).");
    expect(view.button()?.textContent).toBe("Take out of the bin");
    await act(async () => view.button()!.click());
    await settle();
    expect(calls).toContainEqual(["world.bin.restore", { id: "bin-a" }]);
    expect(view.text()).toBe("");
    await view.unmount();
  });

  test("an agent riding the bus leaves when the bus is back", async () => {
    const view = await mount("b");
    expect(view.text()).toContain("Leaves in 0:33.");
    await view.unmount();
  });

  test("an agent whose close is under way has nothing to take back", async () => {
    const view = await mount("c");
    expect(view.text()).toContain("Leaving: the bin is closing it.");
    expect(view.button()).toBeNull();
    await view.unmount();
  });

  test("an agent the bin does not hold, or on another runtime generation, shows nothing", async () => {
    const other = await mount("z");
    expect(other.text()).toBe("");
    await other.unmount();
    const restarted = await mount("b", 2);
    expect(restarted.text()).toBe("");
    await restarted.unmount();
  });
}
